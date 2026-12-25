/**
 * Regressions from the 1.32.11 audit: worklet gates left closed because
 * setEffect() no-ops on an unchanged flag, headphone-safe bypasses, chord
 * gain clobbered by WEATHER, lone grains losing their envelope, motion
 * leaking between scenes, and mute/solo reading stale levels.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { FxChain } from "../../src/engine/FxChain";
import { MasterBus } from "../../src/engine/MasterBus";
import { AudioEngine } from "../../src/engine/AudioEngine";
import { VoiceEngine } from "../../src/engine/VoiceEngine";
import { SceneRecorder } from "../../src/sceneRecorder";
import { levelsWithStashRestored } from "../../src/components/droneViewLogic";

/* eslint-disable @typescript-eslint/no-explicit-any */

const param = (value = 0) => ({
  value,
  setTargetAtTime: vi.fn(),
  setValueAtTime: vi.fn(),
  cancelScheduledValues: vi.fn(),
  linearRampToValueAtTime: vi.fn(),
});

describe("FxChain gates after stop/start and late worklet load", () => {
  afterEach(() => vi.useRealTimers());

  function makeFx(enabled: Record<string, boolean>) {
    const active = param();
    const insert = () => ({
      bypassGain: { gain: param() }, wetGain: { gain: param() }, wetInGate: { gain: param() },
    });
    const fx: any = Object.create(FxChain.prototype);
    Object.assign(fx, {
      ctx: { currentTime: 10 },
      enabled,
      levels: { hall: 1, freeze: 1, delay: 1 },
      airAmount: 1,
      delayFeedback: 0.6,
      combFeedback: 0.4,
      combFlushUntilCtxTime: 0,
      delayFbGain: { gain: param() },
      combFbGain: { gain: param() },
      parallelBus: { gain: param() },
      inserts: { hall: insert(), freeze: insert() },
      freezeWorklet: { parameters: { get: () => active } },
      freezeReengageTimer: null,
      pendingTimers: new Set(),
    });
    Object.defineProperty(fx, "xfadeTC", { value: 0.05 }); // getter on the class
    return { fx, active };
  }

  it("reopens delay and comb feedback for effects that stayed enabled", () => {
    const { fx } = makeFx({ delay: true, comb: true });
    fx.restoreEnabledEffects();
    expect(fx.delayFbGain.gain.setTargetAtTime).toHaveBeenCalledWith(0.6, 10, 0.05);
    expect(fx.combFbGain.gain.setTargetAtTime).toHaveBeenCalledWith(0.4, 10, 0.08);
  });

  it("re-engages freeze only once the voices have filled its ring", () => {
    vi.useFakeTimers();
    const { fx, active } = makeFx({ freeze: true });
    fx.restoreEnabledEffects();
    expect(active.setTargetAtTime).not.toHaveBeenCalled();
    vi.advanceTimersByTime(3000);
    expect(active.setTargetAtTime).toHaveBeenCalledWith(1, 10, 0.08);
  });

  it("does not re-engage freeze if the drone is stopped first", () => {
    vi.useFakeTimers();
    const { fx, active } = makeFx({ freeze: true });
    fx.restoreEnabledEffects();
    fx.releaseTails();
    vi.advanceTimersByTime(5000);
    expect(active.setTargetAtTime).not.toHaveBeenCalledWith(1, expect.anything(), expect.anything());
  });

  it("opens the input gate of an effect enabled before its worklet existed", () => {
    const { fx } = makeFx({ hall: true });
    fx.applyEffectState("hall");
    expect(fx.inserts.hall.wetInGate.gain.setTargetAtTime).toHaveBeenCalledWith(1, 10, 0.05);
  });
});

