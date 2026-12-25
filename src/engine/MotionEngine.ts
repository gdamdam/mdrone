import { FxChain } from "./FxChain";
import type { EngineSceneMutation } from "./EngineSceneMutation";
import type { PresetMotionProfile } from "./presets";
import { DEFAULT_PRESET_MOTION_PROFILE } from "./presets";
import {
  DEFAULT_ENTRAIN,
  ENTRAIN_MAX_HZ,
  ENTRAIN_MIN_HZ,
  latchEntrainRateHz,
  type EntrainState,
} from "../entrain";

/** Per-layer resonant-filter cutoff walk (Tier-4 / E3, internal-only).
 *
 *  VoiceEngine owns the per-layer BiquadFilterNodes; MotionEngine owns
 *  the walk clock (same home as the EVOLVE walk). The two engines hold
 *  no reference to each other, so the hookup goes through this
 *  module-level registry — the same latch pattern the ENTRAIN rate
 *  handoff uses (see latchEntrainRateHz). VoiceEngine registers one
 *  target per live layer and calls the returned unregister function
 *  when the layer retires, so retired filters drop out of the walk
 *  immediately. */
export interface LayerFilterWalkTarget {
  /** Stable per-layer index — used to desynchronize walk phases. */
  layerIndex: number;
  /** The filter cutoff AudioParam the walk schedules onto. */
  frequency: AudioParam;
  /** Live base cutoff in Hz — re-read every tick so root retunes
   *  re-center the walk band without re-registering. */
  getBaseCutoffHz: () => number;
}

/** Hard cutoff bounds for the per-layer filters. The base cutoff is
 *  derived from the drone root (see VoiceEngine.layerFilterBaseCutoff);
 *  these clamps keep a very low root from choking the layer and a very
 *  high root from scheduling cutoffs past anything audible. */
export const LAYER_FILTER_MIN_HZ = 600;
export const LAYER_FILTER_MAX_HZ = 12000;

const layerFilterWalkTargets = new Set<LayerFilterWalkTarget>();

export function registerLayerFilterWalk(target: LayerFilterWalkTarget): () => void {
  layerFilterWalkTargets.add(target);
  return () => { layerFilterWalkTargets.delete(target); };
}

interface MotionEngineOptions {
  ctx: AudioContext;
  fxChain: FxChain;
  droneFilter: BiquadFilterNode;
  droneVoiceGain: GainNode;
  setClimateGain: (factor: number, timeConstant: number) => void;
  setDroneFreq: (freq: number) => void;
  getDroneFreq: () => number;
  isPlaying: () => boolean;
  setDrift: (v: number) => void;
  getDrift: () => number;
  setSub: (v: number) => void;
  getSub: () => number;
  setBloom: (v: number) => void;
  getBloom: () => number;
}

export class MotionEngine {
  private readonly ctx: AudioContext;
  private readonly fxChain: FxChain;
  private readonly droneFilter: BiquadFilterNode;
  private readonly setClimateGainImpl: (factor: number, timeConstant: number) => void;
  private readonly lfoDepth: GainNode;
  private readonly userLfoDepth: GainNode;
  private readonly setDroneFreqImpl: (freq: number) => void;
  private readonly getDroneFreqImpl: () => number;
  private readonly isPlayingImpl: () => boolean;
  private readonly setDriftImpl: (v: number) => void;
  private readonly getDriftImpl: () => number;
  private readonly setSubImpl: (v: number) => void;
  private readonly getSubImpl: () => number;
  private readonly setBloomImpl: (v: number) => void;
  private readonly getBloomImpl: () => number;
  private readonly sceneMutationListeners = new Set<(mutation: EngineSceneMutation) => void>();

