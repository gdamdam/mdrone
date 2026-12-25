/**
 * Voice worklet regressions: piano/amp per-partial detune jumped when the
 * shared LFO phase wrapped, and metal's upper modes aliased above Nyquist.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

/* eslint-disable @typescript-eslint/no-explicit-any */

const SR = 48000;

function makeVoice(voiceType: string): any {
  let Voice: any;
  new Function(
    "AudioWorkletProcessor", "registerProcessor", "sampleRate",
    readFileSync(path.resolve(__dirname, "../../src/engine/droneVoiceProcessor.js"), "utf8"),
  )(
    class { port = { onmessage: null, postMessage() {} }; },
    (name: string, cls: any) => { if (name === "drone-voice") Voice = cls; },
    SR,
  );
  return new Voice({ processorOptions: { voiceType, seed: 7 } });
}

describe.each([
  ["piano", "pianoProcess"],
  ["amp", "ampProcess"],
])("%s detune LFO", (voice, method) => {
  it("moves every partial smoothly through the base LFO wrap", () => {
    const p = makeVoice(voice);
    const phases = p[`${voice}PhasesL`];
    const top = phases.length - 1;
    const L = new Float32Array(1), R = new Float32Array(1);
    const step = () => {
      const before = phases[top];
      p[method](L, R, 1, 110, 1, 1);
      return (phases[top] - before + 4 * Math.PI) % (2 * Math.PI);
    };
    // Jump to just before the wrap, keeping per-partial phases consistent.
    p[`${voice}LfoPhase`] = 2 * Math.PI - 1e-4;
    let prev = step(), maxJump = 0;
    for (let i = 0; i < 40; i++) {
      const cur = step();
      maxJump = Math.max(maxJump, Math.abs(cur - prev) / prev);
      prev = cur;
    }
    // Float32 phase storage alone gives ~1e-5; the bug was ~1e-3.
    expect(maxJump).toBeLessThan(1e-4);
  });
});

describe("metal Nyquist guard", () => {
  it("does not output modes above Nyquist, and keeps their phase wrapped", () => {
    const p = makeVoice("metal");
    // Only the 27.1x mode sounds: at 1760 Hz it sits at ~47.7 kHz.
    p.metalBaseAmps.fill(0);
    p.metalBaseAmps[p.metalN - 1] = 1;
    const L = new Float32Array(4096), R = new Float32Array(4096);
    p.metalProcess(L, R, 4096, 1760, 0, 1);
    expect(Math.max(...L.map(Math.abs))).toBeLessThan(1e-6);
    p.metalProcess(L, R, 4096, 4000, 0, 1); // > 1 cycle per sample
    expect(Math.max(...p.metalPhasesL)).toBeLessThanOrEqual(Math.fround(2 * Math.PI));
  });
});
