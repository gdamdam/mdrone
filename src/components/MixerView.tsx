/**
 * MixerView — ported from mloop (Option B master chain).
 * Signal flow: HPF → 3-band EQ → glue comp → drive → limiter → VOL
 *
 * Intentionally identical to mloop's mixer so the family reads as one
 * mastering vocabulary across all three apps.
 */

import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { AudioEngine } from "../engine/AudioEngine";

interface MixerViewProps {
  engine: AudioEngine | null;
  /** Controlled master volume — shared with the Header volume modal. */
  volume?: number;
  onVolumeChange?: (v: number) => void;
  /** Controlled headphone-safe state — hoisted to Layout so the
   *  Header VOL button can surface a "HP" badge. Optional for
   *  callers that haven't migrated; falls back to engine state. */
  headphoneSafe?: boolean;
  onHeadphoneSafeChange?: (on: boolean) => void;
}

interface StripProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  onChange: (v: number) => void;
  centre?: number;
  title?: string;
  /** MIDI target id for global learn mode (Ableton-style). */
  midiId?: string;
}

function Strip({ label, value, min, max, step, unit, onChange, centre, title, midiId }: StripProps) {
  const pct = ((value - min) / (max - min)) * 100;
  const centrePct = centre !== undefined ? ((centre - min) / (max - min)) * 100 : null;
  return (
    <div className="mixer-strip" title={title} data-midi-id={midiId}>
      <div className="mixer-strip-label">{label}</div>
      <div className="mixer-strip-slider-wrap">
        {centrePct !== null && (
          <div className="mixer-strip-centre" style={{ "--centre": `${centrePct}%` } as CSSProperties} />
        )}
        <div className="mixer-strip-fill" style={{ "--fill": `${pct}%` } as CSSProperties} />
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(parseFloat(e.target.value))}
          className="mixer-strip-slider"
        />
      </div>
      <div className="mixer-strip-value">
        {value.toFixed(step < 1 ? 1 : 0)}{unit ? ` ${unit}` : ""}
      </div>
    </div>
  );
}

const HPF_STEPS = [10, 20, 30, 40] as const;
const hpfLabel = (hz: number) => (hz <= 10 ? "OFF" : `${hz}`);