describe("headphone-safe ceiling", () => {
  function makeBus(safe: boolean) {
    const trim = param(1);
    const bus: any = Object.create(MasterBus.prototype);
    Object.assign(bus, {
      ctx: { currentTime: 0 }, headphoneSafe: safe, unsafeVolumeCache: 1, outputTrim: { gain: trim },
    });
    return { bus, trim };
  }

  it("clamps an immediate (scene-load) volume but remembers the user level", () => {
    const { bus, trim } = makeBus(true);
    bus.setMasterVolume(1.5, true);
    expect(trim.value).toBe(0.5);
    expect(bus.getMasterVolume()).toBe(1.5);
  });

  it("clamps master fades, and drops a fade-up when SAFE is switched on", () => {
    const { bus } = makeBus(true);
    const engine: any = Object.create(AudioEngine.prototype);
    Object.assign(engine, {
      ctx: { currentTime: 0 },
      masterBus: bus,
      motionEngine: { startFade: vi.fn(), cancelFade: vi.fn() },
      masterFadeTarget: 0,
    });
    engine.startMasterFade(1.2, 10);
    expect(engine.motionEngine.startFade).toHaveBeenCalledWith(expect.anything(), 0.5, 10);

    engine.setHeadphoneSafe(false);
    engine.startMasterFade(1.2, 10);
    engine.setHeadphoneSafe(true);
    expect(engine.motionEngine.cancelFade).toHaveBeenCalledTimes(1);
  });
});

describe("VoiceEngine.setClimateGain", () => {
  it("scales the chord-compensated gain instead of replacing it", () => {
    const gain = param();
    const ve: any = Object.create(VoiceEngine.prototype);
    Object.assign(ve, {
      ctx: { currentTime: 0 }, droneOn: true, droneIntervalsCents: [0, 1, 2, 3],
      droneVoiceGain: { gain },
    });
    ve.setClimateGain(1.12, 0.1);
    expect(gain.setTargetAtTime.mock.calls[0][0]).toBeCloseTo(0.125 * 1.12);
  });
});

describe("granular worklet", () => {
  it("keeps the fade-in of a lone grain", () => {
    let Granular: any;
    new Function(
      "AudioWorkletProcessor", "registerProcessor", "sampleRate",
      readFileSync(path.resolve(__dirname, "../../src/engine/fxChainProcessor.js"), "utf8"),
    )(
      class { port = { onmessage: null, postMessage() {} }; },
      (name: string, cls: any) => { if (name === "fx-granular") Granular = cls; },
      48000,
    );
    const p = new Granular({ processorOptions: { seed: 1 } });
    const values = {
      size: 0.1, density: 2, pitchSpread: 0, panSpread: 0, position: 0.1,
      mix: 1, pitchMode: 0, envelope: 0, spawnMode: 0,
    };
    const params = Object.fromEntries(
      Object.entries(values).map(([k, v]) => [k, Float32Array.of(v)]),
    );
    const dc = new Float32Array(128).fill(0.5);
    let prev = 0, maxStep = 0, peak = 0;
    for (let b = 0; b < 3000; b++) {
      const out = [new Float32Array(128), new Float32Array(128)];
      p.process([[dc, dc]], [out], params);
      if (b < 1500) continue; // let the ring fill
      for (const v of out[0]) {
        maxStep = Math.max(maxStep, Math.abs(v - prev));
        peak = Math.max(peak, v);
        prev = v;
      }
    }
    expect(peak).toBeCloseTo(0.5, 2); // level unchanged at full envelope
    expect(maxStep).toBeLessThan(0.01); // was a hard 0 → 0.5 step
  });
});

describe("SceneRecorder.load", () => {
  it("replaces the previous scene's events and stops recording", () => {
    const r = new SceneRecorder();
    r.start();
    r.record(0, 0.3);
    r.load([0, 1, 0.5]);
    expect(r.isRecording()).toBe(false);
    expect(r.getEvents()).toEqual([0, 1, 0.5]);
    r.load([]);
    expect(r.getEvents()).toEqual([]);
  });
});

describe("levelsWithStashRestored", () => {
  it("sees through the zeros written by the previous solo", () => {
    const levels = { reed: 0.7, metal: 0, tanpura: 0 } as any;
    expect(levelsWithStashRestored(levels, {}, { metal: 0.5, tanpura: 0.8 }))
      .toEqual({ reed: 0.7, metal: 0.5, tanpura: 0.8 });
    expect(levels.metal).toBe(0);
  });
});