  private lfo: OscillatorNode | null = null;
  private userLfo: OscillatorNode | null = null;
  /** Per-oscillator gain between the active user LFO and userLfoDepth, so
   *  a re-anchored oscillator can be crossfaded in without a phase-jump
   *  click (userLfoDepth itself is the user *amount* control). */
  private userLfoOscGain: GainNode | null = null;
  /** ENTRAIN AM path — a second amplitude modulator that sums into
   *  droneVoiceGain.gain alongside the breathing LFO. Frequency is
   *  integer-locked to the breathing LFO (k = round(rate / breath))
   *  so the two modulators stay in constant relative phase. */
  private entrainLfo: OscillatorNode | null = null;
  private readonly entrainLfoDepth: GainNode;
  private entrainState: EntrainState = { ...DEFAULT_ENTRAIN };
  /** Hardcoded AM depth contribution when ENTRAIN is on. Audible but
   *  not violent — can be surfaced as a user control later. */
  private readonly entrainBaseDepth = 0.15;
  private air = 0.6;
  private time = 0.5;
  private climateX = 0.5;
  private climateY = 0.5;
  private userLfoShape: OscillatorType = "sine";
  private userLfoRate = 0.4;
  private userLfoAmount = 0;
  private readonly baseMacroTC = 0.4;
  private morphAmount = 0.25;
  private evolveAmount = 0;
  private evolveTicks = 0;
  private evolveInterval: number | null = null;
  /** Layer-filter cutoff walk clock (E3). A 6 s tick driving 5 s
   *  setTargetAtTime time constants reads as continuous glacial
   *  motion, not stepping. Offsets are a pure function of
   *  (tick, layerIndex) — no PRNG draws, so the seeded evolve stream
   *  above stays byte-identical and the walk is reproducible. */
  private static readonly FILTER_WALK_TICK_MS = 6000;
  private static readonly FILTER_WALK_TC_SEC = 5;
  /** Walk span in octaves around each layer's base cutoff (±0.7 keeps
   *  the LUFS-audited preset balance intact — spec band ±0.5..1). */
  private static readonly FILTER_WALK_SPAN_OCT = 0.7;
  private filterWalkTicks = 0;
  private filterWalkInterval: number | null = null;
  private presetMotionProfile: PresetMotionProfile = DEFAULT_PRESET_MOTION_PROFILE;

  /** Seeded PRNG state for the evolve loop. Using a seeded source
   *  (instead of Math.random) means a scene + evolve amount + tick
   *  count reproduces the same macro-form across loads — required
   *  for share-scene determinism. */
  private evolveRngState = 0x9e3779b1;

  /** Pitch-locked LFO division. 0 = off (user-set Hz rate applies).
   *  N > 0 locks the user LFO to rootFreq / N so tuning or octave
   *  changes retune the LFO proportionally — Radigue / Éliane-style
   *  beat modulation that tracks the drone. Typical divisions
   *  (1024 / 2048 / 4096) give 0.05–0.5 Hz rates in the normal
   *  drone root range. */
  private lfoDivision = 0;

  /** Active master-gain fade controller. Each call to startFade()
   *  supersedes the previous one (we cancel scheduled values on the
   *  target param). Null means no fade in flight. */
  private fadeCancel: (() => void) | null = null;

