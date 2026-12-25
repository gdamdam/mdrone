import { beforeEach, describe, expect, it } from "vitest";
import { AdaptiveStabilityEngine } from "../../src/engine/AdaptiveStabilityEngine";
import { AudioEngine } from "../../src/engine/AudioEngine";
import { EFFECT_ORDER, type EffectId } from "../../src/engine/FxChain";
import { LiveSafeMode } from "../../src/engine/LiveSafeMode";

/**
 * LIVE SAFE and adaptive stability running together, through the real
 * AudioEngine glue (scene loads, toggles, voice cap) over fake audio.
 */
type Load = { struggling: boolean; underruns: number };

function makeRig() {
  const live = Object.fromEntries(EFFECT_ORDER.map((id) => [id, false])) as Record<EffectId, boolean>;
  const rig = { live, cap: 7, capWrites: 0, now: 0, onLoad: (_: Load) => {} };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const e: any = Object.create(AudioEngine.prototype);
  e.userVoiceCap = null;
  e.voiceCeilings = { adaptive: null, liveSafe: null };
  e.fxChain = {
    setEffect: (id: EffectId, on: boolean) => { live[id] = on; },
    getEffectStates: () => ({ ...live }),
  };
  e.voiceEngine = {
    getMaxVoiceLayers: () => rig.cap,
    setMaxVoiceLayers: (n: number) => { rig.cap = n; rig.capWrites++; },
  };
  // Same adapters as the AudioEngine constructor.
  e.adaptiveStability = new AdaptiveStabilityEngine(
    { getState: () => ({ struggling: false, underruns: 0 }), subscribe: (l) => { rig.onLoad = l; return () => {}; } },
    {
      setAdaptiveLowPower: () => {},
      getEffectStates: () => ({ ...live }),
      setEffect: (id, on) => e.fxChain.setEffect(id, e.liveSafe.admitEffect(id, on)),
      getMaxVoiceLayers: () => rig.cap,
      setVoiceCeiling: (n) => e.setVoiceCeiling("adaptive", n),
      notify: () => {},
      now: () => rig.now,
    },
    { cooldownEscalateMs: 1000, cooldownRecoverMs: 1000, stableMs: 1000 },
  );
  e.liveSafe = new LiveSafeMode({
    setLiveSafeLowPower: () => {},
    getEffectStates: () => ({ ...live }),
    setEffect: (id, on) => e.fxChain.setEffect(id, on),
    getMaxVoiceLayers: () => rig.cap,
    setVoiceCeiling: (n) => e.setVoiceCeiling("liveSafe", n),
  });
  let underruns = 0;
  const step = (struggling: boolean, times: number) => {
    for (let i = 0; i < times; i++) {
      rig.now += 5000;
      if (struggling) underruns++;
      rig.onLoad({ struggling, underruns });
    }
  };
  return { engine: e as AudioEngine, rig, live, struggle: (n: number) => step(true, n), recover: (n: number) => step(false, n) };
}

describe("LIVE SAFE + scene loads", () => {
  let r: ReturnType<typeof makeRig>;
  beforeEach(() => { r = makeRig(); });

  it("holds back a heavy FX from a preset loaded mid-mode, then restores it", () => {
    r.engine.setLiveSafeMode(true);
    r.engine.setSceneEffect("shimmer", true);
    r.engine.setSceneEffect("tape", true);
    expect(r.live.shimmer).toBe(false);
    expect(r.live.tape).toBe(true);
    expect(r.engine.getLiveSafeState().suppressedFx).toEqual(["shimmer"]);
    expect(r.engine.getUserEffectStates().shimmer).toBe(true); // saves/shares keep intent
    r.engine.setLiveSafeMode(false);
    expect(r.live.shimmer).toBe(true);
  });

  it("forgets a suppressed FX the next scene doesn't use", () => {
    r.live.shimmer = true;
    r.engine.setLiveSafeMode(true);
    r.engine.setSceneEffect("shimmer", false);
    r.engine.setLiveSafeMode(false);
    expect(r.live.shimmer).toBe(false);
  });

  it("still lets a deliberate toggle override, and undo keeps it", () => {
    r.engine.setLiveSafeMode(true);
    r.engine.setEffect("shimmer", true);
    expect(r.live.shimmer).toBe(true);
    r.engine.setSceneEffect("shimmer", true);
    expect(r.live.shimmer).toBe(true);
  });

  it("changes nothing when neither mode is active", () => {
    r.engine.setSceneEffect("shimmer", true);
    expect(r.live.shimmer).toBe(true);
    r.engine.setSceneEffect("shimmer", false);
    expect(r.live.shimmer).toBe(false);
  });
});

describe("LIVE SAFE + adaptive stability", () => {
  let r: ReturnType<typeof makeRig>;
  beforeEach(() => { r = makeRig(); });

  it("adaptive recovery doesn't switch a heavy FX on under LIVE SAFE", () => {
    r.live.shimmer = true;
    r.struggle(2); // stage 2 suppresses shimmer
    expect(r.live.shimmer).toBe(false);
    r.engine.setLiveSafeMode(true);
    r.recover(3);
    expect(r.live.shimmer).toBe(false);
    r.engine.setLiveSafeMode(false);
    expect(r.live.shimmer).toBe(true);
  });

  it("a scene load doesn't undo adaptive suppression", () => {
    r.live.shimmer = true;
    r.struggle(2);
    r.engine.setSceneEffect("shimmer", true);
    expect(r.live.shimmer).toBe(false);
    r.recover(3);
    expect(r.live.shimmer).toBe(true);
  });

  it("voice cap: adaptive ends last → full cap restored", () => {
    r.engine.setLiveSafeMode(true);
    r.struggle(3);
    expect(r.rig.cap).toBe(3);
    r.engine.setLiveSafeMode(false);
    expect(r.rig.cap).toBe(3); // still under load
    r.recover(3);
    expect(r.rig.cap).toBe(7);
  });

  it("voice cap: LIVE SAFE ends last → stays at 4 until then", () => {
    r.struggle(3);
    expect(r.rig.cap).toBe(4);
    r.engine.setLiveSafeMode(true);
    r.recover(3);
    expect(r.rig.cap).toBe(4);
    r.engine.setLiveSafeMode(false);
    expect(r.rig.cap).toBe(7);
  });

  it("doesn't rebuild voices when a ceiling changes nothing", () => {
    r.struggle(3);
    const writes = r.rig.capWrites;
    r.engine.setLiveSafeMode(true);
    expect(r.rig.capWrites).toBe(writes);
  });
});
