import {
  Fragment,
  Suspense,
  forwardRef,
  lazy,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";

const ScaleEditorModal = lazy(() =>
  import("./ScaleEditorModal").then((m) => ({ default: m.ScaleEditorModal })),
);
import type { AudioEngine } from "../engine/AudioEngine";
import type { VoiceType } from "../engine/VoiceBuilder";
import { shouldTriggerHoldToggle, muteSoloAfterSceneLoad, levelsWithStashRestored } from "./droneViewLogic";
import { PRESETS, ARRIVAL_PRESET_IDS, type PresetGroup } from "../engine/presets";
import { trackEvent } from "../analytics";
import { JOURNEYS, JOURNEY_IDS, type JourneyId } from "../journey";
import { PARTNER_RELATIONS, type PartnerRelation } from "../partner";
import { VuMeter } from "./VuMeter";
import { DropdownSelect } from "./DropdownSelect";
import { WeatherPad } from "./WeatherPad";
import { EntrainPanel } from "./EntrainPanel";
// VisualizerPreview also pulls the `meditate` chunk (visualizers.ts).
// Lazy-loaded so the chunk only fetches when the user enables the
// preview tile (Settings → APPEARANCE) — it's off by default.
const VisualizerPreview = lazy(() =>
  import("./VisualizerPreview").then((m) => ({ default: m.VisualizerPreview })),
);
import type { Visualizer } from "./visualizers";

const PRESET_GROUPS: PresetGroup[] = [
  "Sacred / Ritual", "Minimal / Just", "Organ / Chamber",
  "Ambient / Cinematic", "Noise / Industrial", "Pulse / Studies",
];
const SHORT_GROUP_LABELS: Partial<Record<PresetGroup, string>> = {
  "Sacred / Ritual": "SACRED",
  "Minimal / Just": "MINIMAL",
  "Organ / Chamber": "ORGAN",
  "Ambient / Cinematic": "AMBIENT",
  "Noise / Industrial": "NOISE",
  "Pulse / Studies": "PULSE",
};
const MORPH_CYCLE = [0, 10, 30, 120] as const;

import type { DroneSessionSnapshot } from "../session";
import type { PitchClass } from "../types";
import { FxBar } from "./FxBar";
import { TouchSlider } from "./TouchSlider";
import { EFFECT_ORDER, type EffectId } from "../engine/FxChain";
import { STORAGE_KEYS } from "../config";
import {
  TANPURA_TUNING_IDS,
  TANPURA_TUNING_LABELS,
  type TanpuraTuningId,
} from "../engine/VoiceBuilder";
import { PITCH_CLASSES, SCALES } from "../scene/droneSceneModel";
import { relationLabels, relationForTuningPick, resolveTuning, resolveTuningRows, planSuggestedVoicing, TUNINGS, RELATIONS, DEGREE_LABELS } from "../microtuning";
import { sampleGoodDrone } from "../goodDrone";
import { useDroneScene, type DroneLivePatch } from "../scene/useDroneScene";
import { autoDetectLinkBridge, getLinkState, onLinkState, sendLinkPlaying, type LinkState } from "../engine/linkBridge";
import {
  followTransportDecision,
  holdStartDelaySec,
  lfoSyncedHz,
  makeLinkClockSnapshot,
  nextPeakAnchor,
  quantizeDelaySec,
  shouldSendPlaying,
  type LinkClockSnapshot,
  type QuantizeGrid,
} from "../engine/linkClock";
import {
  isFlowDone,
  onExpandAdvancedRequested,
  onExpandEditRequested,
  requestOfferFlow,
} from "../tutorial/state";

/** LFO sync modes. "free" runs the user's manual rate; every other
 *  option locks the LFO period to a note-value at the current Link
 *  tempo, so the drone's breathing aligns with the host DAW's grid.
 *  Bar multiples (8/1..2/1) give breath cycles spanning several bars;
 *  they sit before 1/1 so the cycle runs slowest → fastest. The
 *  rate math (lfoSyncedHz) lives in linkClock for unit testing. */
type LfoSyncMode = "free" | "8/1" | "4/1" | "2/1" | "1/1" | "1/2" | "1/4" | "1/8" | "1/16";
const LFO_SYNC_MODES: readonly LfoSyncMode[] = ["free", "8/1", "4/1", "2/1", "1/1", "1/2", "1/4", "1/8", "1/16"];

function loadLfoSyncMode(): LfoSyncMode {
  try {
    const raw = typeof window !== "undefined"
      ? window.localStorage?.getItem(STORAGE_KEYS.lfoSyncMode) ?? ""
      : "";
    if ((LFO_SYNC_MODES as readonly string[]).includes(raw)) return raw as LfoSyncMode;
  } catch { /* noop */ }
  return "free";
}

/** Voice timbre list — each entry has an id, label, hint, and inline SVG.
 * Icons are defined inline (not as separate components) to avoid React
 * Fast Refresh hoisting issues where module-level refs to bottom-of-file
 * function declarations are undefined at evaluation time. */
interface VoiceDef {
  id: VoiceType;
  label: string;
  hint: string;
  icon: React.ReactNode;
}

// Shared SVG wrapper attrs for the 18×18 voice icons.
const V_SVG = {
  width: 18,
  height: 18,
  viewBox: "0 0 18 18",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.4,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

// Variant C prototype — a 270° arc gauge sitting around the voice
// icon. Fill arc length is proportional to level (0..1); empty gap
// at the bottom reads as a "C" so the affordance is unambiguous.
// Inline (not lazy / not extracted) to keep tree-shake + Fast Refresh
// behaviour identical to the rest of this file's icon helpers.
function LevelHalo({ level }: { level: number }) {
  // 28-px viewbox with halo at r=12 leaves ~3 px of breathing room
  // between the 18-px icon and the gauge ring, so the halo reads as
  // a separate object rather than icon ornamentation.
  const r = 12;
  const C = 2 * Math.PI * r;
  const arcLen = C * 0.75;
  const fill = arcLen * Math.max(0, Math.min(1, level));
  return (
    <svg
      className="timbre-btn-halo"
      width={28}
      height={28}
      viewBox="0 0 28 28"
      aria-hidden="true"
    >
      <g transform="rotate(-135 14 14)">
        <circle
          cx={14}
          cy={14}
          r={r}
          className="timbre-btn-halo-track"
          strokeDasharray={`${arcLen} ${C}`}
        />
        <circle
          cx={14}
          cy={14}
          r={r}
          className="timbre-btn-halo-fill"
          strokeDasharray={`${fill} ${C}`}
        />
      </g>
    </svg>
  );
}

// Variant C prototype — per-voice RMS meter strip rendered along the
// bottom of an active tile. Reads time-domain samples from the
// engine's per-voice analyser tap on rAF; writes the resulting RMS
// directly to a DOM ref (no React state) so the meter updates at
// frame rate without re-rendering the parent. Throttled to ~30 fps
// since meters look fine that fast and we don't need 60 setStates
// per voice per second.
function VoiceMeter({
  engine,
  voiceId,
  active,
}: {
  engine: AudioEngine | null;
  voiceId: VoiceType;
  active: boolean;
}) {
  const fillRef = useRef<HTMLSpanElement | null>(null);
  useEffect(() => {
    if (!engine || !active) return;
    let running = true;
    let raf = 0;
    let lastT = 0;
    const buf = new Uint8Array(256);
    const tick = (t: number) => {
      if (!running) return;
      raf = requestAnimationFrame(tick);
      if (t - lastT < 33) return;
      lastT = t;
      const an = engine.getVoiceAnalyser(voiceId);
      if (!an || !fillRef.current) return;
      an.getByteTimeDomainData(buf);
      let sumSq = 0;
      for (let i = 0; i < buf.length; i++) {
        const s = (buf[i] - 128) / 128;
        sumSq += s * s;
      }
      const rms = Math.sqrt(sumSq / buf.length);
      // Drone signals are quiet; map RMS 0..0.35 onto the full strip
      // so even subtle voices show meaningful movement.
      const w = Math.min(1, rms * 2.85);
      fillRef.current.style.width = `${(w * 100).toFixed(1)}%`;
    };
    raf = requestAnimationFrame(tick);
    const fillEl = fillRef.current;
    return () => {
      running = false;
      cancelAnimationFrame(raf);
      if (fillEl) fillEl.style.width = "0%";
    };
  }, [engine, voiceId, active]);
  if (!active) return null;
  return (
    <span className="timbre-btn-meter" aria-hidden="true">
      <span className="timbre-btn-meter-fill" ref={fillRef} />
    </span>
  );
}

/**
 * Eight authored voices — each is a physical / spectral model running
 * in the DroneVoiceProcessor AudioWorklet. Not generic waveform options;
 * each has its own sonic logic and sits in a different musical register.
 */
const VOICES: VoiceDef[] = [
  {
    id: "tanpura", label: "TANPURA",
    hint: "Karplus-Strong plucked string with jawari-style nonlinear bridge. Auto-plucking 4-string cycle, stereo offset taps. The archetypal drone instrument — buzzing, overtone-rich, alive without needing effects.",
    icon: (
      // Four vertical strings over a curved bridge
      <svg {...V_SVG}>
        <path d="M4 2 V 14" />
        <path d="M7 2 V 14" />
        <path d="M10 2 V 14" />
        <path d="M13 2 V 14" />
        <path d="M2 14 Q 9 11, 16 14" strokeWidth="1.6" />
      </svg>
    ),
  },
  {
    id: "reed", label: "REED",
    hint: "Harmonium / shruti-box free-reed additive stack. Odd-heavy harmonic series with per-partial slow wobble, bellows amplitude breath, source-level tanh saturation. Warm, organic, breathing.",
    icon: (
      // Bellows with wind curve
      <svg {...V_SVG}>
        <path d="M3 5 V 13 L 9 13 L 15 10 L 15 8 L 9 5 Z" />
        <path d="M5 7 L 5 11" opacity="0.5" />
        <path d="M7 7 L 7 11" opacity="0.5" />
      </svg>
    ),
  },
  {
    id: "metal", label: "METAL",
    hint: "Singing-bowl / ritual metal voice built from sparse inharmonic bowl modes, including split low resonances and slowly moving upper partials. Darker and purer than a generic bell, with a floating metal halo.",
    icon: (
      // Struck bar with radiating resonance
      <svg {...V_SVG}>
        <path d="M2 9 H 16" strokeWidth="2.2" />
        <path d="M2 6 L 4 4 L 6 6" opacity="0.6" />
        <path d="M8 4 L 10 2 L 12 4" opacity="0.6" />
        <path d="M14 6 L 16 4" opacity="0.6" />
        <path d="M4 13 H 14" opacity="0.5" />
      </svg>
    ),
  },
  {
    id: "air", label: "AIR",
    hint: "Pink noise through three modulated state-variable bandpass resonators at harmonic ratios. Breath-like, tuned wind texture — the sound of air through an open pipe, slowly shifting.",
    icon: (
      // Open pipe with wind swirls
      <svg {...V_SVG}>
        <path d="M4 3 V 15 Q 4 16, 5 16 H 13 Q 14 16, 14 15 V 3" />
        <path d="M6 8 Q 9 6, 12 8" opacity="0.55" />
        <path d="M6 11 Q 9 9, 12 11" opacity="0.55" />
      </svg>
    ),
  },
  {
    id: "piano", label: "PIANO",
    hint: "Inharmonically-stretched harmonic stack with a pink-noise strike transient and a slow breath LFO. A looped sustained piano tone — for ambient piano presets in the Eno / Budd / Hecker / Grouper / Frahm lineage.",
    icon: (
      // Three keys: two white with a black between
      <svg {...V_SVG}>
        <rect x="3" y="3" width="4" height="12" />
        <rect x="7" y="3" width="4" height="12" />
        <rect x="11" y="3" width="4" height="12" />
        <rect x="6" y="3" width="2" height="7" fill="currentColor" />
        <rect x="10" y="3" width="2" height="7" fill="currentColor" />
      </svg>
    ),
  },
  {
    id: "fm", label: "FM",
    hint: "2-op FM synthesis — modulator frequency-modulates carrier, producing controllable inharmonic sidebands. Bell-like metal tones distinct from the modal METAL voice. DX7-era synth drones.",
    icon: (
      // Two small circles = carrier + modulator with a sine wave
      <svg {...V_SVG}>
        <circle cx="5" cy="9" r="2.5" />
        <circle cx="13" cy="9" r="2.5" />
        <path d="M5 9 L 13 9" strokeWidth="0.8" />
      </svg>
    ),
  },
  {
    id: "amp", label: "AMP",
    hint: "Distorted amplifier voice — additive harmonic source pushed through hard tanh saturation and a cabinet low-pass. The sustained-guitar-feedback character of drone metal.",
    icon: (
      // Amp cabinet with a speaker grille
      <svg {...V_SVG}>
        <rect x="3" y="3" width="12" height="13" rx="1" />
        <circle cx="9" cy="9.5" r="3" />
        <circle cx="9" cy="9.5" r="1" fill="currentColor" />
      </svg>
    ),
  },
  {
    id: "noise", label: "NOISE",
    hint: "Untuned broadband bed — white to pink to brown to sub-rumble via COLOR. Tonic-independent; doesn't follow the scale. Hiss beds, wind washes, tape-floor, rain, ritual dust, industrial rumble. Passes through the full FX chain (FREEZE, GRANULAR, CISTERN become expressive here).",
    icon: (
      // Scattered dots — visual shorthand for noise / grain.
      <svg {...V_SVG}>
        <circle cx="4" cy="5" r="0.9" fill="currentColor" />
        <circle cx="9" cy="4" r="0.7" fill="currentColor" />
        <circle cx="14" cy="6" r="0.9" fill="currentColor" />
        <circle cx="6" cy="9" r="0.7" fill="currentColor" />
        <circle cx="11" cy="9.5" r="0.9" fill="currentColor" />
        <circle cx="15" cy="11" r="0.7" fill="currentColor" />
        <circle cx="4" cy="13" r="0.9" fill="currentColor" />
        <circle cx="9" cy="14" r="0.7" fill="currentColor" />
        <circle cx="13" cy="15" r="0.9" fill="currentColor" />
      </svg>
    ),
  },
];

interface DroneViewProps {
  engine: AudioEngine | null;
  /** Quantize performance-grid changes (root/chord/preset/sync-mode) to
   *  the Link grid. "off" keeps the immediate behaviour. Owned by Layout,
   *  set from the Settings → tempo tab. */
  quantizeGrid?: QuantizeGrid | "off";
  onTransportChange?: (playing: boolean) => void;
  onTonicChange?: (root: PitchClass, octave: number) => void;
  onPresetChange?: (presetId: string | null, presetName: string | null) => void;
  onMutateScene?: (intensity: number) => void;
  /** Show the HELD STEADY / DRIFTING / JOURNEY status line under the VU
   *  meter. Opt-in via Settings; off by default. */
  showEvolveIndicator?: boolean;
  /** Push a short "fine-tune active" hint string up to the header
   *  (e.g. "±7 ¢"), or null when no offsets are non-zero or
   *  microtuning isn't engaged. */
  onTuneOffsetChange?: (hint: string | null) => void;
  /** Optional motion-recorder hook — forwarded into useDroneScene so
   *  every meaningful dispatch can be captured for the share URL. */
  onParamRecord?: (id: import("../sceneRecorder").MotionParamId, value: number) => void;
  /** Whether the motion recorder is currently capturing. Drives the
   *  REC MOTION button's active state in the preset panel header. */
  isRecordingMotion?: boolean;
  /** Toggle the motion recorder on/off. */
  onToggleMotionRecord?: () => void;
  /** Feature flag — hides the REC MOTION button unless the user
   *  has explicitly opted in from the Settings modal. */
  motionRecEnabled?: boolean;
  weatherVisual?: import("../config").WeatherVisual;
  kbdActive: boolean;
  onToggleKbd: () => void;
  /** PLAY mode for the QWERTY keyboard. When true, keys sound played
   *  notes (scale degrees above the tonic) instead of moving the root.
   *  Only meaningful while `kbdActive`. */
  kbdPlayMode?: boolean;
  onToggleKbdPlay?: () => void;
  /** True for the first ~10s after HOLD turns on. Voices are still
   *  ramping in and FX feedback states are filling — actions that
   *  rebuild the voice graph (notably ATTUNE, when the new tuning
   *  changes the partial count) get gated to avoid CPU stress + clicks
   *  on top of an unstable graph. */
  warming?: boolean;
  // REC WAV / BOUNCE LOOP / TIMED REC live in the header's
  // ⤓ EXPORT AUDIO dropdown — DroneView no longer owns recorder
  // state. Inline buttons were removed to keep the perform row calm
  // and instrument-like.
  /** MUTATE intensity (0..1). Hoisted from internal state so the
   *  Settings → GENERAL slider and the MUTATE button read the same
   *  source of truth. Persisted in Layout. */
  mutateIntensity?: number;
  /** Currently selected MEDITATE visualizer — used by the inline
   *  preview so DRONE shows what MEDITATE would expand into. */
  meditateVisualizer?: Visualizer;
  /** Tap on the inline preview opens the MEDITATE overlay. */
  onOpenMeditate?: () => void;
  /** Change the active MEDITATE visualizer from the inline tile's
   *  selector — wired to the same handler the overlay's HUD uses. */
  onChangeMeditateVisualizer?: (visualizer: Visualizer) => void;
  /** Pause the inline preview's rAF loop while MEDITATE is open.
   *  Visualizers with module-level offscreen canvases (illuminated
   *  glyphs, petroglyphs, etc.) thrash if two consumers render the
   *  same fn at different sizes simultaneously. */
  meditatePreviewPaused?: boolean;
  /** Whether the inline MEDITATE preview tile is shown. Toggle lives
   *  in the header (right of HOLD); state is hoisted to Layout so
   *  Header and DroneView see the same source of truth. */
  visualPreviewOn?: boolean;
}

export interface DroneViewHandle {
  getSnapshot(): DroneSessionSnapshot;
  applySnapshot(snapshot: DroneSessionSnapshot): void;
  applyLivePatch(patch: DroneLivePatch, options?: { record?: boolean }): void;
  /** Set a single voice's mix level. Routes through scene state so
   *  the UI sliders track the change (vs. calling engine.setVoiceLevel
   *  directly, which the scene reducer would overwrite on next sync). */
  setVoiceLevel(type: import("../engine/VoiceBuilder").VoiceType, level: number): void;
  togglePlay(): void;
  /** Force-rebuild the voice graph in place (no playing-state toggle).
   *  Used for iOS suspend/resume recovery after the AudioContext
   *  returns from "interrupted/suspended" — voices may be zombie. */
  restartDrone(): void;
  setRoot(root: PitchClass): void;
  /** User-originated tonic change (Header dropdown, MIDI note-on,
   *  QWERTY key). Identical to setRoot but advances the ARRIVE
   *  prompt through its TONIC step. Use this for any caller that
   *  represents a real human gesture. */
  setRootFromUser(root: PitchClass): void;
  setOctave(octave: number): void;
  applyPresetById(presetId: string): void;
  startImmediate(root: PitchClass, octave: number, presetId?: string): void;
  /** Ensure the PRESETS disclosure is open. Called by the header
   *  scene-marquee so tapping the currently-playing name expands the
   *  preset list, matching the preset-strip meta button. */
  openPresets(): void;
  /** Apply a user-customised FX chain order (from a share URL or
   *  loaded session). Updates React state, localStorage, and the
   *  engine via the same cascade a manual drag-reorder uses, so a
   *  subsequent render can't overwrite the engine with a stale
   *  locally-persisted order. */
  applyEffectOrder(order: readonly EffectId[]): void;
  /** Played-pitch layer (Option A). In QWERTY PLAY mode a key press
   *  toggles a sustained scale degree above the tonic (snapped to the
   *  active tuning) instead of moving the root — tap to hold, tap again
   *  to release. `degree` is a 0..12 index into the tuning table. */
  togglePlayedNote(degree: number): void;
  /** Shift the PLAY octave register (where the next played note lands)
   *  by `delta` octaves, clamped. Driven by Z/X while in PLAY mode so
   *  octave changes affect the next note, not the whole drone. */
  shiftPlayOctave(delta: number): void;
  /** Release all held played notes (called when PLAY mode or the
   *  keyboard is switched off so notes can't stick). */
  clearPlayedNotes(): void;
}

/**
 * DroneView — the instrument. Prototype layout:
 *   [tonic dial + mode picker]        [climate XY surface]
 *   [DRIFT · AIR · TIME macros]
 *
 * No transport button — the drone is on whenever there's a root set.
 * Tap the tonic pitch to start/retune; tap again to stop.
 */
export const DroneView = forwardRef<DroneViewHandle, DroneViewProps>(function DroneView(
  { engine, quantizeGrid = "off", onTransportChange, onTonicChange, onPresetChange, onMutateScene, showEvolveIndicator = false, onTuneOffsetChange, onParamRecord, isRecordingMotion, onToggleMotionRecord, motionRecEnabled, weatherVisual, kbdActive, onToggleKbd, kbdPlayMode = false, onToggleKbdPlay, warming = false, mutateIntensity: mutateIntensityProp, meditateVisualizer, onOpenMeditate, onChangeMeditateVisualizer, meditatePreviewPaused, visualPreviewOn }: DroneViewProps,
  ref,
) {
  const {
    state,
    setRoot,
    setOctave,
    setScale,
    setTuning,
    setRelation,
    setFineTuneOffsets,
    setPresetMorph,
    setPresetEvolve,
    toggleVoiceLayer,
    setVoiceLevel,
    setNoiseColor,
    setDrift,
    setAir,
    setTime,
    setSub,
    setBloom,
    setGlide,
    setLfoShape,
    setLfoRate,
    setLfoAmount,
    setClimate,
    toggleEffect,
    displayEffects,
    togglePlay,
    restartDrone,
    handlePreset,
    getSnapshot,
    applySnapshot,
    applyLivePatch,
    startImmediate,
    setJourney,
    setPartner,
    setEntrain,
    setCoupleAmount,
    playedNotes,
    playOctave,
    togglePlayedNote,
    shiftPlayOctave,
    resetPlayOctave,
    clearPlayedNotes,
  } = useDroneScene({
    engine,
    onTransportChange,
    onTonicChange,
    onPresetChange,
    onParamRecord,
  });

  // ── History: undo/redo + A/B snapshot slots ──────────────────────
  // History is debounced (400 ms idle after the last state change)
  // so a slider drag doesn't push 60 snapshots per second. While
  // undo/redo or an A/B recall is in flight, pushes are suppressed
  // (otherwise the applySnapshot call would immediately push the
  // just-applied state and drown the redo tail). Cap at 50 entries.
  const HISTORY_LIMIT = 50;
  const historyRef = useRef<DroneSessionSnapshot[]>([]);
  const historyIndexRef = useRef(-1);
  const slotARef = useRef<DroneSessionSnapshot | null>(null);
  const slotBRef = useRef<DroneSessionSnapshot | null>(null);
  const suppressPushRef = useRef(false);
  const [historyUi, setHistoryUi] = useState({
    canUndo: false,
    canRedo: false,
    hasSlotA: false,
    hasSlotB: false,
  });
  const [shapeHintsOn, setShapeHintsOn] = useState<boolean>(() => {
    // Default ON for newcomers (no stored preference) so the macros'
    // plain-English one-liners are visible — recognition over recall.
    // Returning users keep whatever they last toggled.
    try {
      const v = window.localStorage?.getItem("mdrone.shapeHintsOn");
      return v === null || v === undefined ? true : v === "1";
    }
    catch { return true; }
  });
  const toggleShapeHints = () => setShapeHintsOn((v) => {
    const next = !v;
    try { window.localStorage?.setItem("mdrone.shapeHintsOn", next ? "1" : "0"); }
    catch { /* noop */ }
    return next;
  });

  // Shape-panel collapse — on phones the SHAPE column (motion +
  // body + voices + gestures + scale + A/B + LFO2) swamps the XY
  // pad. Default to collapsed on narrow viewports; a header tap
  // toggles it. Desktop never reads this (CSS no-ops the class).
  // TILT and WIDTH are master-bus macros with no scene-state field
  // yet; the engine owns the truth. UI keeps a 0..1 mirror so the
  // slider position is React-managed; the engine call maps:
  //   TILT  : 0..1 → -1..+1   (0.5 = flat, ±6 dB shelves)
  //   WIDTH : 0..1 → 0.4..1.6 (0.5 = unchanged unity stereo)
  // Default 0.5 = neutral; matches engine defaults (tilt=0, width=1).
  const [tiltUi, setTiltUi] = useState<number>(0.5);
  const [widthUi, setWidthUi] = useState<number>(0.5);

  // Variant C prototype — per-voice mute. Lives in component-local
  // state (not the scene snapshot) so presets / share URLs / MIDI
  // recordings aren't polluted while we evaluate the design. Toggling
  // mute stashes the current level and pushes 0 to the engine; un-mute
  // restores the stashed value. If the user nudges the slider while
  // muted, the stash is the *pre-mute* value — un-mute returns there.
  const [mutedVoices, setMutedVoices] = useState<ReadonlySet<VoiceType>>(() => new Set());
  const [soloVoice, setSoloVoice] = useState<VoiceType | null>(null);
  // Mute and solo each stash the levels they zero out, so toggling
  // off restores the user's intended values rather than leaving the
  // bus dead. Solo/mute are mutually exclusive — engaging one clears
  // the other to keep the state machine simple.
  const stashedLevelsRef = useRef<Partial<Record<VoiceType, number>>>({});
  const soloStashRef = useRef<Partial<Record<VoiceType, number>>>({});

  const restoreFromSoloStash = useCallback(() => {
    Object.keys(soloStashRef.current).forEach((k) => {
      const id = k as VoiceType;
      const stashed = soloStashRef.current[id];
      if (typeof stashed === "number") {
        setVoiceLevel(id, stashed);
      }
      delete soloStashRef.current[id];
    });
  }, [setVoiceLevel]);

  const restoreFromMuteStash = useCallback(() => {
    Object.keys(stashedLevelsRef.current).forEach((k) => {
      const id = k as VoiceType;
      const stashed = stashedLevelsRef.current[id];
      if (typeof stashed === "number") {
        setVoiceLevel(id, stashed);
      }
      delete stashedLevelsRef.current[id];
    });
  }, [setVoiceLevel]);

  const toggleMute = useCallback((id: VoiceType) => {
    const levels = levelsWithStashRestored(state.voiceLevels, soloStashRef.current);
    if (soloVoice !== null) {
      restoreFromSoloStash();
      setSoloVoice(null);
    }
    setMutedVoices((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
        const restored = stashedLevelsRef.current[id];
        if (typeof restored === "number") {
          setVoiceLevel(id, restored);
          delete stashedLevelsRef.current[id];
        }
      } else {
        stashedLevelsRef.current[id] = levels[id];
        setVoiceLevel(id, 0);
        next.add(id);
      }
      return next;
    });
  }, [setVoiceLevel, state.voiceLevels, soloVoice, restoreFromSoloStash]);

  const toggleSolo = useCallback((id: VoiceType) => {
    const levels = levelsWithStashRestored(
      state.voiceLevels, stashedLevelsRef.current, soloStashRef.current,
    );
    if (mutedVoices.size > 0) {
      restoreFromMuteStash();
      setMutedVoices(new Set());
    }
    if (soloVoice === id) {
      restoreFromSoloStash();
      setSoloVoice(null);
      return;
    }
    if (soloVoice !== null) restoreFromSoloStash();
    VOICES.forEach((v) => {
      if (v.id === id) return;
      if (!state.voiceLayers[v.id]) return;
      if (levels[v.id] > 0) {
        soloStashRef.current[v.id] = levels[v.id];
        setVoiceLevel(v.id, 0);
      }
    });
    setSoloVoice(id);
  }, [
    setVoiceLevel, state.voiceLayers, state.voiceLevels,
    mutedVoices, soloVoice, restoreFromMuteStash, restoreFromSoloStash,
  ]);

  // Scene/preset/snapshot loads write authored voice levels directly,
  // but mute/solo lives outside the scene reducer (Variant C above) —
  // without a reset, the mute flag survives the load and un-muting
  // restores a stale pre-mute level from the PREVIOUS scene over the
  // freshly loaded one. Flags clear too, not just the stashes: a
  // loaded scene should sound as authored (see muteSoloAfterSceneLoad
  // for the full rationale). No level writes happen here — the loaded
  // snapshot's levels are authoritative.
  const clearMuteSoloForLoad = useCallback(() => {
    const cleared = muteSoloAfterSceneLoad({
      mutedVoices,
      soloVoice,
      muteStash: stashedLevelsRef.current,
      soloStash: soloStashRef.current,
    });
    stashedLevelsRef.current = cleared.muteStash;
    soloStashRef.current = cleared.soloStash;
    setMutedVoices(cleared.mutedVoices);
    setSoloVoice(cleared.soloVoice);
  }, [mutedVoices, soloVoice]);

  // Pitch-locked LFO division cycle — 0 = off, otherwise LFO rate =
  // rootHz / N so pitch changes retune the LFO proportionally
  // (Radigue / Éliane-style). Mirror the engine so cycling through
  // the chip updates both sides. Not localStorage-persisted; scene
  // snapshots carry it when non-zero.
  const [lfoDivision, setLfoDivisionState] = useState<number>(
    () => engine?.getLfoDivision?.() ?? 0,
  );
  useEffect(() => {
    if (engine) engine.setLfoDivision(lfoDivision);
  }, [engine, lfoDivision]);
  const cycleLfoDivision = useCallback(() => {
    setLfoDivisionState((prev) => {
      if (prev === 0) return 1024;
      if (prev === 1024) return 2048;
      if (prev === 2048) return 4096;
      return 0;
    });
  }, []);

  // Tanpura string-tuning picker. Shown in the SHAPE panel only when
  // the tanpura voice is active. Persisted so reloads keep the choice.
  const [tanpuraTuning, setTanpuraTuningState] = useState<TanpuraTuningId>(() => {
    try {
      const raw = typeof window !== "undefined" ? window.localStorage?.getItem(STORAGE_KEYS.tanpuraTuning) : null;
      if (raw && (TANPURA_TUNING_IDS as readonly string[]).includes(raw)) return raw as TanpuraTuningId;
    } catch { /* noop */ }
    return "classic";
  });
  useEffect(() => {
    if (engine) engine.setTanpuraTuning(tanpuraTuning);
  }, [engine, tanpuraTuning]);
  const handleTanpuraTuning = useCallback((id: TanpuraTuningId) => {
    setTanpuraTuningState(id);
    try { window.localStorage?.setItem(STORAGE_KEYS.tanpuraTuning, id); } catch { /* noop */ }
  }, []);

  // Wrap getSnapshot/applySnapshot so tanpuraTuning — which lives in
  // DroneView state rather than the scene reducer — round-trips
  // through PortableScene the same way effectOrder does. Apply routes
  // through handleTanpuraTuning so React state, localStorage, and
  // engine all stay in sync (the useEffect above would otherwise
  // overwrite the engine with the stale local value on next render).
  const getSnapshotWithLocals = useCallback((): DroneSessionSnapshot => {
    const base = getSnapshot();
    const snap: DroneSessionSnapshot = { ...base, tanpuraTuning };
    // lfoDivision lives on the engine (MotionEngine); capture it
    // only when non-zero so legacy saves stay byte-identical for
    // scenes that never touched the pitch-locked LFO.
    const div = engine?.getLfoDivision?.() ?? 0;
    if (div > 0) snap.lfoDivision = div;
    // The merge-based reducer can still hold a division from an earlier scene.
    else delete snap.lfoDivision;
    return snap;
  }, [getSnapshot, tanpuraTuning, engine]);
  const applySnapshotWithLocals = useCallback((snap: DroneSessionSnapshot) => {
    if (snap.tanpuraTuning && snap.tanpuraTuning !== tanpuraTuning) {
      handleTanpuraTuning(snap.tanpuraTuning);
    }
    // Sync local UI state to the scene's lfoDivision so the chip
    // reflects the loaded value (engine side is also set inside
    // applyDroneSnapshot, but our useEffect would otherwise push
    // the stale local 0 back on next render).
    const nextDiv = typeof snap.lfoDivision === "number" ? snap.lfoDivision : 0;
    if (nextDiv !== lfoDivision) setLfoDivisionState(nextDiv);
    // Incoming snapshot's levels are authoritative — drop the local
    // mute/solo stash so un-mute can't restore a pre-load level.
    clearMuteSoloForLoad();
    applySnapshot(snap);
  }, [applySnapshot, handleTanpuraTuning, tanpuraTuning, lfoDivision, clearMuteSoloForLoad]);

  const [shapeCollapsed, setShapeCollapsed] = useState<boolean>(() => {
    try {
      const saved = window.localStorage?.getItem("mdrone.shapeCollapsed");
      if (saved === "1") return true;
      if (saved === "0") return false;
    } catch { /* noop */ }
    return typeof window !== "undefined"
      && typeof window.matchMedia === "function"
      && window.matchMedia("(max-width: 600px)").matches;
  });
  const toggleShapeCollapsed = () => setShapeCollapsed((v) => {
    const next = !v;
    try { window.localStorage?.setItem("mdrone.shapeCollapsed", next ? "1" : "0"); }
    catch { /* noop */ }
    return next;
  });

  const syncHistoryUi = useCallback(() => {
    const next = {
      canUndo: historyIndexRef.current > 0,
      canRedo: historyIndexRef.current < historyRef.current.length - 1,
      hasSlotA: slotARef.current !== null,
      hasSlotB: slotBRef.current !== null,
    };
    setHistoryUi((prev) => (
      prev.canUndo === next.canUndo &&
      prev.canRedo === next.canRedo &&
      prev.hasSlotA === next.hasSlotA &&
      prev.hasSlotB === next.hasSlotB
        ? prev
        : next
    ));
  }, []);

  useEffect(() => {
    if (suppressPushRef.current) return;
    const handle = setTimeout(() => {
      if (suppressPushRef.current) return;
      const snap = getSnapshotWithLocals();
      const hist = historyRef.current;
      hist.splice(historyIndexRef.current + 1);
      hist.push(snap);
      if (hist.length > HISTORY_LIMIT) hist.shift();
      historyIndexRef.current = hist.length - 1;
      syncHistoryUi();
    }, 400);
    return () => clearTimeout(handle);
    // lfoDivision is read off the engine, so list it to make a change to it
    // undoable too.
  }, [state, lfoDivision, getSnapshotWithLocals, syncHistoryUi]);

  // Suppress-release timer is tracked so unmount can't leave a stale
  // callback firing into a dead ref (same hygiene as the other timer
  // refs below). Re-arming also clears any prior pending release so
  // rapid undo/redo can't drop suppression mid-debounce and push the
  // restored snapshot back into history.
  const suppressReleaseTimerRef = useRef<number | null>(null);
  useEffect(() => () => {
    if (suppressReleaseTimerRef.current != null) {
      window.clearTimeout(suppressReleaseTimerRef.current);
    }
  }, []);
  const applyAndSuppress = useCallback((snap: DroneSessionSnapshot) => {
    suppressPushRef.current = true;
    // Undo/redo and A/B recall apply a full snapshot — same staleness
    // hazard as any other load; the wrapper resets the mute/solo stash.
    applySnapshotWithLocals(snap);
    // Release after the push debounce window plus a margin so the
    // next state change from the user re-engages history cleanly.
    if (suppressReleaseTimerRef.current != null) {
      window.clearTimeout(suppressReleaseTimerRef.current);
    }
    suppressReleaseTimerRef.current = window.setTimeout(() => {
      suppressPushRef.current = false;
      suppressReleaseTimerRef.current = null;
    }, 500);
  }, [applySnapshotWithLocals]);

  const undo = useCallback(() => {
    if (historyIndexRef.current <= 0) return;
    historyIndexRef.current -= 1;
    applyAndSuppress(historyRef.current[historyIndexRef.current]);
    syncHistoryUi();
  }, [applyAndSuppress, syncHistoryUi]);

  const redo = useCallback(() => {
    if (historyIndexRef.current >= historyRef.current.length - 1) return;
    historyIndexRef.current += 1;
    applyAndSuppress(historyRef.current[historyIndexRef.current]);
    syncHistoryUi();
  }, [applyAndSuppress, syncHistoryUi]);

  const saveSlotA = useCallback(() => { slotARef.current = getSnapshotWithLocals(); syncHistoryUi(); }, [getSnapshotWithLocals, syncHistoryUi]);
  const saveSlotB = useCallback(() => { slotBRef.current = getSnapshotWithLocals(); syncHistoryUi(); }, [getSnapshotWithLocals, syncHistoryUi]);
  const recallSlotA = useCallback(() => { if (slotARef.current) applyAndSuppress(slotARef.current); }, [applyAndSuppress]);
  const recallSlotB = useCallback(() => { if (slotBRef.current) applyAndSuppress(slotBRef.current); }, [applyAndSuppress]);

  // A/B slot gesture: tap = recall (saves on empty slot), hold = save
  // (overwrites). Same 420 ms threshold the FxBar uses for its long-
  // press → modal gesture, so the "press-and-hold to open/commit" idiom
  // is consistent across the app.
  const slotHoldTimerRef = useRef<number | null>(null);
  const slotHoldFiredRef = useRef(false);
  const cancelSlotHold = useCallback(() => {
    if (slotHoldTimerRef.current !== null) {
      window.clearTimeout(slotHoldTimerRef.current);
      slotHoldTimerRef.current = null;
    }
  }, []);
  const startSlotHold = useCallback((save: () => void) => {
    slotHoldFiredRef.current = false;
    cancelSlotHold();
    slotHoldTimerRef.current = window.setTimeout(() => {
      slotHoldFiredRef.current = true;
      save();
    }, 420);
  }, [cancelSlotHold]);
  const clickSlotA = useCallback(() => {
    if (slotHoldFiredRef.current) {
      slotHoldFiredRef.current = false;
      return;
    }
    if (slotARef.current) recallSlotA();
    else saveSlotA();
  }, [recallSlotA, saveSlotA]);
  const clickSlotB = useCallback(() => {
    if (slotHoldFiredRef.current) {
      slotHoldFiredRef.current = false;
      return;
    }
    if (slotBRef.current) recallSlotB();
    else saveSlotB();
  }, [recallSlotB, saveSlotB]);

  // Progressive disclosure — collapsible sections. Default: collapsed.
  // Persisted to localStorage so the user's layout survives reloads.
  // Backwards-compat: missing keys (e.g. older saves with no `edit`)
  // fall back to defaultDisclosure so users coming from a previous
  // build land on the new Performance Surface defaults.
  const DISCLOSURE_KEY = "mdrone-disclosure";
  type Section = "presets" | "tuning" | "detune" | "perform" | "edit";
  const defaultDisclosure: Record<Section, boolean> = {
    presets: false, tuning: false, detune: false, perform: true, edit: false,
  };
  const [disclosed, setDisclosed] = useState<Record<Section, boolean>>(() => {
    try {
      const raw = localStorage.getItem(DISCLOSURE_KEY);
      return raw ? { ...defaultDisclosure, ...JSON.parse(raw) } : defaultDisclosure;
    } catch { return defaultDisclosure; }
  });
  const toggle = (s: Section) => {
    setDisclosed((prev) => {
      const next = { ...prev, [s]: !prev[s] };
      try { localStorage.setItem(DISCLOSURE_KEY, JSON.stringify(next)); } catch { /* noop */ }
      return next;
    });
  };
  // Delayed "advanced" tour offer (ADVANCED disclosure click) is
  // tracked so unmount can't leave a stale pub-sub publish pending —
  // a leaked offer would otherwise surface against a future mount.
  const advancedOfferTimerRef = useRef<number | null>(null);
  useEffect(() => () => {
    if (advancedOfferTimerRef.current != null) {
      window.clearTimeout(advancedOfferTimerRef.current);
    }
  }, []);

  // MUTATE intensity — local state, not persisted across reloads.
  // 0.25 is an audible but coherent default for typical drones.
  // Source of truth lives in Layout (Settings → GENERAL slider). The
  // local alias keeps the callsites at MUTATE click + tooltip terse.
  const mutateIntensity = mutateIntensityProp ?? 0.25;
  // Scale-editor modal — opens from the ✎ button beside the tuning
  // dropdown so users can author and save custom tuning tables
  // (degrees in cents above the root). See audit P2 — scale editor UI.
  const [scaleEditorOpen, setScaleEditorOpen] = useState(false);

  // ATTUNE throttle — guards the voice-rebuild path that ATTUNE can
  // trigger when the sampled tuning has a different partial count
  // than the active one. Two gates compose:
  //   1. `warming` (10s after HOLD) → button blocked entirely
  //   2. 1.2s click cooldown → covers the bloom-crossfade window so
  //      a rapid second click can't stack a fresh rebuild on top of
  //      one that's still settling.
  const ATTUNE_COOLDOWN_MS = 1200;
  const [attuneCooldown, setAttuneCooldown] = useState(false);
  const attuneCooldownTimerRef = useRef<number | null>(null);
  useEffect(() => () => {
    if (attuneCooldownTimerRef.current != null) {
      window.clearTimeout(attuneCooldownTimerRef.current);
    }
  }, []);
  const attuneDisabled = warming || attuneCooldown;
  const attuneTitle = warming
    ? "Engine warming up — wait ~10s before retuning so the voice rebuild doesn't stack on top of voices still settling"
    : attuneCooldown
      ? "ATTUNE just fired — wait a moment for the bloom crossfade to settle before retuning again"
      : "ATTUNE — sample a curated microtonal tuning + subtle (±2–5¢) detune for the current preset. Touches only the tuning layer: voicing, FX, and motion are preserved. Click again for a different tuning.";

  // LFO ↔ tempo sync. When `lfoSyncMode` is non-free the LFO rate is
  // driven by tempo × division and the user's manual macro becomes a
  // read-only display. Tempo source is the Link bridge when connected,
  // otherwise the bridge's default 120 BPM fallback so the chip still
  // functions offline. Persisted to localStorage so the mode survives
  // reloads.
  const [lfoSyncMode, setLfoSyncMode] = useState<LfoSyncMode>(() => loadLfoSyncMode());
  const [linkState, setLinkState] = useState<LinkState>(() => getLinkState());
  // Refs read by the (stable) phase-lock / quantize callbacks so they
  // see the latest engine, snapshot, mode, and grid without re-binding.
  const engineRef = useRef(engine);
  useEffect(() => { engineRef.current = engine; }, [engine]);
  const lfoSyncModeRef = useRef(lfoSyncMode);
  useEffect(() => { lfoSyncModeRef.current = lfoSyncMode; }, [lfoSyncMode]);
  const quantizeGridRef = useRef<QuantizeGrid | "off">(quantizeGrid);
  useEffect(() => { quantizeGridRef.current = quantizeGrid; }, [quantizeGrid]);
  // Latest Link timing snapshot, stamped against the audio clock at
  // message arrival. Null whenever Link is disconnected → phase-lock and
  // quantize fall back to their immediate behaviour.
  const snapshotRef = useRef<LinkClockSnapshot | null>(null);

  // ── Transport (HOLD) ↔ Link ──────────────────────────────────────
  // HOLD is mdrone's transport. When Link is connected, a start (local
  // or peer-driven) lands on the next shared boundary instead of firing
  // immediately, and we follow the session's play/stop. Refs mirror the
  // reactive bits so the (mount-once) Link subscription and the stable
  // toggle callbacks see the latest values without re-binding.
  const playingRef = useRef(state.playing);
  useEffect(() => { playingRef.current = state.playing; }, [state.playing]);
  const togglePlayRef = useRef(togglePlay);
  useEffect(() => { togglePlayRef.current = togglePlay; }, [togglePlay]);
  const linkStateRef = useRef(linkState);
  useEffect(() => { linkStateRef.current = linkState; }, [linkState]);
  // Pending boundary-aligned HOLD start (armed but not yet sounding).
  const holdTimerRef = useRef<number | null>(null);
  // Last play flag we acted on — the echo guard. Edge-detected so a
  // stream of identical 20 Hz updates never re-toggles the transport,
  // and our own set_playing coming back as a broadcast is absorbed.
  const lastLinkPlayingRef = useRef<boolean>(getLinkState().playing);

  const clearHoldTimer = useCallback(() => {
    if (holdTimerRef.current != null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  }, []);
  const isEngagedOrArmed = useCallback(
    () => playingRef.current || holdTimerRef.current != null,
    [],
  );
  // Start the drone on the next shared boundary; immediately when Link is
  // offline (no snapshot) so disconnected HOLD behaves exactly as before.
  const engageHoldAtBoundary = useCallback(() => {
    clearHoldTimer();
    if (playingRef.current) return;
    const eng = engineRef.current;
    const snap = snapshotRef.current;
    const delay = eng ? holdStartDelaySec(snap, quantizeGridRef.current, snap != null, eng.now()) : 0;
    if (delay <= 0) { togglePlayRef.current(); return; }
    holdTimerRef.current = window.setTimeout(() => {
      holdTimerRef.current = null;
      if (!playingRef.current) togglePlayRef.current();
    }, delay * 1000);
  }, [clearHoldTimer]);
  // Stop now and cancel any pending arm. engine.stopDrone (inside
  // togglePlay) releases the voices — the drone's equivalent of a flush.
  const stopHoldNow = useCallback(() => {
    clearHoldTimer();
    if (playingRef.current) togglePlayRef.current();
  }, [clearHoldTimer]);
  // Local HOLD press: mirror intent to the session (once, only on a real
  // change so joining a playing session sends nothing), then start on the
  // shared boundary / stop immediately.
  const handleHoldToggle = useCallback(() => {
    const { playing: linkPlaying, connected } = linkStateRef.current;
    if (isEngagedOrArmed()) {
      if (shouldSendPlaying(false, linkPlaying, connected)) sendLinkPlaying(false);
      stopHoldNow();
    } else {
      if (shouldSendPlaying(true, linkPlaying, connected)) sendLinkPlaying(true);
      engageHoldAtBoundary();
    }
  }, [isEngagedOrArmed, stopHoldNow, engageHoldAtBoundary]);
  // Peer-driven transport: follow genuine start/stop edges only. Never
  // sends set_playing back (that's the echo). A disconnect resets the
  // guard (so reconnecting to a live session re-joins) but never stops
  // the drone — offline HOLD keeps sounding.
  const followRemoteTransport = useCallback((s: LinkState) => {
    if (!s.connected) { lastLinkPlayingRef.current = false; return; }
    const action = followTransportDecision(lastLinkPlayingRef.current, s.playing);
    lastLinkPlayingRef.current = s.playing;
    if (action === "start" && !isEngagedOrArmed()) engageHoldAtBoundary();
    else if (action === "stop" && isEngagedOrArmed()) stopHoldNow();
  }, [isEngagedOrArmed, engageHoldAtBoundary, stopHoldNow]);
  const followRemoteTransportRef = useRef(followRemoteTransport);
  useEffect(() => { followRemoteTransportRef.current = followRemoteTransport; }, [followRemoteTransport]);

  useEffect(() => {
    // Silent auto-detect on mount — if the bridge isn't running,
    // nothing happens. Explicit enable (with retries) is driven
    // from Settings via enableLinkBridge().
    autoDetectLinkBridge();
    const unsub = onLinkState((s) => {
      setLinkState(s);
      const eng = engineRef.current;
      snapshotRef.current = eng && s.connected
        ? makeLinkClockSnapshot(s, eng.now())
        : null;
      followRemoteTransportRef.current(s);
    });
    return unsub;
  }, []);
  // Cancel a pending armed start if the component unmounts mid-arm.
  useEffect(() => clearHoldTimer, [clearHoldTimer]);
  useEffect(() => {
    try { window.localStorage?.setItem(STORAGE_KEYS.lfoSyncMode, lfoSyncMode); } catch { /* noop */ }
  }, [lfoSyncMode]);
  // When sync is active, continuously push the computed rate to the
  // engine so tempo changes track in real time. Clamped to the
  // macro's 0.05..8 Hz range so fast divisions at high BPM don't
  // overdrive the LFO.
  useEffect(() => {
    if (lfoSyncMode === "free") return;
    const hz = Math.max(0.05, Math.min(8, lfoSyncedHz(lfoSyncMode, linkState.tempo)));
    setLfoRate(hz);
  }, [lfoSyncMode, linkState.tempo, setLfoRate]);
  const lfoSyncActive = lfoSyncMode !== "free";

  // ── Phase-lock: peak-on-downbeat ─────────────────────────────────
  // Re-anchor the breathing LFO so its peak lands on the next viable
  // downbeat. An OscillatorNode's phase can't be set, so the engine
  // crossfades in a fresh oscillator started at the computed time. Phase
  // only needs (re)setting on discrete events because at constant tempo
  // the offset is fixed; we trigger on sync engage/mode change and after
  // a tempo change settles. Stable (reads refs) so the trigger effects
  // don't re-bind. No-op while free or disconnected (snapshot null).
  const reanchorLfoToGrid = useCallback(() => {
    const eng = engineRef.current;
    const snap = snapshotRef.current;
    const mode = lfoSyncModeRef.current;
    if (!eng || !snap || mode === "free") return;
    const hz = Math.max(0.05, Math.min(8, lfoSyncedHz(mode, snap.bpm)));
    const { startTime } = nextPeakAnchor(snap, hz, eng.now());
    eng.reanchorLfo(startTime);
  }, []);
  // Engage / mode change → re-anchor immediately. `engine` is a dep so a
  // sync mode that was already active when the audio engine boots (or
  // Link connects) still anchors once the engine exists.
  useEffect(() => {
    if (lfoSyncMode === "free" || !linkState.connected || !engine) return;
    reanchorLfoToGrid();
  }, [lfoSyncMode, linkState.connected, engine, reanchorLfoToGrid]);
  // Tempo change → re-anchor after tempo is stable ~400 ms. A newer tempo
  // (or unmount) cancels the pending re-anchor via cleanup, so superseded
  // anchors never fire. Guards inside cover free/disconnected.
  useEffect(() => {
    const id = window.setTimeout(reanchorLfoToGrid, 400);
    return () => window.clearTimeout(id);
  }, [linkState.tempo, reanchorLfoToGrid]);

  // ── Grid-quantize (opt-in) ───────────────────────────────────────
  // Defer a performance-grid change to the next Link boundary when
  // quantize is on AND Link is connected; otherwise run it now (also the
  // fallback if Link drops). If the user changes the same target twice
  // before the boundary, both fire in order and the latest wins.
  const quantizeApply = useCallback((fn: () => void) => {
    const eng = engineRef.current;
    const snap = snapshotRef.current;
    const delay = eng
      ? quantizeDelaySec(snap, quantizeGridRef.current, snap != null, eng.now())
      : 0;
    if (delay <= 0) { fn(); return; }
    window.setTimeout(fn, delay * 1000);
  }, []);

  const cycleLfoSyncMode = useCallback(() => {
    quantizeApply(() => setLfoSyncMode((cur) => LFO_SYNC_MODES[(LFO_SYNC_MODES.indexOf(cur) + 1) % LFO_SYNC_MODES.length]));
  }, [quantizeApply]);
  // User-customised effect chain order, persisted in localStorage.
  // Hydrated from storage on mount; any invalid / missing value falls
  // back to the canonical EFFECT_ORDER. Every change is pushed to the
  // engine via setEffectOrder. Per audit P2 — drag-reorderable FX chain.
  const [effectOrder, setEffectOrder] = useState<readonly EffectId[]>(() => {
    try {
      const raw = typeof window !== "undefined" ? window.localStorage?.getItem(STORAGE_KEYS.effectOrder) : null;
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length === EFFECT_ORDER.length) {
          const known = new Set<string>(EFFECT_ORDER);
          const seen = new Set<string>();
          const ok = parsed.every((x) => typeof x === "string" && known.has(x) && !seen.has(x) && (seen.add(x), true));
          if (ok) return parsed as EffectId[];
        }
      }
    } catch { /* swallow — fall back to default */ }
    return EFFECT_ORDER;
  });
  // Push the hydrated / latest order to the engine whenever either
  // changes. `engine` may be null during the first render before the
  // AudioContext boots — the engine spin-up path will pick up the
  // current order from state at that point.
  useEffect(() => {
    if (engine) engine.setEffectOrder(effectOrder);
  }, [engine, effectOrder]);
  const handleEffectReorder = useCallback((next: readonly EffectId[]) => {
    setEffectOrder(next);
    try { window.localStorage?.setItem(STORAGE_KEYS.effectOrder, JSON.stringify(next)); } catch { /* noop */ }
  }, []);

  // FX suppressed by runtime stability mechanisms (adaptive mitigation
  // and/or LIVE SAFE). Both overlays force the live FxChain off while
  // preserving user intent, so FxBar renders these as ON-but-suppressed
  // rather than confusing the user with a button that flipped itself.
  const [adaptiveBypassed, setAdaptiveBypassed] = useState<readonly EffectId[]>([]);
  const [liveSafeBypassed, setLiveSafeBypassed] = useState<readonly EffectId[]>([]);
  useEffect(() => {
    if (!engine) return;
    return engine.subscribeAdaptiveStability((s) => setAdaptiveBypassed(s.bypassedFx));
  }, [engine]);
  useEffect(() => {
    if (!engine) return;
    return engine.subscribeLiveSafe((s) => setLiveSafeBypassed(s.suppressedFx));
  }, [engine]);
  const suppressedFx = useMemo<ReadonlySet<EffectId>>(
    () => new Set<EffectId>([...adaptiveBypassed, ...liveSafeBypassed]),
    [adaptiveBypassed, liveSafeBypassed],
  );

  // Voices the active voice-cap (low-core auto-degrade and/or LIVE SAFE)
  // is silencing while the scene still intends them. Shown dimmed so the
  // tile row doesn't claim a capped voice is sounding — mirrors how FX
  // suppressed by audio protection are rendered. Recomputed when the
  // intended layers change or either subsystem adjusts the cap at runtime.
  const [suppressedVoices, setSuppressedVoices] = useState<ReadonlySet<VoiceType>>(
    () => new Set<VoiceType>(),
  );
  useEffect(() => {
    if (!engine) {
      setSuppressedVoices(new Set<VoiceType>());
      return;
    }
    const sync = () => setSuppressedVoices(new Set<VoiceType>(engine.getSuppressedVoices()));
    sync();
    // Two subsystems move the active voice cap: LIVE SAFE clamps it
    // explicitly, and adaptive stability lowers it under sustained load
    // (stage-3 voice-density mitigation, then restores on recovery).
    // Subscribe to both so the cue can't go stale on an adaptive change.
    const offLiveSafe = engine.subscribeLiveSafe(sync);
    const offAdaptive = engine.subscribeAdaptiveStability(sync);
    return () => { offLiveSafe(); offAdaptive(); };
  }, [engine, state.voiceLayers]);

  // ARRIVE choreography — a tiny 3-step state machine that runs only
  // on a true first launch (no prior autosave). Teaches the most
  // playable controls in order: SHAPE → WEATHER → TONIC. Strictly
  // gesture-driven: each step advances only on real user interaction
  // with that surface; no auto-advance timers.
  //
  // Linger: between SHAPE→WEATHER and WEATHER→TONIC, the next
  // callout + glow are suppressed for ARRIVE_LINGER_MS so the user
  // can hear the change they just made before being prompted again.
  // TONIC has no linger — gesture dismisses immediately.
  type ArriveStep = "shape" | "weather" | "tonic" | null;
  const ARRIVE_LINGER_MS = 5000;
  const [arriveStep, setArriveStep] = useState<ArriveStep>(() => {
    try { return !localStorage.getItem("mdrone-autosave") ? "shape" : null; }
    catch { return "shape"; }
  });
  const [arriveLingering, setArriveLingering] = useState(false);
  const lingerTimerRef = useRef<number | null>(null);
  const advanceArrive = useCallback((from: NonNullable<ArriveStep>) => {
    setArriveStep((s) => {
      if (s !== from) return s;
      if (from === "tonic") return null;
      const next: ArriveStep = from === "shape" ? "weather" : "tonic";
      if (lingerTimerRef.current !== null) {
        window.clearTimeout(lingerTimerRef.current);
      }
      setArriveLingering(true);
      lingerTimerRef.current = window.setTimeout(() => {
        setArriveLingering(false);
        lingerTimerRef.current = null;
      }, ARRIVE_LINGER_MS);
      return next;
    });
  }, []);
  useEffect(() => {
    return () => {
      if (lingerTimerRef.current !== null) {
        window.clearTimeout(lingerTimerRef.current);
        lingerTimerRef.current = null;
      }
    };
  }, []);
  // True only when the current step's callout/glow should actually
  // render (i.e. step is set AND we're not inside a linger window).
  const arriveVisible = arriveStep !== null && !arriveLingering;
  // Back-compat alias for downstream code referring to the older
  // single-flag intro. WEATHER pad's pulse follows the same gate.
  const weatherIntro = arriveStep === "weather" && arriveVisible;

  // Auto-open the DETUNE disclosure when fine-tune offsets become
  // non-zero (e.g. loading a preset or share URL with authored
  // detune). Kept transient — only the manual toggle persists to
  // localStorage, so the next load without offsets falls back to
  // the user's explicit preference rather than sticking open.
  //
  // This is a deliberate set-state-in-effect: the trigger is an
  // external source-of-truth change (state.fineTuneOffsets, mutated
  // by reducer dispatch), and we sync the local disclosure state to
  // it. There's no derived alternative that lets the user manually
  // collapse without re-opening on the next render.
  useEffect(() => {
    if (disclosed.detune) return;
    if (!state.fineTuneOffsets.some((o) => o !== 0)) return;
    setDisclosed((prev) => ({ ...prev, detune: true }));
  }, [state.fineTuneOffsets, disclosed.detune]);

  // Tutorial — when the advanced flow is triggered from Settings,
  // the DroneView ADVANCED section needs to be open so the spotlight
  // can land on MICROTONAL + the tuning picker underneath.
  useEffect(() => {
    return onExpandAdvancedRequested(() => {
      setDisclosed((prev) => prev.tuning ? prev : { ...prev, tuning: true });
    });
  }, []);

  // Effects tour anchors on `[data-tutor="fx-bar"]` which lives
  // inside the EDIT disclosure (default closed). Same pattern as
  // ADVANCED above — open EDIT before the spotlight tries to land.
  useEffect(() => {
    return onExpandEditRequested(() => {
      setDisclosed((prev) => prev.edit ? prev : { ...prev, edit: true });
    });
  }, []);

  // Push a short "fine-tune active" hint to the header. The hint is
  // `±N ¢` where N is the largest absolute offset, only when both
  // tuningId + relationId are set and at least one finite, non-zero
  // offset exists. Otherwise null (header hides the pill).
  //
  // Note: state.fineTuneOffsets can contain sparse slots (undefined)
  // because the slider onChange spreads an empty array and assigns
  // by index. Filter to finite numbers before computing the peak so
  // the hint never reads "±NaN ¢".
  useEffect(() => {
    if (!onTuneOffsetChange) return;
    if (!state.tuningId || !state.relationId) {
      onTuneOffsetChange(null);
      return;
    }
    const finite = state.fineTuneOffsets.filter(
      (o): o is number => typeof o === "number" && Number.isFinite(o),
    );
    const peak = finite.length > 0 ? Math.max(...finite.map(Math.abs)) : 0;
    if (peak === 0) {
      onTuneOffsetChange(null);
      return;
    }
    const rounded = Math.round(peak * 10) / 10;
    onTuneOffsetChange(`±${rounded.toFixed(1)} ¢`);
  }, [state.fineTuneOffsets, state.tuningId, state.relationId, onTuneOffsetChange]);

  // Active preset-group tab. Follows the active preset's group
  // automatically; a user tab-click overrides until the preset changes.
  // Purely derived — no refs, no effects.
  const presetGroupForActive = (
    state.activePresetId
      ? PRESETS.find((p) => p.id === state.activePresetId)?.group
      : null
  ) ?? PRESET_GROUPS[0];
  const [tabOverride, setTabOverride] = useState<{
    group: PresetGroup;
    presetId: string | null;
  } | null>(null);

  // Scene-chain morph — when seconds > 0, clicking a preset runs a
  // fade-out → snap → fade-in crossfade via AudioEngine.morphRun so
  // back-to-back scenes in a 30-min set aren't abrupt cuts.
  // Transient UI-only state; not persisted.
  const [morphSeconds, setMorphSeconds] = useState<number>(0);
  const cycleMorph = useCallback(() => {
    setMorphSeconds((prev) => {
      const i = MORPH_CYCLE.indexOf(prev as (typeof MORPH_CYCLE)[number]);
      return MORPH_CYCLE[(i + 1) % MORPH_CYCLE.length];
    });
  }, []);
  const morphLabel = morphSeconds === 0
    ? "CUT"
    : morphSeconds < 60
      ? `${morphSeconds}s`
      : `${Math.round(morphSeconds / 60)}m`;
  const onPresetClick = useCallback((presetId: string, group: PresetGroup) => {
    // Presets are loads too: reset mute/solo so the preset sounds as
    // authored instead of inheriting stale mute flags/stash. The whole
    // load (incl. any morph) is quantized to the Link grid when enabled.
    const run = () => { clearMuteSoloForLoad(); handlePreset(presetId); setTabOverride({ group, presetId }); };
    quantizeApply(() => {
      if (morphSeconds > 0 && engine) {
        engine.morphRun(run, morphSeconds);
      } else {
        run();
      }
    });
  }, [engine, handlePreset, morphSeconds, clearMuteSoloForLoad, quantizeApply]);
  const presetTab =
    tabOverride && tabOverride.presetId === state.activePresetId
      ? tabOverride.group
      : presetGroupForActive;
  const visiblePresets = PRESETS
    .filter((p) => p.group === presetTab && !p.hidden)
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name));
  const microtunedBaseIntervals =
    state.tuningId && state.relationId
      ? resolveTuning(state.tuningId, state.relationId)
      : [];
  const microtunedLabels =
    state.tuningId && state.relationId
      ? relationLabels(state.relationId)
      : [];
  // Per-degree display rows (label + cents + known ratio) in the same
  // pick order as microtunedBaseIntervals — used to annotate the readout
  // chips with ratios where the tuning is just-intonation.
  const microtunedRatioRows =
    state.tuningId && state.relationId
      ? resolveTuningRows(state.tuningId, state.relationId)
      : [];
  const fineDetuneRows = microtunedBaseIntervals
    .map((base, index) => ({
      index,
      base,
      label: microtunedLabels[index] ?? `INT ${index + 1}`,
      offset: state.fineTuneOffsets[index] ?? 0,
    }))
    .filter((row) => row.index > 0);
  const intervalReadoutRows = microtunedBaseIntervals.map((base, index) => {
    const offset = index === 0 ? 0 : (state.fineTuneOffsets[index] ?? 0);
    const final = index === 0 ? 0 : base + offset;
    return {
      index,
      label: microtunedLabels[index] ?? `INT ${index + 1}`,
      final,
      offset,
      ratio: microtunedRatioRows[index]?.ratio ?? null,
    };
  });
  // Suggested voicing for the selected tuning — drives the explicit
  // "apply voicing" button (never auto-applied on a tuning pick).
  const selectedTuning = state.tuningId ? TUNINGS.find((t) => t.id === state.tuningId) : undefined;
  const suggestedVoicing = selectedTuning?.suggestedVoicing ?? null;
  const suggestedVoicingLabel = (suggestedVoicing ?? [])
    .map((id) => VOICES.find((v) => v.id === id)?.label ?? id.toUpperCase())
    .join(" + ");
  const applySuggestedVoicing = () => {
    if (!suggestedVoicing || suggestedVoicing.length === 0) return;
    const plan = planSuggestedVoicing(VOICES.map((v) => v.id), suggestedVoicing, state.voiceLevels);
    // One recorded patch → a single undoable voice-mix change. Turns the
    // suggested voices on (preserving audible levels) and the rest off;
    // leaves the tuning/relation untouched.
    applyLivePatch({
      voiceLayers: plan.layers as Record<VoiceType, boolean>,
      voiceLevels: { ...state.voiceLevels, ...plan.levels } as Record<VoiceType, number>,
    });
    trackEvent("tuning/apply-voicing");
  };
  // Microtonal mode is active when both a tuning and a relation are
  // set — the same condition that gates `resolveTuning` above. Kept
  // as a single derived boolean so the MODE tab UI and the downstream
  // rendering can't disagree.
  const modeIsMicro = Boolean(state.tuningId && state.relationId);

  // Keyboard shortcuts — Space: HOLD, Cmd/Ctrl+Z: undo, Cmd/Ctrl+Shift+Z: redo.
  // Ignored while typing into an input/textarea/contentEditable.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (e.code === "Space") {
        // Only hijack Space when it wouldn't operate the focused
        // control — Tab-to-button + Space must activate the button
        // (likewise selects, links, ARIA widgets), not toggle HOLD.
        // The predicate also drops key-repeat so holding Space down
        // doesn't retoggle the transport.
        if (!shouldTriggerHoldToggle({ code: e.code, repeat: e.repeat, target: e.target as HTMLElement | null })) {
          return;
        }
        e.preventDefault();
        handleHoldToggle();
        return;
      }
      const mod = e.metaKey || e.ctrlKey;
      if (mod && (e.key === "z" || e.key === "Z")) {
        e.preventDefault();
        if (e.shiftKey) redo(); else undo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handleHoldToggle, undo, redo]);

  const dismissWeatherIntro = useCallback(() => advanceArrive("weather"), [advanceArrive]);

  // Explicit user-originated tonic setter. Use ONLY at UI call sites
  // (piano keys, mobile dropdown, MIDI note-on, QWERTY tonic) — not
  // for programmatic paths like scene/preset/share/autosave restore.
  // Those still use the raw `setRoot` so loading a scene with a
  // different root never accidentally advances ARRIVE.
  const setRootFromUser = useCallback<typeof setRoot>((pc) => {
    // Quantize the pitch change to the Link grid (also the implicit drone
    // start — the drone is on whenever a root is set). The tutorial
    // advance fires immediately, not on the boundary.
    quantizeApply(() => setRoot(pc));
    advanceArrive("tonic");
  }, [setRoot, advanceArrive, quantizeApply]);

  useImperativeHandle(ref, () => ({
    getSnapshot: getSnapshotWithLocals,
    applySnapshot: applySnapshotWithLocals,
    applyLivePatch,
    setVoiceLevel,
    // Link-aware HOLD: starts on the shared boundary and follows the
    // session when connected; identical to raw togglePlay when offline.
    togglePlay: handleHoldToggle,
    restartDrone,
    setRoot,
    setRootFromUser,
    setOctave,
    applyPresetById(presetId) {
      // Same staleness hazard as onPresetClick — see clearMuteSoloForLoad.
      clearMuteSoloForLoad();
      handlePreset(presetId);
    },
    startImmediate,
    openPresets() {
      setDisclosed((prev) => prev.presets ? prev : { ...prev, presets: true });
    },
    applyEffectOrder: handleEffectReorder,
    togglePlayedNote,
    shiftPlayOctave,
    clearPlayedNotes,
  }), [
    getSnapshotWithLocals,
    applySnapshotWithLocals,
    applyLivePatch,
    setVoiceLevel,
    setOctave,
    setRoot,
    setRootFromUser,
    startImmediate,
    handleHoldToggle,
    restartDrone,
    handlePreset,
    handleEffectReorder,
    clearMuteSoloForLoad,
    togglePlayedNote,
    shiftPlayOctave,
    clearPlayedNotes,
  ]);

  return (
    <>
    <div className="drone-layout">
      <div className="preset-vu-wide">
        <VuMeter
          analyser={engine?.getAnalyser() ?? null}
          width={600}
          height={16}
          isActive={() => engine?.isPlaying() ?? false}
        />
      </div>
      {/* Aliveness indicator — a drone's reward is slow evolution, so the
          UI can signal whether the sound is drifting on its own. Reads
          reactive scene state only (EVOLVE macro + JOURNEY); no engine
          coupling. Opt-in via Settings (off by default); sits just under
          the VU meter. */}
      {showEvolveIndicator && (
        <div
          className={`drone-pulse${(state.journey || state.evolve > 0.001) ? " is-alive" : ""}`}
          aria-live="polite"
        >
          <span className="drone-pulse-dot" aria-hidden="true" />
          <span className="drone-pulse-label">
            {state.journey
              ? `ON A JOURNEY · ${JOURNEYS[state.journey].label}`
              : state.evolve > 0.001
                ? `DRIFTING · ${Math.round(state.evolve * 100)}%`
                : "HELD STEADY"}
          </span>
        </div>
      )}
      <div className="panel preset-panel preset-panel-wide">
        {/* Compact preset strip — active preset meta, inline keyboard,
            tonic readout, expand chevron. Converted from a single
            <button> to a flex row so the inline keyboard can host its
            own clickable keys without nesting-button invariants. */}
        <div className="preset-strip">
          {/* Row 1 — IDENTITY: what scene is loaded, + global scene
              actions (morph, expand chevron). No tonic / no keys. */}
          <div className="preset-strip-identity">
          <button
            type="button"
            data-tutor="presets"
            className="preset-strip-meta-btn"
            onClick={() => toggle("presets" as Section)}
            title="Click to browse presets"
          >
            {(() => {
              const active = PRESETS.find((p) => p.id === state.activePresetId);
              return active ? (
                <>
                  <span
                    className="preset-strip-icon"
                    style={{ ["--icon" as string]: `url(/preset-icons/${active.id}.svg)` } as React.CSSProperties}
                    aria-hidden="true"
                  />
                  <span className="preset-strip-meta">
                    <span className="preset-strip-name">{active.name}</span>
                    <span className="preset-strip-attr">{active.attribution}</span>
                  </span>
                </>
              ) : (
                <span className="preset-strip-name">No preset</span>
              );
            })()}
          </button>
          {/* Two visually grouped clusters next to the playing-preset
              identity:
                · TRIGGERS — momentary actions (ATTUNE / MUTATE),
                  always reachable without expanding the preset list.
                · STATE — persistent scene controls (PARTNER /
                  JOURNEY / XFADE) that read dim-when-off and
                  light up with their value when active. The "off"
                  word never appears: state is conveyed by glow,
                  not by reading text.
              On mobile each cluster wraps to its own row inside the
              identity flex container (`flex-wrap: wrap`). */}
          <div className="preset-strip-actions-triggers">
            <button
              type="button"
              data-tutor="good-drone"
              className="preset-mut-btn preset-strip-action preset-mut-btn-hero"
              disabled={attuneDisabled}
              onClick={() => {
                if (attuneDisabled) return;
                const g = sampleGoodDrone();
                setTuning(g.tuningId);
                setRelation(g.relationId);
                setFineTuneOffsets(g.fineTuneOffsets);
                // Throttle: block re-fire for the bloom-crossfade
                // window. Independent of `warming` so the user can
                // still ATTUNE quickly once the engine has settled.
                setAttuneCooldown(true);
                if (attuneCooldownTimerRef.current != null) {
                  window.clearTimeout(attuneCooldownTimerRef.current);
                }
                attuneCooldownTimerRef.current = window.setTimeout(() => {
                  setAttuneCooldown(false);
                  attuneCooldownTimerRef.current = null;
                }, ATTUNE_COOLDOWN_MS);
              }}
              title={attuneTitle}
              aria-label="Attune — sample a curated microtonal tuning"
              aria-disabled={attuneDisabled}
            >
              <span className="preset-mut-btn-label">ATTUNE</span>
              <span className="preset-mut-btn-icon" aria-hidden="true">✦</span>
              <span className="ctrl-caption" aria-hidden="true">new tuning</span>
            </button>
            <button
              type="button"
              className="preset-mut-btn preset-strip-action"
              onClick={() => onMutateScene?.(mutateIntensity)}
              title={`MUTATE — one-shot random perturbation of the current scene by ${Math.round(mutateIntensity * 100)}% (voice mix, macros, effect levels). Fires once per click.`}
              aria-label="Mutate the current scene"
              data-midi-id="mutate"
            >
              <span className="preset-mut-btn-label">MUTATE</span>
              <span className="preset-mut-btn-icon" aria-hidden="true">↯</span>
              <span className="ctrl-caption" aria-hidden="true">nudge sound</span>
            </button>
          </div>
          <div className="preset-strip-actions-state">
            <DropdownSelect
              value={state.partner.enabled ? state.partner.relation : ""}
              options={[
                { value: "", label: "PARTNER" },
                ...PARTNER_RELATIONS.map((r) => ({ value: r, label: `PARTNER · ${r}` })),
              ]}
              onChange={(v) => {
                if (v === "") {
                  setPartner({ ...state.partner, enabled: false });
                } else {
                  setPartner({ enabled: true, relation: v as PartnerRelation });
                }
              }}
              className={`preset-journey-select preset-strip-action-select preset-strip-action-state${
                state.partner.enabled ? " preset-strip-action-on" : ""
              }`}
              title="PARTNER — sympathetic second drone layer at a fixed musical relation."
              ariaLabel="Sympathetic partner"
            />
            <DropdownSelect
              value={state.journey ?? ""}
              options={[
                { value: "", label: "JOURNEY" },
                ...JOURNEY_IDS.map((id) => ({ value: id, label: `JOURNEY · ${JOURNEYS[id].label}` })),
              ]}
              onChange={(v) => setJourney(v === "" ? null : (v as JourneyId))}
              className={`preset-journey-select preset-strip-action-select preset-strip-action-state${
                state.journey ? " preset-strip-action-on" : ""
              }`}
              title="JOURNEY (~20 min) — authored 4-phase ritual: arrival → bloom → suspension → dissolve. While active, replaces EVOLVE's automatic drift with the scripted arc."
              ariaLabel="Journey"
            />
            <button
              type="button"
              className={`preset-mut-btn preset-strip-action preset-strip-action-state${
                morphSeconds > 0 ? " preset-strip-action-on preset-mut-btn-armed" : ""
              }`}
              onClick={cycleMorph}
              title={
                morphSeconds === 0
                  ? "Preset crossfade OFF — preset clicks swap instantly. Click to cycle through 10s / 30s / 2min crossfade."
                  : `Preset crossfade ON — clicks crossfade over ${morphLabel} (fade-out, snap, fade-in).`
              }
              aria-label="Preset crossfade"
            >
              <span className="preset-mut-btn-label">↔ XFADE{morphSeconds === 0 ? "" : ` · ${morphLabel}`}</span>
              <span className="preset-mut-btn-icon" aria-hidden="true">↔{morphSeconds === 0 ? "" : morphLabel}</span>
            </button>
          </div>
          </div>
          {/* Row 2 — PERFORMANCE: what note is playing. Piano + octave
              + kbd toggle + Hz readout. On mobile this row is lifted
              to a persistent footer-above-footer via CSS (see
              @media (max-width: 720px) .preset-strip-perform). */}
          <div
            className={
              arriveStep === "tonic" && arriveVisible
                ? "preset-strip-perform arrive-target-active"
                : "preset-strip-perform"
            }
            data-arrive-target={arriveStep === "tonic" && arriveVisible ? "tonic" : undefined}
          >
          {arriveStep === "tonic" && arriveVisible && (
            <ArriveCallout
              step="tonic"
              title="Try a new TONIC"
              body="Tap a key to retune the drone"
            />
          )}
          {/* Inline piano keyboard — sits left of the tonic readout so
              the user can retune without scrolling. Relocated from the
              scene-actions area per the layout pass (P2.3). Hidden on
              mobile where space is tight; the two native-select
              dropdowns below take its place there. */}
          <div className={`tonic-keys tonic-keys-inline preset-strip-keys${kbdPlayMode ? " tonic-keys-play" : ""}`}>
            {PITCH_CLASSES.map((pc, i) => {
              const isSharp = pc.includes("#");
              // PLAY mode: each chromatic position i is a degree above
              // the tonic (0=P1 … 11=M7). A click toggles {degree i,
              // octave: register}; the note holds until clicked again.
              // "Here" = held at the current register (click releases
              // it); "elsewhere" = held in another octave (click adds a
              // second one). TONIC mode: a key sets the root.
              const degreeLabel = DEGREE_LABELS[i] ?? "";
              // PLAY mode: a degree holds at most one octave. The key is
              // bright when held AT the current register, faint when held
              // in another octave — either way a click releases it
              // (removal is register-agnostic). A dark key adds the note
              // at the current register. TONIC mode: a key sets the root.
              const heldNote = kbdPlayMode ? playedNotes.find((n) => n.degree === i) : undefined;
              const heldHere = !!heldNote && heldNote.octave === playOctave;
              const heldElsewhere = !!heldNote && !heldHere;
              const heldOctaveTag = heldNote && heldNote.octave !== 0
                ? ` (8va ${heldNote.octave > 0 ? "+" : ""}${heldNote.octave})` : "";
              const isActive = kbdPlayMode ? heldHere : state.root === pc;
              return (
                <button
                  key={pc}
                  type="button"
                  className={
                    `tonic-key${isSharp ? " tonic-key-black" : ""}${isActive ? " tonic-key-active" : ""}${heldElsewhere ? " tonic-key-played-elsewhere" : ""}`
                  }
                  onClick={() => (kbdPlayMode ? togglePlayedNote(i) : setRootFromUser(pc))}
                  title={kbdPlayMode
                    ? (heldNote
                        ? `${degreeLabel}${heldOctaveTag} — click to release`
                        : `${degreeLabel} above the tonic — click to hold`)
                    : pc}
                  aria-label={kbdPlayMode ? `Play ${degreeLabel} above the tonic` : pc}
                  aria-pressed={kbdPlayMode ? !!heldNote : undefined}
                >
                  {kbdPlayMode
                    ? (heldNote ? degreeLabel : "")
                    : (isActive ? pc.replace("#", "♯") : "")}
                </button>
              );
            })}
          </div>
          {/* Mobile tonic picker — custom-styled DropdownSelect (not
              the native OS select) listing all 72 options (12 pitch
              classes × 6 octaves) grouped by octave. Each option
              labelled "A2 · 110.0 Hz" so the closed button displays
              what's playing. Only shown on narrow viewports (CSS
              toggles visibility at ≤ 720 px); the inline keyboard
              above remains the default on desktop. */}
          <div className="preset-strip-tonic-picker">
            <DropdownSelect
              value={`${state.root}|${state.octave}`}
              groups={[1, 2, 3, 4, 5, 6].map((oct) => ({
                label: `OCTAVE ${oct}`,
                items: PITCH_CLASSES.map((pc) => {
                  const idx = PITCH_CLASSES.indexOf(pc);
                  const semi = idx - 9 + (oct - 4) * 12;
                  const hz = 440 * Math.pow(2, semi / 12);
                  return {
                    value: `${pc}|${oct}`,
                    label: `${pc.replace("#", "♯")}${oct} · ${hz.toFixed(1)} Hz`,
                  };
                }),
              }))}
              onChange={(v) => {
                const [pc, oct] = v.split("|");
                setRootFromUser(pc as PitchClass);
                setOctave(parseInt(oct, 10));
              }}
              className="preset-strip-tonic-btn"
              ariaLabel="Tonic and octave"
              title="Pick the tonic and octave"
            />
          </div>
          <div className="weather-octave preset-strip-octave">
            <button
              type="button"
              className="header-octave-btn"
              onClick={() => setOctave(Math.max(1, state.octave - 1))}
              disabled={state.octave <= 1}
              aria-label="Octave down"
            >
              −
            </button>
            <span className="header-octave-value">{state.octave}</span>
            <button
              type="button"
              className="header-octave-btn"
              onClick={() => setOctave(Math.min(6, state.octave + 1))}
              disabled={state.octave >= 6}
              aria-label="Octave up"
            >
              +
            </button>
            <button
              type="button"
              className={kbdActive ? "header-kbd-btn header-kbd-btn-active" : "header-kbd-btn"}
              onClick={onToggleKbd}
              title={kbdActive
                ? (kbdPlayMode
                    ? "QWERTY keyboard active (PLAY) — A…K stack sustained notes above the tonic, snapped to the active tuning · Z/X = octave register for the next note (doesn't move the drone)"
                    : "QWERTY keyboard active (TONIC) — A=C W=C# S=D E=D# D=E F=F T=F# G=G Y=G# H=A U=A# J=B · Z/X = octave down/up")
                : "Enable QWERTY keyboard"}
            >
              ⌨
            </button>
            {kbdActive && onToggleKbdPlay && (
              <button
                type="button"
                className={kbdPlayMode ? "header-kbd-btn header-kbd-btn-active" : "header-kbd-btn"}
                onClick={onToggleKbdPlay}
                title={kbdPlayMode
                  ? "PLAY mode — keys stack sustained notes above the tonic. Click for TONIC mode (keys move the root)."
                  : "TONIC mode — keys move the root. Click for PLAY mode (keys stack notes above the tonic)."}
                aria-pressed={kbdPlayMode}
              >
                {kbdPlayMode ? "PLAY" : "TONIC"}
              </button>
            )}
            {kbdActive && kbdPlayMode && (
              <button
                type="button"
                className="header-kbd-register"
                onClick={resetPlayOctave}
                title="Octave register for the next played note (Z/X to shift). Click to reset to the tonic octave."
                aria-label={`Play octave register ${playOctave >= 0 ? "+" : ""}${playOctave}`}
              >
                {`8VA ${playOctave > 0 ? "+" : ""}${playOctave}`}
              </button>
            )}
          </div>
          <span className="preset-strip-tonic">
            {modeIsMicro && (() => {
              const tuning = TUNINGS.find((t) => t.id === state.tuningId);
              const relation = RELATIONS.find((r) => r.id === state.relationId);
              if (!tuning || !relation) return null;
              const tuningShort: Record<string, string> = {
                equal: "12-TET",
                just5: "Just 5",
                meantone: "Meantone",
                harmonics: "Harmonics",
                "maqam-rast": "Rast",
                slendro: "Slendro",
                "custom:young-wtp": "Young WTP",
                "custom:just7": "Just 7",
                "custom:partch-11": "Partch 11",
                "custom:15-tet": "15-TET",
                "custom:pythagorean": "Pythagorean",
                "custom:kirnberger-iii": "Kirnberger",
                "custom:werckmeister-iii": "Werckmeister",
                "custom:17-tet": "17-TET",
                "custom:19-tet": "19-TET",
                "custom:22-edo": "22-EDO",
                "custom:31-tet": "31-TET",
                "custom:yaman": "Yaman",
                "custom:pelog": "Pelog",
                "custom:bayati": "Bayati",
                "custom:otonal-16-32": "Otonal",
                "custom:spectral-primes": "Spectral",
                "custom:skewed-pythagorean": "Skewed",
                "custom:cluster-sruti": "Cluster",
                "custom:hollow-fifth": "Hollow",
                "custom:mdrone-signature": "Just×31-TET",
              };
              const relationShort: Record<string, string> = {
                unison: "Unison",
                "tonic-fifth": "5th",
                "tonic-fourth": "4th",
                "minor-triad": "Min triad",
                "drone-triad": "Triad",
                "harmonic-stack": "Stack",
              };
              const fallback = (s: string) => s.replace(/\s*\([^)]*\)\s*/g, "").trim();
              const tLabel = tuningShort[tuning.id] ?? fallback(tuning.label);
              const rLabel = relationShort[relation.id] ?? fallback(relation.label);
              return (
                <>
                  <span className="preset-strip-tune">{tLabel} · {rLabel}</span>
                  {" · "}
                </>
              );
            })()}
            {state.root}{state.octave} · {(() => {
              const idx = PITCH_CLASSES.indexOf(state.root);
              const semi = idx - 9 + (state.octave - 4) * 12;
              return (440 * Math.pow(2, semi / 12)).toFixed(1);
            })()} Hz
          </span>
          </div>
          {/* Expand chevron in a trailing slot inside the identity
              row — stays aligned right via the grid-area layout.
              Preset crossfade (↔) moved to the scene-actions row
              next to MUTATE, where the other preset-transition
              controls live. */}
          <div className="preset-strip-scene-actions">
          <button
            type="button"
            className="preset-strip-chevron"
            onClick={() => toggle("presets" as Section)}
            aria-label={disclosed.presets ? "Collapse preset list" : "Expand preset list"}
          >
            {disclosed.presets ? "▾" : "▸"}
          </button>
          </div>
        </div>
        {disclosed.presets && (
        <>
        <div className="preset-tabs" role="tablist">
          {PRESET_GROUPS.map((g) => (
            <button
              key={g}
              role="tab"
              aria-selected={presetTab === g}
              className={presetTab === g ? "preset-tab preset-tab-active" : "preset-tab"}
              onClick={() => setTabOverride({ group: g, presetId: state.activePresetId })}
            >
              {SHORT_GROUP_LABELS[g] ?? g}
            </button>
          ))}
        </div>
        <div className="preset-grid">
          {visiblePresets.map((p) => {
            const isArrival = (ARRIVAL_PRESET_IDS as readonly string[]).includes(p.id);
            return (
            <button
              key={p.id}
              onClick={() => onPresetClick(p.id, p.group)}
              className={state.activePresetId === p.id ? "preset-btn preset-btn-active" : "preset-btn"}
              title={`${p.name} — ${p.attribution}${isArrival ? "\n\n✦ Curated arrival preset" : ""}${p.testedAt ? `\n\n✓ Tested ${p.testedAt}${p.testedHardware ? ` — ${p.testedHardware}` : ""}` : ""}\n\n${p.hint}`}
            >
              <span
                className="preset-btn-icon"
                style={{ ["--icon" as string]: `url(/preset-icons/${p.id}.svg)` } as React.CSSProperties}
                aria-hidden="true"
              />
              <span className="preset-btn-meta">
                <span className="preset-btn-name">
                  {isArrival && <span className="preset-btn-arrival" aria-hidden="true">✦ </span>}
                  {p.name}
                  {p.testedAt && <span className="preset-btn-tested" aria-label="tested preset"> ✓</span>}
                </span>
                <span className="preset-btn-attr">{p.attribution}</span>
              </span>
            </button>
            );
          })}
        </div>
        </>
        )}

        {/* ARRIVE choreography is now inline-targeted — each step
            renders an <ArriveCallout> directly inside the surface
            it teaches (SHAPE panel, WEATHER pad, TONIC keys), and
            that surface gets an `.arrive-target-active` glow class.
            See renders below. */}
        {/* Inline MEDITATE preview — small live tile sitting above the
            WEATHER pad. Runs the currently-selected MEDITATE visualizer
            at 15 fps so DRONE has a quiet instrument-display reading of
            what MEDITATE will expand into. Selector inline; tap canvas
            to expand to MEDITATE. */}
        {visualPreviewOn && meditateVisualizer && onOpenMeditate && (
          <Suspense fallback={null}>
            <VisualizerPreview
              engine={engine}
              visualizer={meditateVisualizer}
              onChangeVisualizer={onChangeMeditateVisualizer}
              onOpen={onOpenMeditate}
              paused={meditatePreviewPaused}
            />
          </Suspense>
        )}
        <button
          className="disclosure-toggle disclosure-toggle-wide"
          onClick={() => toggle("perform")}
          aria-expanded={disclosed.perform}
        >
          <span className="disclosure-arrow">{disclosed.perform ? "▾" : "▸"}</span>
          PERFORM
        </button>
        {disclosed.perform && (
        <div className="weather-macro-row">
          {/* Column 1 — WEATHER pad with TIME stacked directly below.
              Wrapped together so the parent .weather-macro-row grid
              keeps its 2-col split intact (column 2 is SHAPE). TIME
              lives here because it scales the WEATHER Y-axis motion
              rate; cause and effect sit next to each other. */}
          <div className="weather-column">
            <WeatherPad
              climateX={state.climateX}
              climateY={state.climateY}
              onChange={setClimate}
              intro={weatherIntro}
              onDismissIntro={dismissWeatherIntro}
              analyser={engine?.getAnalyser() ?? null}
              visual={weatherVisual ?? "flow"}
              arriveActive={arriveStep === "weather" && arriveVisible}
              arriveCallout={
                arriveStep === "weather" && arriveVisible ? (
                  <ArriveCallout
                    step="weather"
                    title="Move the room"
                    body="Drag WEATHER"
                  />
                ) : null
              }
            />
            <div className="weather-time-row">
              <Macro
                label="TIME"
                value={state.time}
                onChange={setTime}
                icon={<IconTime />}
                title="Time — the rate of weather movement (LFO sweeping the filter). 0 = glacial, 1 = restless"
                hint="rate of weather motion"
                midiId="time"
              />
            </div>
          </div>

          {/* Mobile tonic + octave — lives between the XY pad and the
              SHAPE column on narrow viewports, so the performance
              control sits next to the element it performs against
              rather than pinned to the bottom of the viewport.
              CSS-hidden on desktop; the perform strip inside the
              preset panel remains authoritative there. */}
          <div className="mobile-perform-row">
            <div className="preset-strip-tonic-picker mobile-perform-tonic">
              <DropdownSelect
                value={`${state.root}|${state.octave}`}
                groups={[1, 2, 3, 4, 5, 6].map((oct) => ({
                  label: `OCTAVE ${oct}`,
                  items: PITCH_CLASSES.map((pc) => {
                    const idx = PITCH_CLASSES.indexOf(pc);
                    const semi = idx - 9 + (oct - 4) * 12;
                    const hz = 440 * Math.pow(2, semi / 12);
                    return {
                      value: `${pc}|${oct}`,
                      label: `${pc.replace("#", "♯")}${oct} · ${hz.toFixed(1)} Hz`,
                    };
                  }),
                }))}
                onChange={(v) => {
                  const [pc, oct] = v.split("|");
                  setRootFromUser(pc as PitchClass);
                  setOctave(parseInt(oct, 10));
                }}
                className="preset-strip-tonic-btn"
                ariaLabel="Tonic and octave"
                title="Pick the tonic and octave"
              />
            </div>
            <div className="weather-octave mobile-perform-octave">
              <button
                type="button"
                className="header-octave-btn"
                onClick={() => setOctave(Math.max(1, state.octave - 1))}
                disabled={state.octave <= 1}
                aria-label="Octave down"
              >
                −
              </button>
              <span className="header-octave-value">{state.octave}</span>
              <button
                type="button"
                className="header-octave-btn"
                onClick={() => setOctave(Math.min(6, state.octave + 1))}
                disabled={state.octave >= 6}
                aria-label="Octave up"
              >
                +
              </button>
            </div>
          </div>

          <div
            data-tutor="shape"
            data-arrive-target={arriveStep === "shape" && arriveVisible ? "shape" : undefined}
            className={[
              "weather-controls",
              shapeHintsOn ? "shape-hints-on" : "",
              shapeCollapsed ? "shape-collapsed" : "",
              arriveStep === "shape" && arriveVisible ? "arrive-target-active" : "",
            ].filter(Boolean).join(" ")}
            onPointerDownCapture={() => {
              // First-touch advances ARRIVE if it's still on this step.
              // The dedicated SHAPE tutorial flow was removed — the
              // inline ARRIVE callout teaches the panel sufficiently.
              advanceArrive("shape");
            }}
            onInputCapture={() => {
              // Catches keyboard ArrowUp/Down on any macro range
              // input (or programmatic input events). Range inputs
              // fire `input` on every value change, so this advances
              // ARRIVE for keyboard-only users too. Bubbles up from
              // inputs since `input` is a bubbling event.
              advanceArrive("shape");
            }}
          >
            <div className="shape-header">
              <button
                type="button"
                className="shape-collapse-toggle"
                onClick={toggleShapeCollapsed}
                title={shapeCollapsed ? "Expand SHAPE" : "Collapse SHAPE"}
                aria-label={shapeCollapsed ? "Expand SHAPE panel" : "Collapse SHAPE panel"}
                aria-expanded={!shapeCollapsed}
              >
                {shapeCollapsed ? "▸" : "▾"}
              </button>
              <span className="shape-title">SHAPE</span>
              <span className="shape-hint">the evolution engine · the body it shapes</span>
              <button
                type="button"
                className={shapeHintsOn ? "shape-hints-toggle shape-hints-toggle-on" : "shape-hints-toggle"}
                onClick={toggleShapeHints}
                title={shapeHintsOn ? "Hide macro descriptions" : "Show a one-line description under each macro"}
                aria-label="Toggle macro hints"
                aria-pressed={shapeHintsOn}
              >
                ?
              </button>
            </div>
            {arriveStep === "shape" && arriveVisible && (
              <ArriveCallout
                step="shape"
                title="Shape the drone"
                body="Move AIR, BLOOM, or SUB"
              />
            )}
            {/* TONE — what the instrument *sounds like*. Static
                timbre + spatial macros. SUB adds weight, AIR sends
                into the reverb bus, TILT is a single-knob brightness
                shelf pair (master-bus, ±6 dB), WIDTH is the M/S
                stereo image (also master-bus). */}
            <div className="shape-tier-label">TONE</div>
            <div className="macro-primary-col">
              <Macro
                label="SUB"
                value={state.sub}
                onChange={setSub}
                icon={<IconSub />}
                title="Sub — adds a triangle voice one octave below the root. Weight without brightness"
                hint="sub-octave triangle layer"
                midiId="sub"
              />
              <Macro
                label="AIR"
                value={state.air}
                onChange={setAir}
                icon={<IconAir />}
                title="Air — wet send into the atmosphere chain (reverb + space)"
                hint="reverb / space send"
                midiId="air"
              />
              <Macro
                label="TILT"
                value={tiltUi}
                onChange={(v) => { setTiltUi(v); engine?.setTilt((v - 0.5) * 2); }}
                icon={<IconRate />}
                title="Tilt — single-knob brightness on the master bus. 0 = dark, 0.5 = flat, 1 = bright. ±6 dB low/high shelves."
                hint="brightness tilt"
                midiId="tilt"
              />
              <Macro
                label="WIDTH"
                value={widthUi}
                onChange={(v) => { setWidthUi(v); engine?.setWidth(0.4 + v * 1.2); }}
                icon={<IconDepth />}
                title="Width — stereo image. 0 = mono, 0.5 = unchanged, 1 = wide M/S spread."
                hint="stereo width"
                midiId="width"
              />
            </div>

            {/* LIFE — autonomous, ongoing motion the drone makes on
                its own. DETUNE = per-partial pitch wander (micro);
                EVOLVE = preset-level autonomous drift (macro). TIME
                lives under the WEATHER pad now, since it controls
                the rate of weather motion specifically. */}
            <div className="shape-tier-label">LIFE</div>
            <div className="macro-primary-col">
              <Macro
                label="DETUNE"
                value={state.drift}
                onChange={setDrift}
                icon={<IconDrift />}
                title="Detune — how much the partials wander in pitch. 0 = crystalline, 1 = floating"
                hint="partials wander in pitch"
                midiId="drift"
              />
              <Macro
                label="EVOLVE"
                value={state.evolve}
                onChange={(v) => { setPresetEvolve(v); engine?.setEvolve(v); }}
                icon={<IconDrift />}
                title="EVOLVE (minutes) — how much the drone drifts on its own while a preset is held. 0 = dead-still, 1 = continuous slow change."
                hint="autonomous slow drift"
                caption="ongoing slow drift"
                midiId="evolve"
              />
              <Macro
                label="COUPLE"
                value={state.coupleAmount ?? 0}
                onChange={setCoupleAmount}
                icon={<IconDrift />}
                title="COUPLE — how much the voices feed each other's resonance, like strings sharing a soundboard. 0 = independent, 1 = sympathetic bloom."
                hint="voices excite each other"
                caption="voices feed each other"
                midiId="couple"
              />
            </div>

            {/* TRANSITION — input-triggered envelopes. ATTACK shapes
                the silence→drone HOLD attack; CROSSFADE shapes the
                preset/scale rebuild fade; GLIDE shapes the per-note
                retune. ATTACK and CROSSFADE are now decoupled —
                CROSSFADE alone determines the rebuild fade time. */}
            <div className="shape-tier-label">TRANSITION</div>
            <div className="shape-morph-row">
              <Macro
                label="ATTACK"
                value={state.bloom}
                onChange={setBloom}
                icon={<IconBloom />}
                displayValue={`${(0.3 + state.bloom * 9.7).toFixed(1)}s`}
                title="Attack — voice attack on the next HOLD. 0.3 s = immediate, 10 s = slow rise from silence"
                hint="voice attack on next HOLD"
                midiId="bloom"
              />
              <Macro
                label="CROSSFADE"
                value={state.presetMorph}
                onChange={(v) => { setPresetMorph(v); engine?.setPresetMorph(v); }}
                icon={<IconBloom />}
                title="Crossfade — preset / scale rebuild fade time. 0 = quick (~0.3 s), 1 = slow (~1.8 s)."
                hint="preset-change fade"
                midiId="morph"
              />
              <Macro
                label="GLIDE"
                value={state.glide}
                onChange={setGlide}
                icon={<IconGlide />}
                displayValue={`${(0.05 * Math.pow(160, state.glide)).toFixed(2)}s`}
                title="Glide — how slowly the drone retunes when you pick a new tonic. 50 ms = snap, 8 s = slowly flowing between notes"
                hint="retune time between notes"
                midiId="glide"
              />
            </div>

            {/* Tanpura string tuning — shown only when the tanpura
                voice is active. Classic preserves the legacy micro-
                detune unison; Sa Pa / Sa Ma / Sa Ni swap one string
                out for the classical raga tuning. Changing rebuilds
                voices (VoiceEngine.setTanpuraTuning). */}
            {state.voiceLayers.tanpura && (
              <div className="shape-tanpura-row">
                <span className="shape-tanpura-label">TANPURA</span>
                <DropdownSelect
                  value={tanpuraTuning}
                  options={TANPURA_TUNING_IDS.map((id) => ({
                    value: id,
                    label: TANPURA_TUNING_LABELS[id],
                  }))}
                  onChange={(v) => handleTanpuraTuning(v as TanpuraTuningId)}
                  className="shape-tanpura-select"
                  title="Tanpura string tuning — classical Sa Pa / Sa Ma / Sa Ni or unison"
                  ariaLabel="Tanpura tuning"
                />
              </div>
            )}

            {/* HISTORY — undo/redo + two A/B slots. Surface kept tiny
                so it doesn't compete with the primary motion controls.
                Keyboard: Cmd/Ctrl+Z undoes, Cmd/Ctrl+Shift+Z redoes.
                Slot buttons short-click = save, alt-click = recall;
                but UI also exposes explicit recall buttons for clarity. */}
            <div className="scene-actions-row scene-history-row">
              <button
                type="button"
                className="history-btn"
                onClick={undo}
                disabled={!historyUi.canUndo}
                title="Undo last change (Cmd/Ctrl+Z)"
                aria-label="Undo"
              >
                ↺
              </button>
              <button
                type="button"
                className="history-btn"
                onClick={redo}
                disabled={!historyUi.canRedo}
                title="Redo (Cmd/Ctrl+Shift+Z)"
                aria-label="Redo"
              >
                ↻
              </button>
              <span className="history-divider" aria-hidden="true" />
              <button
                type="button"
                className={historyUi.hasSlotA ? "history-btn history-btn-armed" : "history-btn"}
                title={
                  historyUi.hasSlotA
                    ? "Slot A: tap to recall · hold to overwrite with current scene"
                    : "Slot A empty: tap or hold to save current scene"
                }
                onPointerDown={() => startSlotHold(saveSlotA)}
                onPointerUp={cancelSlotHold}
                onPointerLeave={cancelSlotHold}
                onPointerCancel={cancelSlotHold}
                onClick={clickSlotA}
              >
                A
              </button>
              <button
                type="button"
                className={historyUi.hasSlotB ? "history-btn history-btn-armed" : "history-btn"}
                title={
                  historyUi.hasSlotB
                    ? "Slot B: tap to recall · hold to overwrite with current scene"
                    : "Slot B empty: tap or hold to save current scene"
                }
                onPointerDown={() => startSlotHold(saveSlotB)}
                onPointerUp={cancelSlotHold}
                onPointerLeave={cancelSlotHold}
                onPointerCancel={cancelSlotHold}
                onClick={clickSlotB}
              >
                B
              </button>
            </div>

            <div className="scene-actions-row">
              {/* PARTNER, JOURNEY, PRESET XFADE, GOOD DRONE, MUTATE
                  all moved to the always-visible preset-strip-identity
                  row. MUTATE intensity slider lives in Settings →
                  GENERAL. Capture controls (REC / LOOP / TIMED REC)
                  live in the header ⤓ EXPORT AUDIO dropdown. Only
                  REC MOTION remains inline. */}
              {motionRecEnabled && (
                <button
                  type="button"
                  className={isRecordingMotion ? "preset-mut-btn preset-mut-btn-rec" : "preset-mut-btn"}
                  onClick={() => onToggleMotionRecord?.()}
                  title={isRecordingMotion
                    ? "Stop REC MOTION — captured gestures travel with the next share URL and replay on load"
                    : "REC MOTION (60 s / 200 events) — capture your live slider moves into the next share URL so listeners hear your performance, not just the final state"}
                >
                  {isRecordingMotion ? "● MOTION" : "MOTION"}
                </button>
              )}
              {/* Master-output WAV / loop bounce / timed REC moved to
                  the ⤓ EXPORT AUDIO dropdown in the header. The
                  perform row keeps only the gesture controls
                  (MOTION). */}
            </div>

            {/* Piano keyboard + octave — moved into the preset-strip
                at the top of this view per layout pass (P2.3). */}
          </div>
        </div>
        )}

        {/* ── EDIT — collapsible drawer for mix-grade controls:
            INSTRUMENTS voice toggles · per-voice level sliders · FX BAR.
            Default closed so the first screen reads as an instrument,
            not a console. Performance surface above stays focused on
            HOLD / tonic / preset / macros / WeatherPad. */}
        <button
          data-tutor="edit-toggle"
          className="disclosure-toggle disclosure-toggle-wide"
          onClick={() => toggle("edit")}
          aria-expanded={disclosed.edit}
        >
          <span className="disclosure-arrow">{disclosed.edit ? "▾" : "▸"}</span>
          EDIT
        </button>
        {disclosed.edit && (
          <div className="timbre-fx-row">
            <div className="timbre-col">
              <div className="panel-label">INSTRUMENTS · click = toggle · hover = mute / solo</div>
              {/* Active-voices summary line — visually parallels the
                  EFFECTS chain-flow preview so both columns carry an
                  equivalent header and their first tile rows align. */}
              {(() => {
                const activeVoices = VOICES.filter((v) => state.voiceLayers[v.id]);
                if (activeVoices.length === 0) {
                  return (
                    <div className="panel-hint">
                      No instruments active — tap a tile to bring one in
                    </div>
                  );
                }
                return (
                  <div className="timbre-active-flow" title="Voices the scene intends — dimmed = capped by your device">
                    {activeVoices.map((v, i) => {
                      const capped = suppressedVoices.has(v.id);
                      return (
                        <span
                          key={v.id}
                          className={capped ? "timbre-active-step timbre-active-capped" : "timbre-active-step"}
                          title={capped ? "Capped by your device — your setting is preserved." : undefined}
                        >
                          {i > 0 && <span className="timbre-active-sep">+</span>}
                          {v.label}
                        </span>
                      );
                    })}
                  </div>
                );
              })()}
              {/* Each block is one tile-row of 4 voices, optionally
                  followed by a level row and a "secondary params" row.
                  Both subordinate rows live in the same 4-column grid
                  as the tiles, so each slider sits directly under its
                  tile. Empty cells preserve column alignment. The
                  secondary row is the generic home for voice-specific
                  extras (today only NOISE COLOR uses it). */}
              <div className="timbre-stack">
                {/* eslint-disable-next-line react-hooks/refs --
                    the timbre tile halo reads stashedLevelsRef /
                    soloStashRef during render; both refs are written
                    in lockstep with state.voiceLevels via setState in
                    the mute / solo handlers, so each render that reads
                    them was triggered by the matching state write. */}
                {([[0, 4], [4, 8]] as const).map(([from, to]) => {
                  const block = VOICES.slice(from, to);
                  const anyActive = block.some((v) => state.voiceLayers[v.id]);
                  const anySecondary = block.some(
                    (v) => state.voiceLayers[v.id] && v.id === "noise",
                  );
                  return (
                    <Fragment key={`block-${from}`}>
                      <div className="timbre-row timbre-row-tiles">
                        {block.map((v) => {
                          const active = state.voiceLayers[v.id];
                          const muted = mutedVoices.has(v.id);
                          const soloed = soloVoice === v.id;
                          const soloedOut = soloVoice !== null && soloVoice !== v.id && active;
                          // Intended by the scene but silenced by the device
                          // voice-cap (adaptive load and/or LIVE SAFE).
                          const capped = active && suppressedVoices.has(v.id);
                          const level = active ? Math.round(state.voiceLevels[v.id] * 100) : 0;
                          // Halo reflects the user's *intended* level, not the
                          // engine value — when muted or soloed-out, the bus is
                          // at 0 but the relevant stash holds the true value
                          // so the gauge doesn't deceptively collapse.
                          // Refs hold the "user-intent" stashed levels for muted /
                          // solo-out voices so the halo doesn't deceptively collapse.
                          // The ref is always written alongside state.voiceLevels via
                          // setState in the mute/solo handlers, so the render that
                          // reads it is the one triggered by the same write — safe.
                          const mutedStash = stashedLevelsRef.current[v.id];
                          const soloStash = soloStashRef.current[v.id];
                          const haloLevel = !active
                            ? 0
                            : muted
                              ? mutedStash ?? state.voiceLevels[v.id]
                              : soloedOut
                                ? soloStash ?? state.voiceLevels[v.id]
                                : state.voiceLevels[v.id];
                          return (
                            <button
                              key={v.id}
                              onClick={() => toggleVoiceLayer(v.id)}
                              className={
                                "timbre-btn" +
                                (active ? " timbre-btn-active" : "") +
                                (muted ? " timbre-btn-muted" : "") +
                                (soloed ? " timbre-btn-soloed" : "") +
                                (soloedOut ? " timbre-btn-soloed-out" : "") +
                                (capped ? " timbre-btn-capped" : "")
                              }
                              title={capped ? `${v.label} — intended, but capped by your device. Your setting is preserved.` : v.hint}
                            >
                              <span className="timbre-btn-icon-wrap">
                                {active && <LevelHalo level={haloLevel} />}
                                <span className="timbre-btn-icon">{v.icon}</span>
                              </span>
                              <span className="timbre-btn-label">{v.label}</span>
                              {active && <span className="timbre-btn-level">{level}</span>}
                              <VoiceMeter engine={engine} voiceId={v.id} active={active} />
                              {active && (
                                <span className="timbre-btn-chips">
                                  <span
                                    className={
                                      "timbre-btn-chip timbre-btn-mute" +
                                      (muted ? " timbre-btn-chip-on" : "")
                                    }
                                    role="button"
                                    tabIndex={0}
                                    aria-label={muted ? `Unmute ${v.label}` : `Mute ${v.label}`}
                                    aria-pressed={muted}
                                    title={muted ? "Unmute" : "Mute"}
                                    onPointerDown={(e) => e.stopPropagation()}
                                    onClick={(e) => { e.stopPropagation(); toggleMute(v.id); }}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter" || e.key === " ") {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        toggleMute(v.id);
                                      }
                                    }}
                                  >
                                    M
                                  </span>
                                  <span
                                    className={
                                      "timbre-btn-chip timbre-btn-solo" +
                                      (soloed ? " timbre-btn-chip-on timbre-btn-solo-on" : "")
                                    }
                                    role="button"
                                    tabIndex={0}
                                    aria-label={soloed ? `Clear solo on ${v.label}` : `Solo ${v.label}`}
                                    aria-pressed={soloed}
                                    title={soloed ? "Unsolo" : "Solo"}
                                    onPointerDown={(e) => e.stopPropagation()}
                                    onClick={(e) => { e.stopPropagation(); toggleSolo(v.id); }}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter" || e.key === " ") {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        toggleSolo(v.id);
                                      }
                                    }}
                                  >
                                    S
                                  </span>
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                      {anyActive && (
                        <div className="timbre-row timbre-row-levels">
                          {block.map((v) =>
                            state.voiceLayers[v.id] ? (
                              <div
                                key={`l-${v.id}`}
                                className="timbre-level-cell"
                                data-midi-id={v.id !== "noise" ? `voice.${v.id}` : undefined}
                              >
                                <input
                                  type="range" min={0} max={1} step={0.01}
                                  value={state.voiceLevels[v.id]}
                                  onChange={(e) => setVoiceLevel(v.id, parseFloat(e.target.value))}
                                  className="timbre-level-slider"
                                  title={`${v.label} mix level`}
                                  aria-label={`${v.label} mix level`}
                                />
                                <span className="timbre-level-cell-value">
                                  {Math.round(state.voiceLevels[v.id] * 100)}
                                </span>
                              </div>
                            ) : (
                              <div key={`l-${v.id}`} className="timbre-level-cell-empty" aria-hidden="true" />
                            ),
                          )}
                        </div>
                      )}
                      {anySecondary && (
                        <div className="timbre-row timbre-row-secondary">
                          {block.map((v) =>
                            state.voiceLayers[v.id] && v.id === "noise" ? (
                              <div key={`s-${v.id}`} className="timbre-level-cell timbre-level-cell-secondary">
                                <span className="timbre-level-cell-sublabel">COLOR</span>
                                <input
                                  type="range" min={0} max={1} step={0.01}
                                  value={state.noiseColor}
                                  onChange={(e) => setNoiseColor(parseFloat(e.target.value))}
                                  className="timbre-level-slider"
                                  title="NOISE COLOR — 0 white, 0.3 pink, 0.6 brown, 1 sub-rumble"
                                  aria-label="NOISE color"
                                />
                                <span className="timbre-level-cell-value">
                                  {Math.round(state.noiseColor * 100)}
                                </span>
                              </div>
                            ) : (
                              <div key={`s-${v.id}`} className="timbre-level-cell-empty" aria-hidden="true" />
                            ),
                          )}
                        </div>
                      )}
                    </Fragment>
                  );
                })}
              </div>
            </div>
            <div
              className="fx-col"
              data-tutor="fx-bar"
              onPointerDownCapture={() => {
                // First interaction with the FX strip surfaces the
                // effects tour as a pill. Subsequent clicks no-op via
                // the flow-done flag.
                if (!isFlowDone("effects")) requestOfferFlow("effects");
              }}
            >
              <FxBar
                engine={engine}
                states={displayEffects}
                onToggle={toggleEffect}
                order={effectOrder}
                onReorder={handleEffectReorder}
                suppressed={suppressedFx}
              />
            </div>
          </div>
        )}

        {/* ── ADVANCED — collapsible drawer holding tuning + LFO.
            Matches hardware-synth separation of performance from
            programming: identity + macros + voice toggles stay on
            top; EDIT carries mix; ADVANCED carries deep systems. */}
        <button
          data-tutor="advanced-toggle"
          className="disclosure-toggle disclosure-toggle-wide"
          aria-expanded={disclosed.tuning}
          onClick={() => {
            const willOpen = !disclosed.tuning;
            toggle("tuning");
            // First-time expansion offers the advanced tour as a
            // dismissible pill — never auto-starts the spotlight.
            if (willOpen && !isFlowDone("advanced")) {
              if (advancedOfferTimerRef.current != null) {
                window.clearTimeout(advancedOfferTimerRef.current);
              }
              advancedOfferTimerRef.current = window.setTimeout(() => {
                advancedOfferTimerRef.current = null;
                requestOfferFlow("advanced");
              }, 120);
            }
          }}
        >
          <span className="disclosure-arrow">{disclosed.tuning ? "▾" : "▸"}</span>
          ADVANCED
        </button>
        {disclosed.tuning && (
        <div className="tuning-lfo-row">
          <div className="preset-mode-col">
            <div className="panel-label">MODE</div>
            <div className="mode-tabs" role="tablist" data-tutor="mode-tabs">
              <button
                role="tab"
                aria-selected={!modeIsMicro}
                className={!modeIsMicro ? "mode-tab mode-tab-active" : "mode-tab"}
                onClick={() => {
                  if (!modeIsMicro) return;
                  setTuning(null);
                  setRelation(null);
                  setFineTuneOffsets([]);
                }}
                title="Scale intervals stacked on the root"
              >
                SCALE
              </button>
              <button
                role="tab"
                data-tutor="microtonal-tab"
                aria-selected={modeIsMicro}
                className={modeIsMicro ? "mode-tab mode-tab-active" : "mode-tab"}
                onClick={() => {
                  if (modeIsMicro) return;
                  setTuning(TUNINGS[0].id);
                  setRelation(RELATIONS[1]?.id ?? RELATIONS[0].id);
                }}
                title="Alternative tuning system overriding the scale intervals"
              >
                MICROTONAL
              </button>
            </div>
            {!modeIsMicro && (
              <>
                <div className="panel-hint">Scale intervals stacked on the root</div>
                <div className="scale-grid scale-grid-compact" data-tutor="scale-grid">
                  {SCALES.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => quantizeApply(() => setScale(s.id))}
                      className={s.id === state.scale ? "scale-btn scale-btn-active" : "scale-btn"}
                      title={`Modal set: ${s.label} — biases the harmonic voices that fit the tonic`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </>
            )}
            {modeIsMicro && (
              <>
                <div className="panel-hint">Tuning system + interval relation</div>
                <div className="intonation-row" data-tutor="tuning-picker">
                  <DropdownSelect
                    value={state.tuningId ?? ""}
                    options={TUNINGS.map((t) => ({ value: t.id, label: t.label }))}
                    onChange={(v) => {
                      const next = v === "" ? null : v as typeof state.tuningId;
                      setTuning(next);
                      // Explicit pick: land on the tuning's authored
                      // suggested relation when it has one (curated
                      // entries are designed around a relation; unison
                      // often buries their character). Tunings without
                      // a suggestion keep the current relation, and the
                      // user can still change relation afterwards.
                      // Scene/share/preset loads don't pass through
                      // here, so their own relation is never overridden.
                      const suggested = relationForTuningPick(next, state.relationId ?? null);
                      if (suggested !== (state.relationId ?? null)) setRelation(suggested);
                      trackEvent("tuning/change");
                    }}
                    className="intonation-select"
                    title="Tuning system — pitch degrees in cents above the root"
                  />
                  <button
                    type="button"
                    className="intonation-edit-btn"
                    onClick={() => setScaleEditorOpen(true)}
                    title="Scale editor — author a custom tuning table"
                    aria-label="Open scale editor"
                  >
                    ✎
                  </button>
                  <DropdownSelect
                    value={state.relationId ?? ""}
                    options={RELATIONS.map((r) => ({ value: r.id, label: r.label }))}
                    onChange={(v) => setRelation(v === "" ? null : v as typeof state.relationId)}
                    className="intonation-select"
                    title="Interval relation — which degrees from the tuning to sound"
                  />
                </div>
                {suggestedVoicing && suggestedVoicing.length > 0 && (
                  <button
                    type="button"
                    className="intonation-voicing-btn"
                    onClick={applySuggestedVoicing}
                    title="Set the voice mix this tuning was written for. Does not change the tuning; undoable."
                  >
                    APPLY VOICING · {suggestedVoicingLabel}
                  </button>
                )}
                <PitchWheel
                  intervalsCents={intervalReadoutRows.map((r) => r.final)}
                  labels={intervalReadoutRows.map((r) => r.label)}
                />
                {intervalReadoutRows.length > 0 && (
                  <div className="intonation-readout">
                    <div className="panel-hint">INTERVALS · tap to hear · cents / ratio</div>
                    <div className="intonation-chip-grid">
                      {intervalReadoutRows.map((row) => (
                        <button
                          type="button"
                          key={`${row.label}-${row.index}`}
                          className="intonation-chip intonation-chip-audition"
                          onClick={() => engine?.auditionPitch(row.final)}
                          title={`Tap to hear ${row.label}${row.ratio ? ` · ${row.ratio}` : ""} · ${row.final.toFixed(2)}¢`}
                        >
                          <span className="intonation-chip-label">{row.label}</span>
                          <span className="intonation-chip-value">{row.final.toFixed(2)}c</span>
                          {row.ratio && <span className="intonation-chip-ratio">{row.ratio}</span>}
                          {row.index > 0 && row.offset !== 0 && (
                            <span className="intonation-chip-offset">
                              {row.offset > 0 ? "+" : ""}{row.offset.toFixed(1)}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {fineDetuneRows.length > 0 && (
                  <div className="intonation-offsets">
                    {/* Closed by default — fine detune is an advanced
                     * microtonal control and tends to confuse users who
                     * stumble onto it. Click to reveal. */}
                    <button
                      className="disclosure-toggle"
                      onClick={() => toggle("detune")}
                      title="Fine-detune the resolved interval cents"
                      aria-expanded={disclosed.detune}
                    >
                      <span className="disclosure-arrow">{disclosed.detune ? "▾" : "▸"}</span>
                      DETUNE · active intervals in cents
                    </button>
                    {disclosed.detune && fineDetuneRows.map((row) => (
                      <label key={`${row.label}-${row.index}`} className="intonation-offset-row">
                        <span className="intonation-offset-label">
                          {row.label}
                          <span className="intonation-offset-value">
                            {row.offset >= 0 ? "+" : ""}{row.offset.toFixed(1)}c
                          </span>
                        </span>
                        <input
                          type="range"
                          min={-25}
                          max={25}
                          step={0.5}
                          value={row.offset}
                          onChange={(e) => {
                            const next = [...state.fineTuneOffsets];
                            next[row.index] = parseFloat(e.target.value);
                            setFineTuneOffsets(next);
                          }}
                          className="macro-slider"
                          title={`${row.label} fine detune around ${row.base.toFixed(2)} cents`}
                        />
                      </label>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>

          <div className="lfo-col" data-tutor="lfo">
            <div className="panel-label">LFO · VOLUME SWELL</div>
            <div className="panel-hint">Modulates master gain — the drone breathes in and out</div>
            <div className="lfo-shape-row">
              {(["sine", "triangle", "square", "sawtooth"] as const).map((s) => (
                <button
                  key={s}
                  onClick={() => setLfoShape(s)}
                  className={s === state.lfoShape ? "lfo-shape-btn lfo-shape-btn-active" : "lfo-shape-btn"}
                  title={`LFO wave shape: ${s}`}
                >
                  <IconShape shape={s} />
                </button>
              ))}
            </div>
            <div className="macro-with-chip">
              <Macro
                label="RATE"
                value={(Math.log(state.lfoRate / 0.05) / Math.log(160))}
                onChange={(v) => {
                  if (lfoSyncActive) return; // locked to Link tempo
                  setLfoRate(0.05 * Math.pow(160, v));
                }}
                icon={<IconRate />}
                displayValue={
                  lfoSyncActive
                    ? `${lfoSyncMode} · ${state.lfoRate.toFixed(2)} Hz`
                    : `${state.lfoRate.toFixed(2)} Hz`
                }
                title={
                  lfoSyncActive
                    ? `Locked to ${linkState.connected ? "Ableton Link" : "tempo (Link offline — 120 BPM fallback)"}: ${linkState.tempo.toFixed(1)} BPM × ${lfoSyncMode} note`
                    : "LFO rate — 0.05 Hz (very slow) to 8 Hz (fluttering). Click SYNC to lock to tempo."
                }
                midiId="lfoRate"
              />
              <button
                type="button"
                className={
                  "lfo-sync-chip" +
                  (lfoSyncMode !== "free" ? " lfo-sync-chip-armed" : "") +
                  (lfoSyncActive ? " lfo-sync-chip-locked" : "")
                }
                onClick={cycleLfoSyncMode}
                title={
                  lfoSyncMode === "free"
                    ? "FREE — manual rate. Click to cycle through tempo-synced note values."
                    : linkState.connected
                      ? `Locked to Link tempo (${linkState.tempo.toFixed(1)} BPM). Click to cycle.`
                      : `Locked to ${linkState.tempo.toFixed(1)} BPM (Link offline — fallback tempo). Click to cycle.`
                }
              >
                {lfoSyncMode === "free" ? "FREE" : lfoSyncMode}
              </button>
              <button
                type="button"
                className={
                  "lfo-sync-chip" +
                  (lfoDivision > 0 ? " lfo-sync-chip-armed lfo-sync-chip-locked" : "")
                }
                onClick={cycleLfoDivision}
                title={
                  lfoDivision === 0
                    ? "PITCH-LOCK off. Click to lock LFO rate to rootHz/N — tuning and octave changes retune the LFO proportionally."
                    : `LFO rate locked to rootHz/${lfoDivision}. Click to cycle.`
                }
              >
                {lfoDivision === 0 ? "HZ" : `÷${lfoDivision}`}
              </button>
            </div>
            <Macro
              label="DEPTH"
              value={state.lfoAmount}
              onChange={setLfoAmount}
              icon={<IconDepth />}
              title="LFO depth — how much it modulates the voice gain. 0 = off, 1 = full breathing"
              midiId="lfoAmount"
            />
            <div data-tutor="entrain">
              <EntrainPanel
                entrain={state.entrain}
                onChange={setEntrain}
                breathingHz={state.lfoRate}
              />
            </div>
          </div>
        </div>
        )}
      </div>
    </div>
    {scaleEditorOpen && (
      <Suspense fallback={null}>
        <ScaleEditorModal
          currentTuningId={state.tuningId ?? null}
          onApply={(table) => setTuning(table.id)}
          onClose={() => setScaleEditorOpen(false)}
        />
      </Suspense>
    )}
    </>
  );
});

/** ARRIVE choreography callout — small ember-bordered card rendered
 *  inside the surface a step is teaching. role="status" + aria-live
 *  so screen readers announce the step transition; not a focus trap. */
function ArriveCallout({
  step,
  title,
  body,
}: {
  step: "shape" | "weather" | "tonic";
  title: string;
  body: string;
}) {
  return (
    <div
      className="arrive-callout"
      role="status"
      aria-live="polite"
      data-arrive-step={step}
    >
      <span className="arrive-callout-title">{title}</span>
      <span className="arrive-callout-body">{body}</span>
    </div>
  );
}

/** Horizontal macro slider with icon + label + live value readout. */
function Macro({
  label,
  value,
  onChange,
  icon,
  title,
  displayValue,
  hint,
  caption,
  vertical,
  midiId,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  icon?: React.ReactNode;
  title: string;
  /** Optional pre-formatted value string; falls back to 0..100 %. */
  displayValue?: string;
  /** Short one-liner rendered under the label when the parent
   *  panel has `.shape-hints-on` — teaches what the macro does
   *  without waiting for the tooltip. */
  hint?: string;
  /** Always-visible plain-label-mode caption (the `ctrl-caption`
   *  system, see labelMode.ts) for coined macros like EVOLVE whose
   *  name alone doesn't say what they do. Unlike `hint` it needs no
   *  hover/toggle, so touch users see it too. Horizontal layout only
   *  — the coined macros all render as rows. */
  caption?: string;
  /** Render as a vertical fader column instead of a horizontal row.
   *  Used by SHAPE macros where the "studio console" metaphor
   *  reinforces the two-tier driver/body hierarchy. On narrow
   *  viewports CSS collapses vertical mode back to a row. */
  vertical?: boolean;
  /** MIDI target id for global learn mode. */
  midiId?: string;
}) {
  if (vertical) {
    return (
      <div className="macro-col" title={title} data-midi-id={midiId}>
        <span className="macro-col-label">{label}</span>
        {hint && <span className="macro-col-hint">{hint}</span>}
        <div className="macro-col-fader">
          <input
            type="range"
            min={0}
            max={1}
            step={0.001}
            value={value}
            onChange={(e) => onChange(parseFloat(e.target.value))}
            className="macro-col-slider"
            aria-label={label}
          />
        </div>
        <span className="macro-col-value">
          {displayValue ?? Math.round(value * 100)}
        </span>
      </div>
    );
  }
  return (
    <div className="macro-row-wrap" title={title}>
      <div className="macro-row">
        {icon && <span className="macro-icon">{icon}</span>}
        <span className="macro-label-col">
          <span className="macro-label">{label}</span>
        </span>
        <TouchSlider
          min={0}
          max={1}
          step={0.001}
          value={value}
          onChange={onChange}
          className="macro-slider"
          aria-label={label}
          midiId={midiId}
          style={{ ["--fill" as string]: `${value * 100}%` } as React.CSSProperties}
        />
        <span className="macro-value">
          {displayValue ?? Math.round(value * 100)}
        </span>
      </div>
      {caption && <span className="ctrl-caption ctrl-caption-macro" aria-hidden="true">{caption}</span>}
      {hint && <span className="macro-hint">{hint}</span>}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────
// SVG icons — inline, monochrome, inherit currentColor. Kept tiny so
// the whole icon set weighs nothing and reads as a vocabulary.
// ─────────────────────────────────────────────────────────────────────

const ICON_SIZE = 16;
const iconProps = {
  width: ICON_SIZE,
  height: ICON_SIZE,
  viewBox: "0 0 16 16",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.4,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

/** DRIFT — a gentle wandering curve (sine with phase offset). */
function IconDrift() {
  return (
    <svg {...iconProps}>
      <path d="M1 8 Q 3 3, 5 8 T 9 8 T 13 8 T 15 8" />
      <circle cx="8" cy="8" r="0.8" fill="currentColor" />
    </svg>
  );
}

/** AIR — cloud / wind puff. */
function IconAir() {
  return (
    <svg {...iconProps}>
      <path d="M2 10 Q 2 7, 5 7 Q 5 4, 9 5 Q 13 4, 13 8 Q 15 8, 14 11 L 3 11 Q 1 11, 2 10Z" />
    </svg>
  );
}

/** TIME — slow spiral / circular motion. */
function IconTime() {
  return (
    <svg {...iconProps}>
      <circle cx="8" cy="8" r="6" />
      <path d="M8 4 V 8 L 11 10" />
    </svg>
  );
}

/** RATE — fast oscillation (dense sine). */
function IconRate() {
  return (
    <svg {...iconProps}>
      <path d="M1 8 Q 2 4, 3 8 T 5 8 T 7 8 T 9 8 T 11 8 T 13 8 T 15 8" />
    </svg>
  );
}

/** DEPTH — vertical modulation arrows. */
function IconDepth() {
  return (
    <svg {...iconProps}>
      <path d="M8 2 V 14" />
      <path d="M5 5 L 8 2 L 11 5" />
      <path d="M5 11 L 8 14 L 11 11" />
    </svg>
  );
}

/** SUB — a thick horizontal bar plus downward bracket (low end). */
function IconSub() {
  return (
    <svg {...iconProps}>
      <path d="M2 7 H 14" strokeWidth="2.2" />
      <path d="M3 11 H 13" />
      <path d="M5 13 L 8 15 L 11 13" />
    </svg>
  );
}

/** BLOOM — slow rising curve. */
function IconBloom() {
  return (
    <svg {...iconProps}>
      <path d="M1 14 Q 6 14, 8 9 T 15 2" />
      <circle cx="15" cy="2" r="0.9" fill="currentColor" />
    </svg>
  );
}

/** GLIDE — portamento curve connecting two notes. */
function IconGlide() {
  return (
    <svg {...iconProps}>
      <circle cx="2" cy="13" r="1.2" fill="currentColor" />
      <path d="M2 13 Q 7 13, 9 8 T 14 3" />
      <circle cx="14" cy="3" r="1.2" fill="currentColor" />
    </svg>
  );
}


/** LFO shape icons — one per wave. */
function IconShape({ shape }: { shape: OscillatorType }) {
  switch (shape) {
    case "sine":
      return (
        <svg {...iconProps}>
          <path d="M1 8 Q 3 2, 5 8 T 9 8 T 13 8 T 15 8" />
        </svg>
      );
    case "triangle":
      return (
        <svg {...iconProps}>
          <path d="M1 8 L 4 2 L 8 14 L 12 2 L 15 8" />
        </svg>
      );
    case "square":
      return (
        <svg {...iconProps}>
          <path d="M1 12 L 1 4 L 8 4 L 8 12 L 15 12 L 15 4" />
        </svg>
      );
    case "sawtooth":
      return (
        <svg {...iconProps}>
          <path d="M1 12 L 6 2 L 6 12 L 11 2 L 11 12 L 15 6" />
        </svg>
      );
    default:
      return null;
  }
}

// ─────────────────────────────────────────────────────────────────────
// PitchWheel — circular visualization of the active microtonal set.
// Each resolved interval is drawn as a dot placed around the octave
// at `angle = cents / 1200 * 2π − π/2` so 0¢ (root) sits at 12 o'clock
// and the circle advances clockwise. Twelve faint 100¢ guide ticks
// give a familiar 12-TET reference so the eye can read how far each
// microtonal degree departs from equal temperament.
// ─────────────────────────────────────────────────────────────────────
function PitchWheel({
  intervalsCents,
  labels,
}: {
  intervalsCents: number[];
  labels: string[];
}) {
  const size = 140;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 52;
  const toXY = (cents: number, r: number) => {
    const a = (cents / 1200) * Math.PI * 2 - Math.PI / 2;
    return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r };
  };
  // 100-cent equal-temperament guides
  const guides = Array.from({ length: 12 }, (_, i) => i * 100);
  return (
    <div className="pitch-wheel" aria-hidden>
      <svg
        width="100%"
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        preserveAspectRatio="xMidYMid meet"
      >
        <circle
          cx={cx}
          cy={cy}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeOpacity={0.22}
          strokeWidth={1}
        />
        {guides.map((g) => {
          const p1 = toXY(g, radius - 3);
          const p2 = toXY(g, radius + 3);
          return (
            <line
              key={g}
              x1={p1.x}
              y1={p1.y}
              x2={p2.x}
              y2={p2.y}
              stroke="currentColor"
              strokeOpacity={0.22}
              strokeWidth={1}
            />
          );
        })}
        {intervalsCents.map((c, i) => {
          // Normalize to 0..1200 so octave-shifted intervals still
          // land on the wheel.
          const norm = ((c % 1200) + 1200) % 1200;
          const p = toXY(norm, radius);
          const isRoot = i === 0;
          return (
            <g key={`${labels[i] ?? i}-${i}`}>
              <line
                x1={cx}
                y1={cy}
                x2={p.x}
                y2={p.y}
                stroke="var(--preview)"
                strokeOpacity={isRoot ? 0.55 : 0.35}
                strokeWidth={1}
              />
              <circle
                cx={p.x}
                cy={p.y}
                r={isRoot ? 4.5 : 3.5}
                fill="var(--preview)"
                stroke="var(--preview)"
                strokeWidth={isRoot ? 1.5 : 0}
                fillOpacity={isRoot ? 1 : 0.85}
              >
                <title>{`${labels[i] ?? `INT ${i + 1}`} · ${c.toFixed(2)}¢`}</title>
              </circle>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