  constructor(options: MotionEngineOptions) {
    this.ctx = options.ctx;
    this.fxChain = options.fxChain;
    this.droneFilter = options.droneFilter;
    this.setClimateGainImpl = options.setClimateGain;
    this.setDroneFreqImpl = options.setDroneFreq;
    this.getDroneFreqImpl = options.getDroneFreq;
    this.isPlayingImpl = options.isPlaying;
    this.setDriftImpl = options.setDrift;
    this.getDriftImpl = options.getDrift;
    this.setSubImpl = options.setSub;
    this.getSubImpl = options.getSub;
    this.setBloomImpl = options.setBloom;
    this.getBloomImpl = options.getBloom;

    this.lfoDepth = this.ctx.createGain();
    this.lfoDepth.gain.value = 600;
    this.lfoDepth.connect(this.droneFilter.frequency);

    this.userLfoDepth = this.ctx.createGain();
    this.userLfoDepth.gain.value = 0;
    this.userLfoDepth.connect(options.droneVoiceGain.gain);

    this.lfo = this.ctx.createOscillator();
    this.lfo.type = "sine";
    this.lfo.frequency.value = MotionEngine.mapTimeToRate(this.time);
    this.lfo.connect(this.lfoDepth);
    this.lfo.start();

    this.userLfoOscGain = this.ctx.createGain();
    this.userLfoOscGain.gain.value = 1;
    this.userLfoOscGain.connect(this.userLfoDepth);

    this.userLfo = this.ctx.createOscillator();
    this.userLfo.type = this.userLfoShape;
    this.userLfo.frequency.value = this.userLfoRate;
    this.userLfo.connect(this.userLfoOscGain);
    this.userLfo.start();

    // ENTRAIN AM — parallel oscillator whose output sums into the
    // same voice-gain param. Depth stays at 0 until the user enables
    // ENTRAIN via setEntrain(), so the added node is a no-op by
    // default.
    this.entrainLfoDepth = this.ctx.createGain();
    this.entrainLfoDepth.gain.value = 0;
    this.entrainLfoDepth.connect(options.droneVoiceGain.gain);

    this.entrainLfo = this.ctx.createOscillator();
    this.entrainLfo.type = "sine";
    this.entrainLfo.frequency.value = this.computeEntrainHz();
    this.entrainLfo.connect(this.entrainLfoDepth);
    this.entrainLfo.start();

    this.fxChain.setAir(this.air);

    this.startFilterWalkLoop();
  }

  /** Arm the layer-filter cutoff-walk clock. Always armed (unlike the
   *  evolve loop, which is gated on EVOLVE > 0) because the spectral
   *  walk is the resting behavior of the per-layer filters; the tick
   *  body no-ops while the drone is stopped or no layer is registered,
   *  matching the evolve loop's in-tick isPlaying guard. */
  private startFilterWalkLoop(): void {
    this.filterWalkInterval = window.setInterval(() => {
      if (!this.isPlayingImpl() || layerFilterWalkTargets.size === 0) return;
      this.tickLayerFilterWalk();
    }, MotionEngine.FILTER_WALK_TICK_MS);
  }

  /** One walk step: glide every registered layer filter toward a new
   *  cutoff within ±FILTER_WALK_SPAN_OCT octaves of its (live) base.
   *  Two incommensurate sinusoids per layer give a wandering rather
   *  than obviously cyclic trajectory (~69 s and ~3 min periods at the
   *  6 s tick); the golden-angle phase offset per layerIndex keeps the
   *  layers' spectral motion decorrelated. */
  private tickLayerFilterWalk(): void {
    this.filterWalkTicks++;
    const now = this.ctx.currentTime;
    for (const target of layerFilterWalkTargets) {
      const oct = MotionEngine.filterWalkOffsetOctaves(this.filterWalkTicks, target.layerIndex);
      const hz = MotionEngine.clamp(
        target.getBaseCutoffHz() * Math.pow(2, oct),
        LAYER_FILTER_MIN_HZ,
        LAYER_FILTER_MAX_HZ,
      );
      target.frequency.setTargetAtTime(hz, now, MotionEngine.FILTER_WALK_TC_SEC);
    }
  }

  /** Deterministic walk offset in octaves — a pure function of the
   *  tick counter and layer index (no wall clock, no PRNG), so a given
   *  session length reproduces the same spectral trajectory. */
  private static filterWalkOffsetOctaves(tick: number, layerIndex: number): number {
    const phase = layerIndex * 2.39996; // golden angle → max decorrelation
    const med = Math.sin(tick * 0.55 + phase) * 0.62;
    const slow = Math.sin(tick * 0.21 + phase * 1.7 + 0.9) * 0.38;
    return (med + slow) * MotionEngine.FILTER_WALK_SPAN_OCT;
  }

  setPresetMorph(v: number): void {
    this.morphAmount = Math.max(0, Math.min(1, v));
  }

  getPresetMorph(): number { return this.morphAmount; }

  setPresetMotionProfile(profile: PresetMotionProfile | null): void {
    this.presetMotionProfile = profile ?? DEFAULT_PRESET_MOTION_PROFILE;
  }

