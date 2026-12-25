import type { AudioEngine } from "../engine/AudioEngine";
import type {
  DroneSessionSnapshot,
  FxSessionSnapshot,
  MixerSessionSnapshot,
  PortableScene,
} from "../session";
import { loadPaletteId } from "../themes";
import type { Visualizer } from "../components/visualizers";
import { getAllTunings } from "../microtuning";

export function captureMixerSnapshot(engine: AudioEngine): MixerSessionSnapshot {
  return {
    hpfHz: engine.getHpfFreq(),
    low: engine.getEqLow().gain.value,
    mid: engine.getEqMid().gain.value,
    high: engine.getEqHigh().gain.value,
    glue: engine.getGlueAmount(),
    drive: engine.getDrive(),
    limiterOn: engine.isLimiterEnabled(),
    ceiling: engine.getLimiterCeiling(),
    // The user's level, not the live trim — that one is capped by SAFE and
    // transient during a master fade or morph.
    volume: engine.getMasterVolume(),
    headphoneSafe: engine.isHeadphoneSafe(),
    width: engine.getWidth(),
  };
}

export function applyMixerSnapshot(engine: AudioEngine, mixer: MixerSessionSnapshot): void {
  engine.setHpfFreq(mixer.hpfHz);
  engine.getEqLow().gain.value = mixer.low;
  engine.getEqMid().gain.value = mixer.mid;
  engine.getEqHigh().gain.value = mixer.high;
  engine.setGlueAmount(mixer.glue);
  engine.setDrive(mixer.drive);
  engine.setLimiterCeiling(mixer.ceiling);
  engine.setLimiterEnabled(mixer.limiterOn);
  // SAFE first, so the volume below is clamped under the scene's setting.
  if (typeof mixer.headphoneSafe === "boolean") {
    engine.setHeadphoneSafe(mixer.headphoneSafe);
  }
  engine.setMasterVolume(mixer.volume, true);
  if (typeof mixer.width === "number") {
    engine.setWidth(mixer.width);
  }
}

export function captureFxSnapshot(engine: AudioEngine): FxSessionSnapshot {
  const fx = engine.getFxChain();
  return {
    levels: {
      tape: fx.getEffectLevel("tape"),
      wow: fx.getEffectLevel("wow"),
      sub: fx.getEffectLevel("sub"),
      comb: fx.getEffectLevel("comb"),
      delay: fx.getEffectLevel("delay"),
      plate: fx.getEffectLevel("plate"),
      hall: fx.getEffectLevel("hall"),
      shimmer: fx.getEffectLevel("shimmer"),
      freeze: fx.getEffectLevel("freeze"),
      cistern: fx.getEffectLevel("cistern"),
      granular: fx.getEffectLevel("granular"),
      graincloud: fx.getEffectLevel("graincloud"),
      ringmod: fx.getEffectLevel("ringmod"),
      formant: fx.getEffectLevel("formant"),
      halo: fx.getEffectLevel("halo"),
    },
    delayTime: fx.getDelayTime(),
    delayFeedback: fx.getDelayFeedback(),
    combFeedback: fx.getCombFeedback(),
    subCenter: fx.getSubCenter(),
    freezeMix: fx.getFreezeFeedback(),
    freezeMode: fx.getFreezeMode() === 1 ? "infinite" : "hold",
    haloTilt: fx.getHaloTilt(),
    order: engine.getEffectOrder(),
  };
}

export function applyFxSnapshot(engine: AudioEngine, snapshot: FxSessionSnapshot): void {
  const fx = engine.getFxChain();
  fx.setDelayTime(snapshot.delayTime);
  fx.setDelayFeedback(snapshot.delayFeedback);
  fx.setCombFeedback(snapshot.combFeedback);
  fx.setSubCenter(snapshot.subCenter);
  fx.setFreezeFeedback(snapshot.freezeMix);
  fx.setFreezeMode(snapshot.freezeMode === "infinite" ? 1 : 0);
  if (typeof snapshot.haloTilt === "number") fx.setHaloTilt(snapshot.haloTilt);
  for (const id of Object.keys(snapshot.levels) as (keyof FxSessionSnapshot["levels"])[]) {
    fx.setEffectLevel(id, snapshot.levels[id]);
  }
}

export function capturePortableScene(
  engine: AudioEngine,
  drone: DroneSessionSnapshot,
  visualizer: Visualizer,
  name: string,
): PortableScene {
  const scene: PortableScene = {
    name,
    version: 1,
    drone,
    mixer: captureMixerSnapshot(engine),
    fx: captureFxSnapshot(engine),
    ui: {
      paletteId: loadPaletteId(),
      visualizer,
    },
  };
  // Embed the referenced custom tuning table so recipients reproduce
  // authored microtuning instead of silently falling back to equal.
  // Look in ALL tunings (builtin + authored + user) so AUTHORED ones
  // (shipped with newer app versions, e.g. custom:pythagorean) also
  // travel — an older client that doesn't yet have the table in its
  // registry can still reproduce the scene exactly.
  if (typeof drone.tuningId === "string" && drone.tuningId.startsWith("custom:")) {
    const match = getAllTunings().find((t) => t.id === drone.tuningId);
    if (match) {
      scene.customTuning = {
        id: match.id,
        label: match.label,
        degrees: [...match.degrees],
      };
    }
  }
  return scene;
}
