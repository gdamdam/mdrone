import { useEffect, useRef } from "react";
import { getActivePalette } from "../themes";

/** Tiny stereo peak meter driven by a shared master AnalyserNode.
 *  Canvas-based so it refreshes without causing React rerenders. */
export function VuMeter({
  analyser,
  width = 240,
  height = 10,
  isActive,
}: {
  analyser: AnalyserNode | null;
  width?: number;
  height?: number;
  /** When provided and returns false, the meter clears and skips
   *  analysis — avoids showing idle chain noise when not playing. */
  isActive?: () => boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const isActiveRef = useRef(isActive);
  useEffect(() => { isActiveRef.current = isActive; }, [isActive]);
  useEffect(() => {
    if (!analyser) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const buf = new Uint8Array(analyser.fftSize);
    let peakHold = 0;
    let peakDecay = 0;
    let raf = 0;
    let lastPaint = -Infinity;
    let idleCleared = false;
    let lastPlayingAt = -Infinity;
    const FRAME_MS = 1000 / 30;
    // Keep drawing for up to GRACE_MS after Stop so reverb tails are
    // visible, but only while RMS exceeds FLOOR_RMS — this prevents
    // idle chain noise (pre-Start) from animating the meter.
    const GRACE_MS = 3000;
    const FLOOR_RMS = 0.004; // ≈ -48 dBFS
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (document.hidden) return;
      if (now - lastPaint < FRAME_MS) return;
      lastPaint = now;
      const playing = !isActiveRef.current || isActiveRef.current();
      if (playing) lastPlayingAt = now;
      analyser.getByteTimeDomainData(buf);
      let sum = 0;
      let peak = 0;
      for (let i = 0; i < buf.length; i++) {
        const v = (buf[i] - 128) / 128;
        const a = Math.abs(v);
        sum += v * v;
        if (a > peak) peak = a;
      }
      const rms = Math.sqrt(sum / buf.length);
      const withinGrace = now - lastPlayingAt < GRACE_MS;
      const active = playing || (withinGrace && rms > FLOOR_RMS);
      if (!active) {
        if (!idleCleared) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          peakHold = 0;
          peakDecay = 0;
          idleCleared = true;
        }
        return;
      }
      idleCleared = false;
      const level = Math.min(1, rms * 3);
      const peakLvl = Math.min(1, peak * 1.05);
      if (peakLvl > peakHold) {
        peakHold = peakLvl;
        peakDecay = 0;
      } else {
        peakDecay += 0.008;
        peakHold = Math.max(0, peakHold - peakDecay);
      }
      const W = canvas.width;
      const H = canvas.height;
      const cx = W / 2;
      ctx.clearRect(0, 0, W, H);

      // Symmetrical centre-out fill: level spreads from the centre
      // toward both edges simultaneously.
      const halfW = cx * level;

      // Gradient: centre warm → edge hot → clip red. Palettes with their
      // own meter colour use it flat, with the accent marking clip.
      const { meter, preview } = getActivePalette();
      const cLow = meter ?? "#d06a24";
      const cMid = meter ?? "#e59443";
      const cHot = meter ?? "#ffcc55";
      const cPeak = meter ?? "#ffe6a8";
      const cClip = meter ? preview : "#ff4040";
      const gradR = ctx.createLinearGradient(cx, 0, W, 0);
      gradR.addColorStop(0, cLow);
      gradR.addColorStop(0.7, cMid);
      gradR.addColorStop(0.9, cHot);
      gradR.addColorStop(1, cClip);
      ctx.fillStyle = gradR;
      ctx.fillRect(cx, 0, halfW, H);

      // Mirror to the left
      const gradL = ctx.createLinearGradient(cx, 0, 0, 0);
      gradL.addColorStop(0, cLow);
      gradL.addColorStop(0.7, cMid);
      gradL.addColorStop(0.9, cHot);
      gradL.addColorStop(1, cClip);
      ctx.fillStyle = gradL;
      ctx.fillRect(cx - halfW, 0, halfW, H);

      // Peak hold markers — mirrored
      const peakOff = Math.min(cx - 1, Math.floor(cx * peakHold));
      ctx.fillStyle = cPeak;
      ctx.fillRect(cx + peakOff, 0, 2, H);
      ctx.fillRect(cx - peakOff - 2, 0, 2, H);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [analyser]);
  return (
    <div className="vu-meter" title="Master output level">
      <canvas
        ref={canvasRef}
        width={width}
        height={height}
        className="vu-meter-canvas"
        role="img"
        aria-label="Master output level meter"
      />
    </div>
  );
}