  setEvolve(v: number): void {
    const next = Math.max(0, Math.min(1, v));
    this.evolveAmount = next;
    if (next > 0 && this.evolveInterval == null) {
      this.startEvolveLoop();
    } else if (next === 0 && this.evolveInterval != null) {
      window.clearInterval(this.evolveInterval);
      this.evolveInterval = null;
    }
  }

  getEvolve(): number { return this.evolveAmount; }

  /** Stop the JS-side evolve loop. Called on engine disposal so the
   *  setInterval doesn't keep stepping a closed/replaced context. */
  dispose(): void {
    if (this.evolveInterval != null) {
      window.clearInterval(this.evolveInterval);
      this.evolveInterval = null;
    }
    if (this.filterWalkInterval != null) {
      window.clearInterval(this.filterWalkInterval);
      this.filterWalkInterval = null;
    }
  }

  /** Re-seed the evolve PRNG so subsequent walk steps are
   *  deterministic. Called from applyDroneSnapshot with the scene's
   *  stored seed so reloads reproduce the same long-form trajectory. */
  setEvolveSeed(seed: number): void {
    this.evolveRngState = (seed >>> 0) || 0x9e3779b1;
    this.evolveTicks = 0;
  }

  /** Start a master-gain fade to targetLinear over `seconds`.
   *  Cancels any previous fade first so back-to-back fade-in/out
   *  presses don't leave the gain in a surprising state. Returns a
   *  cancel function the caller can stash if it wants to interrupt
   *  mid-ramp. */
  startFade(outputTrimParam: AudioParam, targetLinear: number, seconds: number): () => void {
    if (this.fadeCancel) this.fadeCancel();
    const now = this.ctx.currentTime;
    const dur = Math.max(1, Math.min(3600, seconds));
    try { outputTrimParam.cancelScheduledValues(now); } catch { /* noop */ }
    try {
      outputTrimParam.setValueAtTime(outputTrimParam.value, now);
      // linearRampToValueAtTime over minutes is exactly what we want
      // for a fade-in/out gesture — the browser handles sample-accurate
      // smoothing and we don't need a rAF.
      outputTrimParam.linearRampToValueAtTime(Math.max(0, targetLinear), now + dur);
    } catch { /* noop */ }
    const cancel = () => {
      try { outputTrimParam.cancelScheduledValues(this.ctx.currentTime); } catch { /* noop */ }
    };
    this.fadeCancel = cancel;
    return cancel;
  }

  cancelFade(): void {
    if (this.fadeCancel) {
      this.fadeCancel();
      this.fadeCancel = null;
    }
  }

  /** Lock the user LFO rate to a root-frequency division. 0 = off. */
  setLfoDivision(n: number): void {
    this.lfoDivision = Math.max(0, Math.floor(n));
    this.applyLfoDivision();
  }

  getLfoDivision(): number { return this.lfoDivision; }

  /** Called by AudioEngine whenever the root frequency changes so the
   *  pitch-locked LFO tracks it. No-op when division is 0. */
  notifyRootChanged(): void {
    this.applyLfoDivision();
  }

  private applyLfoDivision(): void {
    if (!this.userLfo || this.lfoDivision <= 0) return;
    const rootHz = this.getDroneFreqImpl();
    const targetHz = Math.max(0.02, Math.min(8, rootHz / this.lfoDivision));
    this.userLfo.frequency.setTargetAtTime(targetHz, this.ctx.currentTime, 0.1);
  }