export function MixerView({ engine, volume: volumeProp, onVolumeChange, headphoneSafe: headphoneSafeProp, onHeadphoneSafeChange }: MixerViewProps) {
  const [hpfHz, setHpfHz] = useState(() => engine?.getHpfFreq() ?? 10);
  const [low, setLow] = useState(() => engine?.getEqLow().gain.value ?? 0);
  const [mid, setMid] = useState(() => engine?.getEqMid().gain.value ?? 0);
  const [high, setHigh] = useState(() => engine?.getEqHigh().gain.value ?? 0);
  const [glue, setGlue] = useState(() => engine?.getGlueAmount() ?? 0);
  const [drive, setDrive] = useState(() => engine?.getDrive() ?? 1);
  const [limiterOn, setLimiterOn] = useState(() => engine?.isLimiterEnabled() ?? true);
  const [ceiling, setCeiling] = useState(() => engine?.getLimiterCeiling() ?? -1);
  const [volumeInternal, setVolumeInternal] = useState(() => engine?.getOutputTrim().gain.value ?? 1);
  const volume = volumeProp ?? volumeInternal;
  const [headphoneSafeInternal, setHeadphoneSafeInternal] = useState(() => engine?.isHeadphoneSafe() ?? false);
  // When Layout owns this state, headphoneSafeProp is the source of
  // truth and Layout's useEffect handles engine sync. Otherwise fall
  // back to the local mirror + direct engine call so MixerView still
  // works in isolation (storybook, snapshot tests).
  const headphoneSafe = headphoneSafeProp ?? headphoneSafeInternal;
  const setHeadphoneSafe = (on: boolean) => {
    if (onHeadphoneSafeChange) {
      onHeadphoneSafeChange(on);
    } else {
      setHeadphoneSafeInternal(on);
      if (engine) engine.setHeadphoneSafe(on);
    }
  };
  const [width, setWidth] = useState(() => engine?.getWidth() ?? 1);
  const [room, setRoom] = useState(() => engine?.getRoomAmount() ?? 0);
  const [color, setColor] = useState(() => engine?.getColorAmount() ?? 0);
  const [mudTrim, setMudTrim] = useState(() => engine?.isMudTrimEnabled() ?? true);
  // Slow-envelope / fade controller. Duration cycles through
  // drone-friendly values (30 s / 2 min / 5 min / 20 min). The
  // actual fade is a linearRampToValueAtTime on the master output
  // trim so it's sample-accurate without a rAF tick. Not persisted.
  const FADE_DURATIONS = [30, 120, 300, 1200] as const;
  const [fadeDurIdx, setFadeDurIdx] = useState(1);
  const fadeSeconds = FADE_DURATIONS[fadeDurIdx];
  const fadeLabel = (s: number) => (s < 60 ? `${s}s` : `${Math.round(s / 60)}m`);
  // Live readings from the loudness worklet (~30 Hz update).
  const [lufsShort, setLufsShort] = useState<number | null>(null);
  const [peakDb, setPeakDb] = useState<number | null>(null);
  useEffect(() => {
    if (!engine) return;
    const unsub = engine.onLoudnessUpdate(({ lufsShort: l, peakDb: p }) => {
      setLufsShort(l);
      setPeakDb(p);
    });
    return () => { unsub(); };
  }, [engine]);

  // Clip LED — rAF loop against the master analyser
  const clipLedRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef(engine);
  useEffect(() => { engineRef.current = engine; });
  useEffect(() => {
    let raf = 0;
    let holdUntil = 0;
    let lastSample = -Infinity;
    const FRAME_MS = 1000 / 30;
    // Buffer is sized to the analyser's fftSize lazily on first tick.
    // Hard-coding Uint8Array(2048) against an analyser with
    // fftSize=1024 left the unused half of the buffer at byte 0,
    // which is -1.0 in time-domain space — the peak scan read it as
    // full-scale every frame and the LED stayed lit. Float data also
    // avoids the byte-domain ±1 clamp so the peak scan sees true
    // overshoot if it happens.
    let buf: Float32Array<ArrayBuffer> | null = null;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (document.hidden) return;
      if (now - lastSample < FRAME_MS) return;
      lastSample = now;
      const el = clipLedRef.current;
      const eng = engineRef.current;
      if (!el || !eng) return;
      // Pre-limiter tap — reports input overshoot (user is driving
      // too hot), not the post-limiter signal which sits at the
      // ceiling whenever the brickwall is active.
      const analyser = eng.getPreLimiterAnalyser();
      if (!buf || buf.length !== analyser.fftSize) {
        buf = new Float32Array(new ArrayBuffer(analyser.fftSize * 4));
      }
      analyser.getFloatTimeDomainData(buf);
      let peak = 0;
      for (let i = 0; i < buf.length; i++) {
        const v = Math.abs(buf[i]);
        if (v > peak) peak = v;
      }
      // Threshold is > 1.0 (true overshoot beyond 0 dBFS). The
      // analyser now taps the very top of the master bus (masterGain)
      // rather than the pre-limiter node — the drive chain's tanh
      // curve mathematically bounds post-drive peaks to ~1/√drive,
      // which meant any post-drive tap could never register overshoot.
      // masterGain sees the raw voice+FX sum, so peak > 1.0 is the
      // honest "your mix exceeds 0 dBFS going into the master."
      if (peak > 1.0) holdUntil = now + 120;
      el.classList.toggle("clip-on", now < holdUntil);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const cycleHpf = () => {
    const idx = HPF_STEPS.indexOf(hpfHz as typeof HPF_STEPS[number]);
    const next = HPF_STEPS[(idx + 1) % HPF_STEPS.length];
    setHpfHz(next);
    if (engine) engine.setHpfFreq(next);
  };

  /** Reset all mixer levels to their neutral defaults. Headphone-safe
   *  is intentionally excluded — it's a listener-protection toggle,
   *  not a mix level, and users who enable it shouldn't have a
   *  generic "reset" button silently disarm it. */
  const resetMixer = () => {
    setHpfHz(10);         if (engine) engine.setHpfFreq(10);
    setLow(0);            if (engine) engine.getEqLow().gain.value = 0;
    setMid(0);            if (engine) engine.getEqMid().gain.value = 0;
    setHigh(0);           if (engine) engine.getEqHigh().gain.value = 0;
    setGlue(0);           if (engine) engine.setGlueAmount(0);
    setDrive(1);          if (engine) engine.setDrive(1);
    setLimiterOn(true);   if (engine) engine.setLimiterEnabled(true);
    setCeiling(-1);       if (engine) engine.setLimiterCeiling(-1);
    setWidth(1);          if (engine) engine.setWidth(1);
    setRoom(0);           if (engine) engine.setRoomAmount(0);
    setColor(0);          if (engine) engine.setColorAmount(0);
    setMudTrim(true);     if (engine) engine.setMudTrimEnabled(true);
    if (onVolumeChange) onVolumeChange(1);
    else {
      setVolumeInternal(1);
      if (engine) engine.setMasterVolume(1);
    }
  };

  const onLow = (v: number) => { setLow(v); if (engine) engine.getEqLow().gain.value = v; };
  const onMid = (v: number) => { setMid(v); if (engine) engine.getEqMid().gain.value = v; };
  const onHigh = (v: number) => { setHigh(v); if (engine) engine.getEqHigh().gain.value = v; };
  const onGlue = (v: number) => { setGlue(v); if (engine) engine.setGlueAmount(v); };
  const onDrive = (v: number) => { setDrive(v); if (engine) engine.setDrive(v); };
  const toggleLimiter = () => {
    const next = !limiterOn;
    setLimiterOn(next);
    if (engine) engine.setLimiterEnabled(next);
  };
  const onCeiling = (v: number) => { setCeiling(v); if (engine) engine.setLimiterCeiling(v); };
  const onVolume = (v: number) => {
    if (onVolumeChange) {
      onVolumeChange(v);
    } else {
      setVolumeInternal(v);
      if (engine) engine.setMasterVolume(v);
    }
  };
  const onWidth = (v: number) => { setWidth(v); if (engine) engine.setWidth(v); };
  const onRoom = (v: number) => { setRoom(v); if (engine) engine.setRoomAmount(v); };
  const onColor = (v: number) => { setColor(v); if (engine) engine.setColorAmount(v); };
  const toggleMudTrim = () => {
    const next = !mudTrim;
    setMudTrim(next);
    if (engine) engine.setMudTrimEnabled(next);
  };

  const hpfOn = hpfHz > 10;

  return (
    <div className="mixer-layout">
      <div className="mixer-strips">
        {/* HPF toggle column */}
        <div className="mixer-strip" title="Highpass filter — click to cycle OFF / 20 / 30 / 40 Hz" data-midi-id="hpf">
          <div className="mixer-strip-label">HPF</div>
          <button
            onClick={cycleHpf}
            className="mixer-limiter-btn"
            style={{
              background: hpfOn ? "var(--preview)" : "var(--bg)",
              color: hpfOn ? "var(--on-accent)" : "var(--text-dim)",
              borderColor: hpfOn ? "var(--preview)" : "var(--border)",
            }}
          >
            {hpfLabel(hpfHz)}
          </button>
          <div className="mixer-strip-value">{hpfOn ? "Hz" : "—"}</div>
        </div>

        <div className="mixer-divider" />

        <Strip label="LOW" value={low} min={-18} max={18} step={0.5} unit="dB" onChange={onLow} centre={0}
          title="Low shelf — boost or cut below ~250 Hz" midiId="eqLow" />
        <Strip label="MID" value={mid} min={-18} max={18} step={0.5} unit="dB" onChange={onMid} centre={0}
          title="Mid peaking — boost or cut around 1 kHz" midiId="eqMid" />
        <Strip label="HIGH" value={high} min={-18} max={18} step={0.5} unit="dB" onChange={onHigh} centre={0}
          title="High shelf — boost or cut above ~4 kHz" midiId="eqHigh" />

        <div className="mixer-divider" />

        <Strip label="GLUE" value={glue} min={0} max={1} step={0.01} unit="" onChange={onGlue}
          title="Glue compressor — gentle 2:1 bus compression with auto makeup gain" midiId="glue" />
        <Strip label="DRIVE" value={drive} min={1} max={10} step={0.1} unit="×" onChange={onDrive}
          title="Soft-clip drive — tanh waveshaper for warmth and harmonics" midiId="drive" />

        <div className="mixer-divider" />

        {/* Limiter column */}
        <div className="mixer-strip" title="Brick-wall limiter — protects against clipping">
          <div className="mixer-strip-label">LIMITER</div>
          <button
            onClick={toggleLimiter}
            className="mixer-limiter-btn"
            style={{
              background: limiterOn ? "var(--preview)" : "var(--bg)",
              color: limiterOn ? "var(--on-accent)" : "var(--text-dim)",
              borderColor: limiterOn ? "var(--preview)" : "var(--border)",
            }}
          >
            {limiterOn ? "ON" : "OFF"}
          </button>
          <div className="mixer-clip-row">
            <div ref={clipLedRef} className="mixer-clip-led" />
            <span className="mixer-clip-label">CLIP</span>
          </div>
        </div>

        {/* Mud-trim toggle — peaking -1.5 dB at 300 Hz, on by default */}
        <div className="mixer-strip" title="Mud trim — gentle -1.5 dB cut at 300 Hz to clean up stacked drone lower-mid. On by default; toggle off if a preset reads thin.">
          <div className="mixer-strip-label">MUD</div>
          <button
            onClick={toggleMudTrim}
            className="mixer-limiter-btn"
            style={{
              background: mudTrim ? "var(--preview)" : "var(--bg)",
              color: mudTrim ? "var(--on-accent)" : "var(--text-dim)",
              borderColor: mudTrim ? "var(--preview)" : "var(--border)",
            }}
          >
            {mudTrim ? "ON" : "OFF"}
          </button>
          <div className="mixer-strip-value">{mudTrim ? "−3.5" : "—"}</div>
        </div>

        <Strip label="CEIL" value={ceiling} min={-12} max={0} step={0.1} unit="dB" onChange={onCeiling}
          title="Limiter output ceiling — maximum peak level. Headroom-conscious mixers leave 3-6 dB; a stage rig with downstream gain may want more." midiId="ceiling" />

        <div className="mixer-divider" />

        <Strip label="VOL" value={volume} min={0} max={1.5} step={0.01} unit="" onChange={onVolume}
          title="Master output trim — final volume, post-limiter" midiId="volume" />

        <Strip label="WIDTH" value={width} min={0} max={2} step={0.01} unit="" onChange={onWidth} centre={1}
          title="Stereo width — M/S matrix. 1 = identity, 0 = mono, 2 = wide (phase-inverted side)." />

        <Strip label="ROOM" value={room} min={0} max={1} step={0.01} unit="" onChange={onRoom}
          title="Master room — parallel cathedral-IR send. 0 = dry, 1 = max ambience. Adds depth without touching per-preset reverbs." />

        <Strip label="COLOR" value={color} min={0} max={1} step={0.01} unit="" onChange={onColor}
          title="Analog color — parallel saturation + air-band exciter together. 0 = clean, 1 = warm and open. Subtle even at full." />

        <div className="mixer-strip" title="Slow envelope — master-gain fade over minutes. Click IN / OUT to start; tap the duration to cycle 30 s / 2 min / 5 min / 20 min.">
          <div className="mixer-strip-label">FADE</div>
          <div className="mixer-clip-row" style={{ display: "flex", gap: 4 }}>
            <button
              type="button"
              className="mixer-limiter-btn"
              onClick={() => { if (engine) engine.startMasterFade(volume, fadeSeconds); }}
              title={`Fade in to current VOL over ${fadeLabel(fadeSeconds)}`}
            >
              IN
            </button>
            <button
              type="button"
              className="mixer-limiter-btn"
              onClick={() => { if (engine) engine.startMasterFade(0, fadeSeconds); }}
              title={`Fade to silence over ${fadeLabel(fadeSeconds)}`}
            >
              OUT
            </button>
          </div>
          <button
            type="button"
            className="mixer-limiter-btn"
            onClick={() => setFadeDurIdx((i) => (i + 1) % FADE_DURATIONS.length)}
            title="Cycle fade duration"
          >
            {fadeLabel(fadeSeconds)}
          </button>
        </div>

        <div className="mixer-divider" />

        {/* Headphone-safe toggle — caps outputTrim to -6 dBFS so a hot
            preset can't damage ears on cheap IEMs. P3. */}
        <div className="mixer-strip" title="Headphone-safe — clamps output to -6 dBFS regardless of VOL">
          <div className="mixer-strip-label">SAFE</div>
          <button
            type="button"
            onClick={() => setHeadphoneSafe(!headphoneSafe)}
            className="mixer-limiter-btn"
            style={{
              background: headphoneSafe ? "var(--preview)" : "var(--bg)",
              color: headphoneSafe ? "var(--on-accent)" : "var(--text-dim)",
              borderColor: headphoneSafe ? "var(--preview)" : "var(--border)",
            }}
          >
            {headphoneSafe ? "ON" : "OFF"}
          </button>
          <div className="mixer-clip-row">
            <span className="mixer-clip-label">HP</span>
          </div>
        </div>
      </div>

      {/* Loudness read-out — EBU R128 short-term LUFS (3 s sliding
          window) and decaying sample-peak. 30 Hz updates. P3. */}
      <div className="mixer-loudness-row">
        <span className="mixer-loudness-item">
          <span className="mixer-loudness-label">LUFS-S</span>
          <span className="mixer-loudness-value">
            {lufsShort == null ? "—" : lufsShort.toFixed(1)}
          </span>
        </span>
        <span className="mixer-loudness-item">
          <span className="mixer-loudness-label">PEAK</span>
          <span className="mixer-loudness-value">
            {peakDb == null ? "—" : `${peakDb.toFixed(1)} dBFS`}
          </span>
        </span>
      </div>

      <div className="mixer-footer-row">
        <button
          type="button"
          className="mixer-reset-btn"
          onClick={resetMixer}
          title="Reset all mixer levels to defaults (HPF OFF, flat EQ, glue 0, drive 1, limiter on at -1 dBFS, width 1, room 0, color 0, volume unity). Headphone-safe is not touched."
        >
          RESET
        </button>
        <div className="mixer-hint">
          Master bus: HPF → 3-band EQ → glue → drive → (color · room) → limiter → trim → out
        </div>
      </div>
    </div>
  );
}
