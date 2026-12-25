import { describe, expect, it } from "vitest";
import { normalizePortableScene } from "../../src/session";
import { PALETTES, selectablePalettes } from "../../src/themes";

describe("palettes", () => {
  it("offers the four current palettes, Ember first", () => {
    expect(selectablePalettes("ember").map((p) => p.id)).toEqual(["ember", "hammertone", "tape", "saffron"]);
  });

  it("still lists a retired palette while it is the current one", () => {
    expect(selectablePalettes("dusk").map((p) => p.id)).toContain("dusk");
    expect(selectablePalettes("dusk").map((p) => p.id)).not.toContain("copper");
  });

  // session.ts keeps its own id list; an id missing there would silently
  // fall back to Ember when a scene is saved or shared.
  it.each(PALETTES.map((p) => p.id))("keeps %s through scene normalisation", (id) => {
    const scene = normalizePortableScene({ version: 1, name: "t", drone: {}, mixer: {}, fx: {}, ui: { paletteId: id } });
    expect(scene?.ui.paletteId).toBe(id);
  });
});