  // mulberry32 — deterministic PRNG used by the evolve walk.
  private rand(): number {
    let t = (this.evolveRngState = (this.evolveRngState + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Multi-timescale step generator. The classic single-timescale
   *  random walk rattles inside its own range without a macro arc
   *  because every step is the same size. This sums three timescales
   *  (slow → medium → fast) so the trajectory has both fine-grain
   *  wobble AND a slow drift over minutes — the long-form arc drone
   *  audiences expect from a 30–60 minute piece. Weights normalised
   *  so the overall step magnitude matches the old walk at
   *  amplitude 1. */
  private multiScaleStep(): number {
    // Three-octave sum of LF sinusoids, phase-driven by tick count
    // so no wall-clock dependency. Each LFO reads a different
    // fraction of the tick counter with a seeded phase offset.
    const t = this.evolveTicks;
    const phase1 = (this.rand() * 2 - 1);
    const slow = Math.sin(t * 0.018 + phase1 * 3.14) * 0.55;
    const med  = Math.sin(t * 0.072 + phase1 * 1.9) * 0.30;
    const fast = (this.rand() - 0.5) * 0.30;
    return slow + med + fast;
  }

  subscribeSceneMutations(listener: (mutation: EngineSceneMutation) => void): () => void {
    this.sceneMutationListeners.add(listener);
    return () => {
      this.sceneMutationListeners.delete(listener);
    };
  }

  setAir(v: number): void {
    this.air = Math.max(0, Math.min(1, v));
    this.fxChain.setAir(this.air);
  }

  getAir(): number { return this.air; }

  setTime(v: number): void {
    this.time = Math.max(0, Math.min(1, v));
    if (this.lfo) {
      this.lfo.frequency.setTargetAtTime(MotionEngine.mapTimeToRate(this.time), this.ctx.currentTime, this.MACRO_TC);
    }
  }

  getTime(): number { return this.time; }

  setClimateX(v: number): void {
    this.climateX = Math.max(0, Math.min(1, v));
    const now = this.ctx.currentTime;
    const tc = this.MACRO_TC;
    // Filter cutoff: 800 Hz (dark) → 6000 Hz (bright)
    const target = 800 * Math.pow(7.5, this.climateX);
    this.droneFilter.frequency.setTargetAtTime(target, now, tc);
    // Voice gain boost: brighter side slightly louder for presence.
    // Relative (±~1 dB) — VoiceEngine owns the absolute level, which
    // depends on how many intervals are stacked.
    this.setClimateGainImpl(0.88 + this.climateX * 0.24, tc);
  }

  getClimateX(): number { return this.climateX; }

  setClimateY(v: number): void {
    this.climateY = Math.max(0, Math.min(1, v));
    const now = this.ctx.currentTime;
    const tc = this.MACRO_TC;
    // LFO depth: still → motion
    this.lfoDepth.gain.setTargetAtTime(this.climateY * 1200, now, tc);
  }

  getClimateY(): number { return this.climateY; }

  setLfoShape(shape: OscillatorType): void {
    this.userLfoShape = shape;
    if (this.userLfo) this.userLfo.type = shape;
  }

  getLfoShape(): OscillatorType { return this.userLfoShape; }

  setLfoRate(hz: number): void {
    this.userLfoRate = Math.max(0.05, Math.min(8, hz));
    if (this.userLfo) {
      this.userLfo.frequency.setTargetAtTime(this.userLfoRate, this.ctx.currentTime, 0.05);
    }
    // ENTRAIN rate is a multiple of the breathing rate; recompute.
    this.applyEntrain();
  }

  getLfoRate(): number { return this.userLfoRate; }

  /** Re-anchor the user LFO so its waveform peak lands on the Link grid
   *  downbeat. The phase of an OscillatorNode can't be set, so we spin up
   *  a fresh oscillator scheduled to `startTime` (computed by the caller
   *  via linkClock.nextPeakAnchor) and crossfade the old one out over a
   *  short window — the new oscillator begins at a zero-crossing, so the
   *  fade is click-free. Rare event (sync engage / tempo settle), so the
   *  node churn is negligible. No-op until the LFO graph exists. */
  reanchorUserLfo(startTime: number): void {
    if (!this.userLfo || !this.userLfoOscGain) return;
    const now = this.ctx.currentTime;
    const t = Math.max(now + 0.005, startTime);
    const FADE = 0.04;

    const osc = this.ctx.createOscillator();
    osc.type = this.userLfoShape;
    // Match the current rate exactly (no ramp) — phase-lock relies on the
    // frequency equalling the grid rate from the anchor instant.
    osc.frequency.value = this.userLfoRate;
    const g = this.ctx.createGain();
    g.gain.value = 0;
    osc.connect(g);
    g.connect(this.userLfoDepth);
    osc.start(t);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(1, t + FADE);

    const oldOsc = this.userLfo;
    const oldGain = this.userLfoOscGain;
    oldGain.gain.setValueAtTime(oldGain.gain.value, t);
    oldGain.gain.linearRampToValueAtTime(0, t + FADE);
    oldOsc.stop(t + FADE + 0.02);
    oldOsc.onended = () => {
      try { oldOsc.disconnect(); oldGain.disconnect(); } catch { /* already gone */ }
    };

    this.userLfo = osc;
    this.userLfoOscGain = g;
  }

  /** Push the full ENTRAIN state in one call. Keeps the engine-side
   *  policy (when to modulate, how to quantize the rate) in one
   *  place so useDroneScene only has to forward React state. */
  setEntrain(state: EntrainState): void {
    this.entrainState = { ...state };
    // DICHOTIC consumes the rate over in VoiceEngine (per-voice
    // frequency lives there, not here); publish it through the entrain
    // module latch since the two engines hold no reference to each
    // other and AudioEngine fans cents out to VoiceEngine right after
    // this call.
    latchEntrainRateHz(state.rateHz);
    this.applyEntrain();
  }

  getEntrain(): EntrainState { return { ...this.entrainState }; }

  /** Integer-phase-locked entrain rate derived from the breathing
   *  LFO rate. Returns a safe value when breathing is at or below 0. */
  private computeEntrainHz(): number {
    const target = Math.max(ENTRAIN_MIN_HZ, Math.min(ENTRAIN_MAX_HZ, this.entrainState.rateHz));
    const breathing = this.userLfoRate;
    if (!(breathing > 0)) return target;
    const k = Math.max(1, Math.round(target / breathing));
    return k * breathing;
  }

  /** Applies the current entrainState to the ENTRAIN oscillator +
   *  depth gain. Depth is only non-zero when the panel is enabled
   *  AND the mode includes AM ("am" or "both"). "dichotic" on its
   *  own routes through a different path (phase 3).
   *
   *  Depth scales linearly with rate up to ~8 Hz, then stays at the
   *  full base amount. Slow-rate rationale: at 2 Hz a 2.6 dB swing
   *  (full base depth) reads as rhythmic pulsing that overrides the
   *  drone bed; scaling depth down at slow rates keeps the drone
   *  primary with a subliminal breath, while gamma-rate content
   *  still gets the timbral roughness it needs. */
  private applyEntrain(): void {
    if (!this.entrainLfo) return;
    const now = this.ctx.currentTime;
    const tc = this.MACRO_TC;
    const hz = this.computeEntrainHz();
    this.entrainLfo.frequency.setTargetAtTime(hz, now, tc);
    const amActive =
      this.entrainState.enabled &&
      (this.entrainState.mode === "am" || this.entrainState.mode === "both");
    const depthScale = Math.min(1, Math.max(0, hz / 8));
    // User multiplier on top of the slow-rate-safe curve. Final depth
    // is hard-clamped to 0..0.4 so >1 multipliers can't stack with
    // other gain into clipping territory.
    const userMult = Math.max(0, this.entrainState.amDepth ?? 1);
    const raw = amActive ? this.entrainBaseDepth * depthScale * userMult : 0;
    const depth = Math.min(0.4, raw);
    this.entrainLfoDepth.gain.setTargetAtTime(depth, now, tc);
  }

  setLfoAmount(amt: number): void {
    this.userLfoAmount = Math.max(0, Math.min(1, amt));
    // Scale 0..1 → 0..0.7 of voice gain modulation depth. The old
    // multiplier (0.12) was inaudible at typical preset values (0.03–
    // 0.08 × 0.12 = <1% swing). 0.7 means lfoAmount=1 gives ±70%
    // volume swing (dramatic pumping), and lfoAmount=0.1 gives ±7%
    // (gentle perceptible breathing).
    this.userLfoDepth.gain.setTargetAtTime(this.userLfoAmount * 0.7, this.ctx.currentTime, this.MACRO_TC);
  }

  getLfoAmount(): number { return this.userLfoAmount; }

  private get MACRO_TC(): number {
    return this.baseMacroTC * (0.3 + this.morphAmount * 5.7);
  }

  private emitSceneMutation(mutation: EngineSceneMutation): void {
    if (this.sceneMutationListeners.size === 0) return;
    for (const listener of this.sceneMutationListeners) {
      listener(mutation);
    }
  }

  private startEvolveLoop(): void {
    this.evolveInterval = window.setInterval(() => {
      if (!this.isPlayingImpl() || this.evolveAmount === 0) return;
      this.evolveTicks++;
      const amt = this.evolveAmount;
      const profile = this.presetMotionProfile;
      const mutation: EngineSceneMutation = {};
      // Multi-timescale seeded step. The old walk was a uniform
      // random-walk on 8 s ticks; over 30-60 min listening it rattled
      // ±range without a macro arc. multiScaleStep() sums three
      // timescales (slow drift + medium wobble + fast jitter) and
      // pulls from a seeded PRNG so the arc is reproducible across
      // share-scene reloads.
      const walk = (
        cur: number,
        range: readonly [number, number],
        weight = 1,
      ) => {
        const step = (0.012 + amt * 0.028) * profile.macroStep * weight;
        return MotionEngine.clamp(cur + this.multiScaleStep() * step, range[0], range[1]);
      };

      this.setClimateX(walk(this.climateX, profile.climateXRange, 1));
      mutation.climateX = this.climateX;
      this.setClimateY(walk(this.climateY, profile.climateYRange, 1.1));
      mutation.climateY = this.climateY;
      this.setTime(walk(this.time, profile.timeRange, 0.85));
      mutation.time = this.time;

      const nextBloom = walk(this.getBloomImpl(), profile.bloomRange, 0.8);
      this.setBloomImpl(nextBloom);
      mutation.bloom = this.getBloomImpl();

      const walkPeriod = MotionEngine.resolveWalkPeriod(profile.tonicWalk, amt);
      if (
        profile.tonicWalk !== "none" &&
        profile.tonicIntervals.length > 0 &&
        amt > profile.tonicFloor &&
        this.evolveTicks % walkPeriod === 0
      ) {
        const steps = profile.tonicIntervals;
        const delta = steps[Math.floor(this.rand() * steps.length)];
        const newFreq = this.getDroneFreqImpl() * Math.pow(2, delta / 12);
        if (newFreq >= 40 && newFreq <= 440) {
          this.setDroneFreqImpl(newFreq);
          mutation.rootFreq = this.getDroneFreqImpl();
        }
      }

      if (amt > profile.textureFloor && this.evolveTicks % profile.texturePeriod === 0) {
        const nextDrift = walk(this.getDriftImpl(), profile.driftRange, 0.72);
        this.setDriftImpl(nextDrift);
        mutation.drift = this.getDriftImpl();

        const nextSub = walk(this.getSubImpl(), profile.subRange, 0.6);
        this.setSubImpl(nextSub);
        mutation.sub = this.getSubImpl();
      }

      this.emitSceneMutation(mutation);
    }, 8000);
  }

  private static mapTimeToRate(t: number): number {
    return 0.02 * Math.pow(100, Math.max(0, Math.min(1, t)));
  }

  private static clamp(value: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, value));
  }

  private static resolveWalkPeriod(
    walkMode: PresetMotionProfile["tonicWalk"],
    amount: number,
  ): number {
    if (walkMode === "restless") return Math.max(3, Math.round(8 - amount * 5));
    if (walkMode === "gentle") return Math.max(4, Math.round(11 - amount * 5));
    return Math.max(5, Math.round(14 - amount * 5));
  }
}
