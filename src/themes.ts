/**
 * Theme system — warm palettes that sit in the mpump/mloop family but
 * push deeper into amber/ember territory so mdrone visually feels like
 * "the warm one" of the three.
 *
 * mpump leans forest green · mloop leans mint · mdrone leans ember/amber.
 */

import { STORAGE_KEYS } from "./config";

export type PaletteId =
  | "ember" | "hammertone" | "tape" | "saffron"
  | "copper" | "dusk" | "parchment";

export interface PaletteDef {
  id: PaletteId;
  name: string;
  dark: boolean;
  bg: string;
  panel: string;
  cell: string;
  border: string;
  text: string;
  dim: string;
  preview: string; // accent
  /** Text on an accent fill. Defaults to Ember's brown-black. */
  onAccent?: string;
  /** Level-meter / weather-trail colour. Defaults to the amber set. */
  meter?: string;
  /** No accent glow or accent-tinted panels (globals.css "Flat palettes"). */
  flat?: boolean;
  /** Not offered in Settings any more, but kept so saved preferences,
   *  sessions and share links that name it still resolve. */
  legacy?: boolean;
}

export const PALETTES: PaletteDef[] = [
  // Ember — deep brown-black with a warm amber accent. Default.
  // Passive surfaces (panel / cell / border / dim) sit on a low-
  // saturation warm-neutral axis so the only true orange in the UI
  // is the --preview accent reserved for active / selected states.
  {
    id: "ember",
    name: "Ember",
    dark: true,
    bg: "#160c06",
    panel: "#1f1814",
    cell: "#2a221b",
    border: "#3d3329",
    text: "#f3e0c8",
    dim: "#9c9080",
    preview: "#ff9d3a",
  },
  // Hammertone — grey-green lab-instrument enamel, ivory markings.
  {
    id: "hammertone",
    name: "Hammertone",
    dark: true,
    flat: true,
    bg: "#36433f",
    panel: "#3f4e49",
    cell: "#4b5c56",
    border: "#71857d",
    text: "#f0eee0",
    dim: "#c3cdc2",
    preview: "#f3ead0",
    onAccent: "#24302c",
    meter: "#ee6a4a",
  },
  // Tape Machine — light studio grey with record red.
  {
    id: "tape",
    name: "Tape Machine",
    dark: false,
    flat: true,
    bg: "#c6c7c2",
    panel: "#d3d4cf",
    cell: "#bbbcb6",
    border: "#83847e",
    text: "#1b1c1b",
    dim: "#464744",
    preview: "#a81019",
    onAccent: "#ffffff",
    meter: "#1b1c1b",
  },
  // Saffron — dyed-cloth yellow, maroon accent, indigo meter.
  {
    id: "saffron",
    name: "Saffron",
    dark: false,
    flat: true,
    bg: "#dd9a1c",
    panel: "#e8ab36",
    cell: "#dba02f",
    border: "#8e5a0c",
    text: "#2a1205",
    dim: "#512c07",
    preview: "#73103a",
    onAccent: "#ffecc2",
    meter: "#1d3a63",
  },
  // Copper — richer red-orange accent, same warm-neutral surfaces
  // as ember (shared neutral axis keeps mdrone identity coherent
  // across palettes; only the accent + bg shift between them).
  {
    id: "copper",
    name: "Copper",
    legacy: true,
    dark: true,
    bg: "#1a0a06",
    panel: "#221a15",
    cell: "#2c241d",
    border: "#3f342a",
    text: "#f5d8c0",
    dim: "#9c9080",
    preview: "#ff6e40",
  },
  // Dusk — purpled-warm, "before dawn" mood, magenta-amber accent.
  {
    id: "dusk",
    name: "Dusk",
    legacy: true,
    dark: true,
    bg: "#140a10",
    panel: "#1d1620",
    cell: "#27212a",
    border: "#3a3140",
    text: "#f0d4de",
    dim: "#94878f",
    preview: "#ffa057",
  },
  // Parchment — matte cream backgrounds, bone
  // cells, aged-ink text, copper accent. Matches the project's
  // iron/graphite/clay material ethos rather than a "white UI" feel,
  // and stays readable on bright stages where dark themes wash out.
  {
    id: "parchment",
    name: "Parchment",
    legacy: true,
    dark: false,
    bg: "#f1e6d1",
    panel: "#e7d9be",
    cell: "#ddcca8",
    border: "#a89574",
    text: "#2a1d0f",
    dim: "#6a543c",
    preview: "#b8501a",
  },
];

export function getPaletteById(id: PaletteId): PaletteDef | null {
  return PALETTES.find((palette) => palette.id === id) ?? null;
}

/** Palettes to offer in Settings. A legacy palette is listed only while
 *  it is the current one, so the picker always shows the selection. */
export function selectablePalettes(current: PaletteId): PaletteDef[] {
  return PALETTES.filter((p) => !p.legacy || p.id === current);
}

let activePalette: PaletteDef = PALETTES[0];

/** Palette now on screen — for canvas drawing, which can't use CSS vars. */
export function getActivePalette(): PaletteDef {
  return activePalette;
}

export function applyPalette(p: PaletteDef): void {
  activePalette = p;
  const root = document.documentElement;
  root.style.setProperty("--bg", p.bg);
  root.style.setProperty("--bg-panel", p.panel);
  root.style.setProperty("--bg-cell", p.cell);
  root.style.setProperty("--border", p.border);
  root.style.setProperty("--text", p.text);
  root.style.setProperty("--text-dim", p.dim);
  root.style.setProperty("--preview", p.preview);
  root.style.setProperty("--on-accent", p.onAccent ?? "#160c06");
  root.toggleAttribute("data-palette-flat", p.flat === true);
  root.toggleAttribute("data-palette-light", !p.dark);
  document.body.style.background = p.bg;
  document.body.style.color = p.text;
}

export function loadPaletteId(): PaletteId {
  try {
    const stored = localStorage.getItem(STORAGE_KEYS.palette);
    if (stored && PALETTES.find((p) => p.id === stored)) return stored as PaletteId;
  } catch {
    // ignore storage failures
  }
  return "ember";
}

export function savePaletteId(id: PaletteId): void {
  try {
    localStorage.setItem(STORAGE_KEYS.palette, id);
  } catch {
    // ignore storage failures
  }
}
