# Changelog

All notable changes to mdrone. Generated from git history by `scripts/release.mjs`.

## 1.33.2 — 2026-12-25

- fix: visible slider tracks, click-free Hall/Cistern size (343c636)

## 1.33.1 — 2026-12-25

- fix(engine): LIVE SAFE holds through scene loads and adaptive recovery (f6c5045)

## 1.33.0 — 2026-12-25

- feat(themes): Hammertone, Tape Machine and Saffron palettes (72801be)

## 1.32.12 — 2026-12-25

- fix: second audit batch — shared motion, deploy gate, UI state, voice DSP, worker stats (a119d0c)

## 1.32.11 — 2026-12-25

- fix: audit bugs in FX gates, headphone-safe, motion, mute/solo and UI focus (b751032)
- ci: pin Playwright workflows to ubuntu-24.04 (366b6f1)

## 1.32.10 — 2026-11-18

- test: add pending-stop lists to hand-built VoiceEngine fixtures (0bf83e8)

## 1.32.9 — 2026-11-18

- fix(tuning): widen custom-degree clamp so non-octave tunings round-trip (a3c9df9)

## 1.32.8 — 2026-11-18

- fix: audit bugs in engine, share-link handling, mbus and worker (06741e5)
- docs: reorganize README for readability (a1c00af)

## 1.32.7 — 2026-09-27

- chore: ignore brainstorming state and bump to 1.32.7 (ac31863)
- chore(mbus-client): sync vendored client — minimize receiver jitter buffer (a28eedd)

## 1.32.5 — 2026-07-22

- fix(tuning): reject malformed Scala tokens instead of parsing to garbage (27fead9)

## 1.32.2 — 2026-07-13

- fix(engine): REED/PIANO partials above Nyquist now keep their oscillator phase advancing while muted — re-entering the audible band on a downward pitch change no longer clicks from a stale phase
- fix(engine): TANPURA Karplus-Strong read index is folded back into the delay when a pitch change shrinks the loop between blocks — removes a one-sample interpolation glitch
- fix(microtonal): played-note merge now dedupes on a true ±1¢ window instead of Math.round buckets (0.4¢ vs 0.6¢ no longer spawn duplicate voices; the "within 1¢" contract holds from both sides)

## 1.31.5 — 2026-07-07

_No user-visible changes._

## 1.31.3 — 2026-07-07

- chore(release): bump to 1.31.3

## 1.30.0 — 2026-06-21

- feat(link): phase-lock breathing LFO to downbeat, bar-multiple sync divisions, opt-in grid-quantized changes (e4227ab)

## 1.29.0 — 2026-06-20

- fix(microtonal): correct just5 tritone comment + clarify meantone labels (cb34ef8)
- feat(engine): seed per-voice build RNG from the scene so shared scenes reproduce per-voice micro-timbre (5d7c336)

## 1.28.9 — 2026-06-20

- fix(microtonal): the "intended but capped" voice cue now refreshes on adaptive-stability cap changes — it subscribed only to LIVE SAFE, so a stage-3 voice-density reduction (or its recovery) could leave the cue stale until an unrelated re-render
- fix(microtonal): show the capped cue on the actual voice tile (dashed border + struck label + tooltip), not just the active-voices summary; correct the summary title from "Voices currently sounding" to "Voices the scene intends — dimmed = capped by your device"

## 1.28.8 — 2026-06-20

- feat(microtonal): tap any resolved interval in ADVANCED → MICROTONAL to audition that degree — a brief, isolated preview tone through the master bus (no scene/HOLD/share change) via the new `AudioEngine.auditionPitch`
- feat(microtonal): interval chips now show cents + the just-intonation ratio where known (3/2, 5/4, 7/4…), derived by matching each degree's cents to a canonical ratio table within ~1.5¢ and gated to just-intonation tunings — never invents a ratio for EDO/tempered systems
- feat(microtonal): explicit APPLY VOICING button for tunings carrying a `suggestedVoicing` — applies the suggested voice mix as a single undoable patch (preserves existing levels, switches others off); picking a tuning alone still never changes voices
- docs: note the audition / ratio / apply-voicing affordances in HELP, README, and the about page
- test: `ratioForDegree` (incl. a cents↔ratio consistency guard), `resolveTuningRows`, and `planSuggestedVoicing`

## 1.28.7 — 2026-06-20

- feat(midi): soft-takeover (pickup) for continuous MIDI CC — a mapped knob/fader only takes over once its hardware value catches (within ~3/127) or crosses the current on-screen value, so a parked controller can't jump the mix on first touch after a scene/preset/random/mutate load
- feat(midi): short ~20 ms slew on continuous CC targets after pickup so 7-bit steps don't sound zippery; trigger targets (HOLD/PANIC/RND/MUTATE/preset cycle) and the formant-vowel enum keep their immediate response
- refactor(midi): extract the continuous-CC dispatch into `dispatchContinuous` + add `readTargetNorm` (inverse value map) in Layout; pure pickup-decision logic lives in new `src/engine/midiPickup.ts`
- test: unit-cover the pickup decision (hold-when-far, catch-on-cross/near, pass-through-once-armed, unreadable-value fallback)

## 1.28.6 — 2026-06-20

- fix(engine): seed per-voice material motion from the scene so a shared scene reproduces its subtle layer gain/drift/pluck motion, not just the macro evolve drift — adds `VoiceEngine.setMaterialSeed` (decorrelated from the evolve seed), called on scene load alongside `setEvolveSeed`
- feat(ui): voice tiles now show an "intended but capped" cue (dimmed + struck through, with a tooltip) when the device voice-cap silences a scene-requested voice, mirroring the FX suppressed-by-protection treatment — adds `VoiceEngine.getSuppressedVoices`
- chore: remove 5 orphaned demo preview pairs (doom, endless, khoomei, sarangi, time-machines) — unreferenced by about.html
- docs(worker): drop stale OG-card diagnostics (SLOW_OG tail filter + event, resvg/PNG internals) left over after OG card rendering was removed in 1.20.32
- docs: correct stale voice-count comments (VoiceBuilder/VoiceEngine/DroneView said four/seven — there are eight voices) and clarify that `docs/parameters.md` is generated locally
- test: cover `setMaterialSeed` determinism and `getSuppressedVoices` cap logic

## 1.28.5 — 2026-06-19

- fix(share): cap a shared-link `customTuning` label (it bypassed the 1 KB string cap) and reject an over-long id — a crafted link could otherwise smuggle a multi-MB string into the DOM/localStorage
- fix(share): a shared scene can no longer overwrite a builtin/authored tuning in the recipient's store — bundled-id tunings resolve from the app's own tables, so they're never persisted from an untrusted link (genuinely custom tunings still transfer)
- test: cover the customTuning label/id caps and the new isBundledTuningId override guard

## 1.28.4 — 2026-06-19

- fix(export): EXPORT AUDIO "Split" toggle showed "30 min" but produced 15-min parts — label, tooltip, and Help text now derive from RECOMMENDED_MAX_TAKE_MINUTES so they can't drift from the actual segment length (regression from 1.28.3's 30→15 max-take change)

## 1.28.3 — 2026-06-19

- fix(visualizers): cap the CRYSTAL LATTICE facet pool (was unbounded — slow memory growth on hour-long holds)
- fix(share): bound share-link decompression — abort past 4 MB output, reject payloads over 1 MB (deflate-bomb guard)
- fix(session): guard saveCurrentSessionId/loadCurrentSessionId in try/catch (iOS Private/Lockdown mode throws on access)
- docs(readme): correct REED shape names to odd/even/balanced/sine (per-preset, not a user knob)
- test: lock killPendingRetire teardown + throw-fallback; add share size-guard and current-session-id guard coverage

## 1.28.2 — 2026-06-19

- fix(rec): correct REC LIVE memory guidance (~22 MB/min, not the stale ~44 MB/10 min) and lower the recommended max take to 15 min (66e0830)
- fix(engine): review-pass DSP + input-hardening fixes (c22c3f3)
- docs(readme): restructure into player/internals/dev groups, add Quick start, fix TOC (dd00869)

## 1.28.1 — 2026-06-19

- docs(readme): restructure into player/internals/dev groups, add Quick start, fix TOC (dd00869)

## 1.26.7 — 2026-06-04

_No user-visible changes._

## 1.26.4 — 2026-06-01

- feat(analytics): count about.html pageviews + track 4 events (f0d1a5a)
- chore: untrack docs/ and gitignore it (keep repo code-only; docs kept locally) (8725c8c)
- chore: remove docs/SEO-AUDIT.md (keep SEO/launch notes out of the repo) (7d0a1db)

## 1.26.3 — 2026-06-01

- feat(seo): add sibling-app links (mpump, mloop) to in-app footer (47a4784)

## 1.26.2 — 2026-06-01

- fix(seo): cross-link sibling products (mpump, mloop) in footer (d584976)

## 1.26.1 — 2026-05-31

- fix(seo): remove cloaking router, fix root canonical, add homepage to sitemap, keyword-optimize about.html (adebf32)

## 1.26.0 — 2026-05-31

- fix: granular seam (#4), plate decay symmetry (#7); harden share worker — size cap (#2), rate limit (#3), first worker tests (#5) (e5fbf37)

## 1.22.18 — 2026-05-03

- fix: e2e session-sheet selectors track the 1.22.14 ◆ menu rename — `aria-label` "Open session sheet" → "Open session menu", popup role `dialog` → `menu`, and `EXPORT JSON` button label → `EXPORT` under a JSON section heading. The session-sheet round-trip spec was silently broken since 1.22.14; no production code change.

## 1.22.17 — 2026-05-03

- fix: SHAPE panel kept in column 2 of the WEATHER+SHAPE grid. 1.22.16 added TIME as a third sibling in `.weather-macro-row` (a 2-col grid), which pushed SHAPE down to row 2. Wrap WEATHER pad + TIME row in a `.weather-column` flex stack so the pair occupies a single grid cell and SHAPE keeps the right column.

## 1.22.16 — 2026-05-03

SHAPE panel — hierarchy + parameter cleanup. The old MOTION/BODY split mixed event envelopes with autonomous motion and called both pitch-wandering knobs "drift". This release reorganises SHAPE around what each macro actually *does*.

- ui: SHAPE panel reorganised into three honest tiers — **TONE** (SUB, AIR, TILT, WIDTH), **LIFE** (DETUNE, EVOLVE), **TRANSITION** (ATTACK, CROSSFADE, GLIDE). Mental model: what it sounds like / how it breathes / what happens on a change.
- ui: TIME relocated from SHAPE/MOTION to under the WEATHER pad — TIME is the rate of weather motion, so it now lives next to the thing it scales.
- ui: macro renames (UI labels only — internal state keys, preset JSON, share URLs, MIDI ids unchanged for back-compat). DRIFT → **DETUNE** (avoids name collision with EVOLVE's autonomous drift). BLOOM → **ATTACK** (it shapes the silence→drone HOLD attack). MORPH → **CROSSFADE** (it shapes the preset/scale rebuild fade).
- fix: ATTACK and CROSSFADE are now **decoupled**. Previously the rebuild crossfade time was `bloomAttackTime() × morphMul`, so both knobs affected preset transitions and the result was unpredictable (often pinned to the [0.3 s, 1.8 s] clamp ceiling). Now CROSSFADE alone drives the rebuild fade, mapping linearly across the clamped range. ATTACK is reserved for the HOLD attack and nothing else.
- fix: macro smoothing time-constant no longer scales with CROSSFADE — it's pinned to a constant. Previously raising MORPH made every other macro respond more slowly; now CROSSFADE is purely a preset-transition knob.
- feat: master-bus **TILT** macro (single-knob brightness, ±6 dB low/high shelf pair @ 200 Hz / 4 kHz, dedicated nodes so it doesn't fight the MIXER's 3-band EQ).
- feat: master-bus **WIDTH** macro added to SHAPE/TONE — wraps the existing M/S width matrix that previously only lived in MIXER. UI 0..1 maps to engine 0.4..1.6 (mono → exaggerated stereo).
- midi: new continuous targets `tilt` and `width`. Existing CCs and macro labels for `bloom`, `morph`, `drift`, `time` keep their ids; only the human-readable labels track the UI rename (BLOOM→ATTACK, MORPH→CROSSFADE, DRIFT→DETUNE; TIME stays TIME).

Inherited from earlier work on the branch:
- fix: REED bellows noise no longer shelf-boosted / reverb-smeared (ec388b4).

## 1.22.15 — 2026-05-03

- fix: REED voice no longer adds a steady high-frequency hiss that was being amplified by the presence shelf and smeared into a centered tail by reverb / tape. The bellows breath noise is now lowpassed (~1.5 kHz one-pole, dark "whoosh" character), L/R decorrelated, and injected *after* the +2.3 dB presence shelf so its highs aren't shelf-boosted. Level reduced to ~40% of the previous broadband RMS. Most audible improvement on bright presets, sine shape, and any chain with hall + tape.

## 1.22.14 — 2026-05-03

- ui: ◆ session button now opens an anchored dropdown instead of a full-screen modal — same outside-click + Esc UX as the ⤓ EXPORT AUDIO menu. Same content (LOAD picker, SAVE / RENAME, EXPORT JSON / IMPORT JSON), just lighter on the surface. Reuses the `.export-menu` styles via shared selectors. Mobile order rules updated to target `.session-menu-anchor` (the wrapping span) so row-2 layout stays correct.

## 1.22.13 — 2026-05-03

Docs pass — bring user-facing copy in line with the 1.22.x reality.

- README — Layout section now describes the three-tier Performance / EDIT / ADVANCED hierarchy plus the new ◆ session sheet, ⤓ EXPORT AUDIO dropdown, and HP-safe badge on the VOL pill. Sessions / Links / Recording rewritten around the four capture concepts (REC LIVE · BOUNCE LOOP · TIMED REC · REC MOTION). Filename pattern updated to `mdrone-<scene>-<tonic>-<preset>-<ts>.wav`. Renamed GOOD DRONE → ATTUNE; added warming-gate + cooldown note. Settings → SESSION → GENERAL renames throughout. Added scale-editor collision/cascade-warn note + share-URL length warning.
- HelpModal — 30-Second Start mentions ⤓ + ◆. SURFACES describes the three-tier hierarchy. SAVE & RECORD restructured around the ⤓ dropdown + nested REC LIVE / BOUNCE LOOP / TIMED REC bullets. ATTUNE description includes the warming gate. Settings → SESSION → GENERAL renames.
- about.html — "Keep & link" line updated to mention JSON session export/import + the three audio capture paths.

No code changes (HelpModal touched but only inside JSX text content).

## 1.22.12 — 2026-05-03

- fix: ATTUNE no longer triggers a CPU spike + crackle when fired during the engine's 10-second warming window or rapidly in succession. Two-tier guard:
  - **warming gate** — disabled during the same 10s post-HOLD window the HOLD button already pulses for, with a tooltip explaining why. Prevents stacking a fresh voice rebuild on top of voices that haven't finished ramping in yet.
  - **1.2s click cooldown** — covers the bloom-crossfade window so a rapid second click can't trigger a second rebuild on top of one still settling. Independent of warming.
  - Root cause: ATTUNE's `sampleGoodDrone` often returns a tuning whose partial count differs from the active one, which sends `VoiceEngine.setIntervals()` down the `rebuildIntervals()` (full voice rebuild) path instead of the cheap retune-in-place path. With voices mid-ramp, that compounds.

## 1.22.11 — 2026-05-03

Audit item 7 — recording filenames now self-describe. WAV files
include the active tonic + octave (e.g. `a2`, `fs3`) and the active
preset slug (suppressed when it would just duplicate the scene name).

- engine: `buildWavFilename` and `buildTakeWavFilename` now accept
  optional `tonicLabel` + `presetName` after `date`. Legacy callers
  with two positional args keep the old `mdrone-<slug>-<ts>.wav`
  shape unchanged.
- engine: new `buildLoopWavFilename(rawName, lengthSec, date?, tonic?, preset?)`
  produces `mdrone-<slug>-<tonic>-<preset>-loop-<N>s-<ts>.wav` —
  parallels `buildTakeWavFilename`. Replaces the ad-hoc string
  splice the loop bounce path used to build inside `Layout.tsx`.
- engine: new `sanitizeTonicLabel("F#2") → "fs2"` helper so musical
  symbols (`#`, `♯`, `♭`) survive the round-trip into a filesystem-
  safe slug. Sharps become `s`, flats become `b`, lowercase ASCII.
- scene: `useSceneManager` now exposes `currentPresetName` so the
  recording paths can pass it through to the filename helpers.
- tests: 12 new vitest cases covering the tonic + preset segments,
  preset-name dedupe (no `mdrone-tidal-tape-a2-tidal-tape-…`),
  loop-length clamping, and unicode tonic input.

## 1.22.10 — 2026-05-03

Audit Slice B — master-bus headroom UI + share URL length warning.

- ui: header VOL button surfaces a `· HP` badge (orange tint) when headphone-safe is on, so the user can see the master-output cap without opening the Mixer view. Tooltip and mobile glyph (`♪ᴴᴾ`) follow.
- arch: hoist `headphoneSafe` from MixerView into Layout. State is now persisted to localStorage (`mdrone-headphone-safe`) — the storage key existed but was never written; reloads no longer reset the safety toggle. MixerView falls back to its internal mirror when used without props (storybook / snapshot tests).
- ui: Mixer CEIL slider widened from `-6..0 dB` → `-12..0 dB` so headroom-conscious mixers / stage rigs with downstream gain can set a deeper ceiling. Tooltip explains the typical 3-6 dB margin.
- ui: ShareModal — when the displayed URL exceeds 1900 chars, surface an inline warning explaining that some platforms (Twitter, Telegram, certain chat apps) truncate around 2000 and recommending the short link or a shorter scene name.

## 1.22.9 — 2026-05-03

Audit Slice A — close all P0/P1 from the 1.22.8 audit.

- fix: custom tuning name collision now blocks save with an inline warning instead of silently overwriting an existing tuning. New `customTuningIdForName(name)` helper exported from `microtuning.ts` so the editor can predict the id before save. Saving on top of the same tuning the editor was opened on still works (edit-in-place flow).
- fix: deleting a custom tuning that's referenced by saved sessions or the current scene now shows a confirm with the count + names of affected sessions, so the user can back out before silently breaking those round-trips. Reads `loadSessions()` to detect references.
- chore: gate engine console noise — `MasterBus.ts:658` (cathedral IR fallback) and `AudioEngine.ts:824` (morph apply error swallow) downgraded to `console.debug`. The genuine "worklet failed to load" path at `AudioEngine.ts:217` stays as `console.error` because it's a real engine failure with a user-facing notification.
- fix: tutorial — when the effects flow is replayed from Help, auto-expand the EDIT disclosure so the spotlight has its `[data-tutor="fx-bar"]` anchor. New `requestExpandEdit` / `onExpandEditRequested` bus mirrors the existing advanced-expand pattern.
- chore: `Layout.tsx` audio diagnostics — `console.log(md)` only fires when clipboard fails. On success the report goes to clipboard quietly; the user toast already announces it.

## 1.22.8 — 2026-05-03

- fix: extend the beforeunload guard to TIMED REC. Previously only `isRec` (REC LIVE) and `loopBusy` (BOUNCE LOOP) triggered the unsaved-take warning; closing or reloading the page mid-take silently discarded the in-flight WAV. Now `takeBusy` also arms the guard, so all three capture paths share the same protection.

## 1.22.7 — 2026-05-03

- ui: mobile header — VOL → `♪` glyph (matches the audio-icon convention; no collision with other header glyphs). Row 2 gap tightened from 6 px → 4 px and the admin/utility cluster (`♪ ▤ ⤴ ◆ ⤓ ⚙`) gets `padding: 4px 6px` so all 9 buttons fit on a 360 px viewport without ⚙ spilling to a third row.

## 1.22.6 — 2026-05-03

- ui: mobile header — reorder row 2 to `VOL · ▤ · RND · HOLD · ◉ · ⤴ · ◆ · ⤓ · ⚙`. Volume + mixer now lead the row; transport (RND / HOLD / MED) sits in the middle; share/session/export/settings cluster trails.

## 1.22.5 — 2026-05-03

- ui: mobile header — bump specificity of the `display: contents` override on `.header-center` / `.header-secondary` so it beats the global `display: flex` defined at `globals.css:1225` / `:578`. Without this, those wrappers stayed as flex containers and their children never became direct flex items of `.header-row-main`, so the `order` rules below silently no-op'd and RND / HOLD / MED packed onto row 1 in source order.

## 1.22.4 — 2026-05-03

- ui: mobile header — fix wrap. Marquee was being shrunk to width 0 and the pseudo-break was being collapsed by the browser, so all action buttons packed onto row 1 alongside MDRONE and the sigil. Two-line fix: marquee gains `min-width: 80px`, the pseudo-break gains `flex: 0 0 100%` (was `flex-basis: 100%`, which the browser is allowed to shrink). Row 1 now reliably carries identity only; row 2 carries actions.
- ui: LINK button — `⤴` glyph on mobile (mirror of `⤓` export). Label-full/glyph swap now applies across the whole `≤720 px` mobile range, not just `≤620 px`. Title-sigil's `margin-left: auto` overridden on mobile so the marquee's `flex-grow: 1` is what positions the sigil on the right.

## 1.22.3 — 2026-05-03

- ui: mobile header — re-flow per request. Row 1 now carries identity only (MDRONE · marquee · sigil); row 2 lines up actions in left-to-right reading order: RND · HOLD · ◉ MED · VOL · ▤ MIX · LINK · ◆ · ⤓ · ⚙. Sigil un-hidden on mobile (32 px). HOLD no longer pinned right with margin-left: auto — it lives at order 12 where the user requested it.

## 1.22.2 — 2026-05-03

- ui: bump mobile LIVE SAFE-hide rule's specificity to `.header-btn.header-btn-livesafe` so it cleanly outranks the base styling (which uses the compound selector). The button now reliably disappears on ≤720px viewports.

## 1.22.1 — 2026-05-03

- ui: mobile header — strict 2-row layout (Option A). Row 1: MDRONE · marquee · ◆ session · ⤓ export · ⚙. Row 2: VOL · ▤ MIX · ◉ MED · RND · LINK · HOLD (HOLD pinned right for thumb reach). LINK and the MEDITATE-preview toggle gained `header-btn-share` / `header-btn-meditate-preview` classes so mobile order rules can target them.
- ui: hide LIVE SAFE pill on mobile — still reachable from Settings → GENERAL. The pill was claiming row-1 admin space without changing musical intent at the gesture scale a phone affords.
- arch: consolidate the `@media (max-width: 620px)` block to size/padding tightening only. Order/wrap rules now live solely in the `@media (max-width: 720px)` block, eliminating the cascade conflict that had pushed buttons into a 3rd row on the smallest viewports.

## 1.22.0 — 2026-05-03

- ui: Performance Surface — first screen now reads as an instrument, not a console. New EDIT disclosure (default closed) consolidates the entire mix block — INSTRUMENTS voice toggles · per-voice level sliders · NOISE COLOR · FX BAR — into one self-contained drawer one tap below the performance row.
- arch: extend the `mdrone-disclosure` localStorage state with an `edit: false` key. Backwards-compatible — older saves merge with the new default; users coming from a previous build land on the cleaner Performance Surface.
- tests: e2e — `smoke.spec.ts` (FX bar order) and `accessibility.spec.ts` (FX aria-pressed) now expand the EDIT disclosure before asserting.

Hierarchy after this slice:
- **Performance** (always visible): identity strip · presets disclosure · PERFORM (HOLD/tonic/octave/MOTION/macros/WeatherPad)
- **EDIT** (one tap, default closed): INSTRUMENTS voice toggles + per-voice level sliders + NOISE COLOR + FX BAR
- **ADVANCED** (one tap): tuning · scale editor entry · LFO · fine-detune · entrain
- **Settings** (⚙): MIDI mapping, motion-rec toggle, low-power, LIVE SAFE, mutate intensity, palette, weather visual, tempo, reset
- **Header** (always visible): ⤓ export-audio dropdown, ◆ session sheet, ?, ⚙

## 1.21.7 — 2026-05-03

- tests: session-sheet e2e — target the `<strong>` in the "Current: " readout instead of plain text. The session name also appears inside the LOAD dropdown's selected label, which produced a Playwright strict-mode collision on the assertion.

## 1.21.6 — 2026-05-03

- tests: fix session-sheet e2e — disambiguate the ◆ "Session" sheet from the "Save Session" prompt with `exact: true`. Playwright's default substring matching let the prompt impersonate the sheet during the post-SAVE transition, so `expect(sheet).toBeHidden()` saw a still-visible dialog and timed out.

## 1.21.5 — 2026-05-03

- tests: harden e2e/session-sheet.spec.ts — scope SAVE button selectors per dialog (sheet vs. prompt), explicitly wait for sheet→prompt and prompt→sheet transitions, use `exact: false` text matching to traverse the `<p>Current: <strong>name</strong></p>` structure, add a helper to close the sheet between phases.

## 1.21.4 — 2026-05-03

- tests: e2e — new `session-sheet.spec.ts` round-trips a session through ◆ sheet → EXPORT JSON → IMPORT JSON and asserts the session name survives.
- tests: e2e — `recording.spec.ts` updated to target the new ⤓ EXPORT AUDIO header dropdown after the inline REC button was removed in 1.21.3.

## 1.21.3 — 2026-05-03

- ui: ⤓ EXPORT AUDIO moved to a header dropdown left of ◆ — REC LIVE / BOUNCE LOOP / TIMED REC live there. Inline REC WAV + LOOP buttons removed from the perform row.
- ui: rename EXPORT TAKE → TIMED REC for clarity (pairs cleanly with REC LIVE: open-ended vs. closed).
- ui: MUTATE intensity slider moved out of the perform row into Settings → GENERAL. Persisted in localStorage (`mdrone-mutate-intensity`).
- arch: Layout owns recorder/loop/take state; Header consumes via props. DroneView only keeps REC MOTION inline.
- a11y: header export button surfaces live status (`⤓ REC m:ss ▾` while recording, `⤓ m:ss ▾` while a TIMED REC is in progress).

## 1.21.2 — 2026-05-03

- ui: header — new ◆ session button (left of ?) opens a dedicated SAVE / LOAD / RENAME / EXPORT JSON / IMPORT JSON sheet. Settings tab no longer carries session controls; renamed to GENERAL.
- ui: perform row — new ⤓ EXPORT AUDIO button opens a popover consolidating REC LIVE, BOUNCE LOOP, and a fixed-duration EXPORT TAKE (30s · 1m · 3m · 10m). Realtime capture, not offline render. Inline REC WAV + LOOP buttons unchanged.
- engine: scene JSON export/import — `handleExportSessionJson` returns the same portable payload used in share URLs; import round-trips through `normalizePortableScene` and lands as a fresh untitled session.
- engine: new `buildTakeWavFilename(name, label, date)` produces `mdrone-<slug>-take-<label>-<ts>.wav` so EXPORT TAKE files self-describe.
- tests: add 4 focused tests covering `buildTakeWavFilename`.

## 1.21.1 — 2026-05-03

- chore: gate `__engine` / `__measureAllPresets` / `__auditArrival` / `__presetCert` behind `?debug` query param or `localStorage["mdrone-debug"]`; `__mdroneAudioReport` stays always-on.
- chore: extract dev-globals registration from `Layout.tsx` into `useDevGlobals` hook (Layout shrinks ~100 lines).
- chore: drop two stale `eslint-disable no-console` directives; lint now clean.
- chore: refresh stale top-of-file comment in `presets.ts` (scale editor exists in DroneView).
- docs: README — add Debug mode bullet under Going Deeper → Local dev.
- tests: add focused unit coverage for `isDebugEnabled`.

## 1.21.0 — 2026-05-02

- ui: tune+relation label left of Hz in preset strip (5f08956)

## 1.20.37 — 2026-05-01

- ui: preset strip readout now shows the active microtonal tune + relation to the left of the Hz number — e.g. `OTONAL · STACK · F#2 · 92.5 Hz`. Hidden when no tuning/relation is set, hidden on mobile (parent already display:none ≤720px). Same dim gray as the Hz value, uppercase + tracking. Per-id short-label maps (scoped to this readout only) keep long names from overflowing: `Otonal 16:32 (zero-beat reference)` → `OTONAL`, `Tonic + Fifth` → `5TH`, `Harmonic Stack` → `STACK`. Dropdowns and tutorial copy keep full labels.
- tunings: renamed `mdrone Signature (just × 31-TET)` → `just × 31-TET`. Tutorial flow copy updated to match.

## 1.20.36 — 2026-05-02

- copy: dropped "honest" from the README product sentence per user feedback — "microtonally honest" reads as self-promotional. Now reads simply *"mdrone is a microtonal drone instrument."* No other user-facing copy in README, about.html, or HelpModal used the word; engineering code comments (DSP intent) keep their internal "honest" usage.

## 1.20.35 — 2026-05-02

- identity: single-sentence product positioning landed in two places (post-cert "drone instrument, not content tool" framing, lightest possible identity move).
  - **README top tagline** now reads: *"mdrone is a microtonally honest drone instrument."* + a follow-on line *"Eight hand-authored instruments combined into one sustained voice. Hold it for an hour on stage or in headphones, in any browser."* Replaces the previous three-verb mantra ("Hold a note. Shape the air. Save the atmosphere."). Commits to the category and the use case in one sentence — visitor's first read is now an instrument identity, not a feature menu.
  - **DroneView voice-picker label** changed: *"Voice models — combine for texture"* → *"Instruments — combine eight voices into one drone."* Matches the README sentence so the UI text and the marketing copy say the same thing about what the voices are.
- Skipped any voice-mixer reordering / hero-voice promotion (option C from this morning's identity scoring discussion). Capability and UI surface unchanged below the label.

## 1.20.34 — 2026-05-02

- docs: refresh `public/about.html` claims to match codebase reality.
  - "Twenty-two tuning systems" → "Twenty-six" (in both the Tune quadrant and the Why-microtonal primer). Reality: 6 builtin + 20 authored = 26 (`microtuning.ts`).
  - Glossary "22 systems" → "26 systems".
  - "14-stage chain" → "15-stage chain": added `halo` to the FX list (`EffectId` in `FxChain.ts` includes 15 entries — the about copy was missing it).
  - "56 scenes" → "61 scenes" (`grep -c 'id: "' src/engine/presets.ts` = 61). Added a sentence noting six are tested via the hands-and-ears protocol on Apple Silicon.
  - "Keep & share" → "Keep & link"; description tightened to mention the auto-shorten via `s.mdrone.org` relay (matches the LINK button + 1.20.31 shortener gating + 1.20.33 README/HelpModal docs).
  - "~46 CC targets" → "~52 CC targets" (`grep -c 'id: "' midiMapping.ts` = 52).

## 1.20.33 — 2026-05-02

- docs: README + HelpModal updated to match the post-1.20.28 share model.
  - README "Saves + shares" line → "Saves + links": calls out the LINK button and the `s.mdrone.org` relay.
  - "Sessions, Sharing, Recording" section → "Sessions, Links, Recording". The Share-URLs bullet rewritten as a Scene-links bullet that explains LINK as a personal bookmark + recipient handoff, and explicitly notes there is no preview card / social-share image — the link is a utility, not a content artifact.
  - HelpModal LINK bullet expanded to describe location (next to MIDI), the short-URL relay + offline fallback, and the URL-as-bookmark framing.

## 1.20.32 — 2026-05-02

- worker: strip OG card rendering. The 1.20.28 deletion of `src/shareCard/` left the Cloudflare Worker (`s.mdrone.org`) importing from a directory that no longer exists — its build was broken until this commit. Per the post-cert "drone instrument, not content tool" framing, the choice was to drop OG cards entirely rather than rebuild a simpler image pipeline. Worker is now a pure short-URL service:
  - Removed: `/img?z=…` PNG endpoint (resvg-wasm rasteriser, talisman/sigil/tarot/tessera SVG generation), the OG meta-tag HTML stub on `/?z=…` / `/?b=…`, the `@resvg/resvg-wasm` import, the `..src/shareCard/svgBuilder` import, the `normalizeScene` + `decodePayload` helpers (only used by OG), `metaTitle` / `activeVoiceSummary` / `SCALE_LABELS` / `TUNING_LABELS` / `sanitiseStyleChoice` / `escJs` / `buildOgHtml`. `wrangler.toml` `CompiledWasm` rule dropped.
  - Kept: `/health`, `/shorten`, `/track`, `/<id>` short-URL resolution + play/share counters, `/stats` JSON, `/mddashboard` HTML.
  - `/?z=…` / `/?b=…` now 302 redirect straight to `https://mdrone.org/?z=…` / `?b=…` instead of serving an OG HTML stub. The recipient still lands in the same scene; messengers no longer get a per-scene preview image.
- Build size: worker upload dropped to **15 KiB / 5 KiB gzipped** (was ~hundreds of KiB with the resvg wasm). README updated; deploy unchanged (`npx wrangler deploy`).

## 1.20.31 — 2026-05-02

- ux: ensure the LINK modal actually serves the short URL when the user copies. The shortener fetch was always firing, but `busy` only tracked the scene-build step, not the shortener — so users could click COPY in the gap between scene-build (busy=false) and shortener-resolve (no signal), getting the long URL on the clipboard. Added a separate `shortBusy` flag tied to the `shortenSceneUrl(url)` promise lifecycle: COPY LINK / SHARE… buttons stay disabled, the link-meta shows "shortening...", and the readout swaps to the short URL the moment it's in. If the relay is offline (or the request times out at 5 s) the long URL is the honest fallback and the buttons re-enable on shortener completion either way.

## 1.20.30 — 2026-05-02

- header polish, follow-up to 1.20.29:
  - **HOLD button centering:** dropped the 92px `min-width` that was creating extra slack inside the button (mixed-size labels made the slack read as off-center content). Now the button hugs its content; "▶ HOLD F#2" sits flush in its bounding box. Also switched `align-items` from `baseline` to `center` so the label and the smaller sub baseline differences don't shift visual weight.
  - **MEDITATE color match:** added `header-btn-random` class to the MEDITATE button so it picks up the same amber gradient + border + glow as RND. Default `header-btn` was visually dimmer, which is why MEDITATE looked muted next to RND in the previous build.

## 1.20.29 — 2026-05-02

- header polish, follow-up to 1.20.28:
  - **HOLD button:** tonic readout moved from below the label to its right (`flex-direction: row`, `align-items: baseline`, `gap: 6px`). Reads as one line: "▶ HOLD  C2". Bumped width to 92px to fit; height back to 32px since the layout is no longer two-row.
  - **MEDITATE button:** restored the original "◉ MEDITATE" / "◉" glyph label per user feedback (1.20.28's shortening to "MED" was a step too far). The button keeps the default `header-btn` color/shape from 1.20.28 — no bespoke amber gradient, no glow active-state — so it matches RND visually while preserving the familiar text.

## 1.20.28 — 2026-05-02

- ux: strip the talisman / scene-card system; keep URL-based scene sharing as a utility. Aligns with the post-cert "drone instrument, not content tool" framing — sharing is a bookmark feature, not a social loop. Recipient flow stays identical (open link, press Play, lands on the same drone), but no more visual card preview, no PNG download, no style picker.
- Header: SHARE button renamed to **LINK** and demoted from its amber gradient to the default header-btn styling. Relocated from the prominent center-right cluster (next to HOLD) to the secondary admin cluster, immediately to the right of the MIDI dropdown.
- Header: HOLD button made more prominent — `min-width` 62→78px, `min-height` 30→36px, label font-size 9→11px, tonic-sub 7→9px with bumped weight 700 + opacity 0.92. The most important on-stage control now reads as such.
- Header: MEDITATE button now matches RND visually — dropped the bespoke gradient/glow active-state styling, label shortened from "◉ MEDITATE" to "MED" (with a leading "● " when active, mirroring LIVE SAFE's on-marker convention).
- Header: LIVE SAFE pill collapsed to a single-character icon (`●` on / `◌` off) at all viewport sizes. Tooltip and aria-label still carry the full meaning. Drops the wide-mode "● LIVE SAFE" / "LIVE SAFE" text label entirely.
- Tutorials: removed the SHARE flow (3-step share/save/wav walkthrough) from `tutorial/flows.ts`. Removed `"share"` from the `FlowId` type, with a one-shot legacy-key cleanup so existing users' `mdrone-tutorial-flow-done-v1:share` localStorage entry gets wiped on next reset. Layout's HOLD-time accumulator is preserved (future flows can still gate on it) but no longer calls `requestOfferFlow("share")`.
- HelpModal: SAVE & SHARE section renamed SAVE & RECORD; the "⤴ SHARE" bullet replaced with a LINK bullet describing the URL-as-bookmark behavior.
- Code: `ShareModal.tsx` and `SharedSceneGate.tsx` rewritten without any card rendering. `src/shareCard/` directory deleted (svgBuilder, rng, styles tree, index — all gone). CSS `.header-btn-share`, `.header-btn-meditate`, `.header-btn-meditate-active` rules removed.

## 1.20.27 — 2026-05-02

- ios: fix two issues from the 1.20.26 recovery flow on iPhone.
  1. **StartGate Continue stuck on splash.** App's `onStart` was awaiting `engine.resume()` which can hang on iOS Safari in certain post-interruption states (a fresh AudioContext on a fresh page load is normally fine, but the user-facing tab can apparently retain a "no audio session available" lock from the previous interrupt). When `await` never resolves, `setStarted(true)` never fires and the user is stuck on StartGate. Both `StartGate` and `SharedSceneGate` `onStart` paths in `App.tsx` are now fire-and-forget — call `engine.resume().catch(...)` without awaiting, then `setStarted(true)` immediately. Layout's pointerdown handler retries resume on first tap, and the audioStuck overlay catches the case where it never works.
  2. **Auto-resume HOLD fires on suspended ctx.** The 1.20.26 800 ms timeout that auto-presses HOLD post-recovery wasn't checking ctx state. If resume hadn't completed yet (or had silently failed), `togglePlay()` flipped the play state but no audio came out. Wrapped the togglePlay call in a `Promise.race([engine.resume(), 1500ms timeout])` so we wait for resume up to 1.5 s before firing, and proceed regardless after that — the audioStuck overlay still catches a permanently dead ctx.
- ux: audioStuck overlay text dropped "by the lock screen" — backgrounding the app to check another one triggers the same recovery, the original wording was misleading.

## 1.20.26 — 2026-05-02

- ios: cut audioStuck-overlay recovery from 3 taps to 2 by carrying the "we were playing" intent across the reload. The 1.20.25 reload-overlay landed the user back on the StartGate "Continue / New" splash (browser autoplay policy requires a fresh user gesture per page load — that's the unavoidable second tap), and from there they had to tap HOLD a third time to actually resume audio. Now: the overlay click writes `sessionStorage["mdrone-recover-resume"] = "1"` before `location.reload()`. Layout reads the flag once on mount, clears it, and schedules `droneViewRef.current?.togglePlay()` 800 ms later (delay gives `useDroneScene` time to restore the autosaved scene before HOLD fires, otherwise togglePlay would start with default scene). End-to-end recovery: tap overlay → tap StartGate Continue → audio resumes automatically. The autosaved scene is what was playing pre-interruption, so the user lands back on the same drone they had to abandon.

## 1.20.25 — 2026-05-02

- ios: tap-to-reload safety net for unrecoverable audio session interruptions (post-cert finding #1, recovery path A). 1.20.24's tap-to-resume worked when iOS allowed `ctx.resume()` to honor a fresh user gesture, but the user's testing exposed the harder case: ctx stuck in `"suspended"` even after pointerdown, meaning iOS released the underlying audio hardware allocation entirely. At that point the existing AudioContext cannot recover — `resume()` will keep returning a rejected/unresolved promise no matter how many gestures it gets. The only path that's actually guaranteed to work is to build a fresh AudioContext, and the most pragmatic delivery of that is `location.reload()` since the autosave mechanism (`STORAGE_KEYS.autosave` in `session.ts`) already preserves the scene to localStorage on every change. After reload the user lands back on the same drone within 1–2 seconds and just needs to tap HOLD again. Implementation: `audioStuck` state + 1.5 s polling that flips it to true when `headerHolding=true && ctx.state !== "running"` for >1 s; renders a fullscreen tappable overlay button (z-index 10000, dimmed amber background, "Audio was interrupted by the lock screen — tap anywhere to restart"). The button calls `window.location.reload()`. Auto-clears when ctx returns to "running" via the polling check, so the overlay never lingers if any of the lighter recovery paths (1.20.21 wake lock, 1.20.24 tap-to-resume) ends up working. AudioContext rebuild without reload (path B in the analysis) is left as a follow-up — A ships the safety net everyone needs first.

## 1.20.24 — 2026-05-02

- ios: actual fix for lock-screen / background audio recovery (post-cert finding #1). 1.20.23 instrumentation showed the engine's state on visibility return: `ctx.state === "suspended"`, with a misleading "live samples" reading from the AnalyserNode (its time-domain buffer freezes at the last pre-suspension samples — fixed in this commit too). Diagnosis: iOS Safari refuses to honor an automatic `ctx.resume()` after audio session interruption — it requires a fresh user gesture. The pre-existing `handleUnlock` pointerdown handler tried to resume but stopped after the first page-load tap (`resumedRef` gate) and did nothing for subsequent recovery cases, and even when resume succeeded the AudioWorklet voices could end up in a zombie state where the context reads "running" but no samples reach the speakers.
- Two-part fix:
  1. **`handleUnlock` extended** — first-touch unlock kept (idempotent). Added a separate recovery branch that fires on every `pointerdown` when `headerHolding` is true AND `ctx.state !== "running"`. Calls `engine.resume()`, then on success calls a new `droneViewRef.current?.restartDrone()` to force-rebuild the voice graph from current scene state (handles the zombie-worklet case).
  2. **`restartDrone()` exposed** through `useDroneScene` hook → `DroneView` imperative handle. Tears down the engine voices and re-spawns them with the same `freq` + `intervals` without toggling the `playing` flag — a clean voice-graph rebuild, mid-playback.
- `probeAudioPresence` `hasOutput` field now correctly gates on `ctx.state === "running"`, so the analyser's stale-buffer reads no longer pose as live audio in the diagnostic toast.
- Verification recipe: iPhone, Incognito Safari, `https://mdrone.org/app.html?ios-diag=1` (diagnostic still on for one more round). Tap HOLD, lock the phone, wait 10 s, unlock. Tap anywhere on the app surface — audio should resume within a fraction of a second. The toast should now read `ctx suspended→running · out live (peak -X dB)` after the recovery tap.

## 1.20.23 — 2026-05-02

- diagnostics: in-app iOS lifecycle probe (post-cert finding #1, instrumentation step). 1.20.21's wake-lock + interrupted-state handling didn't fix the iPhone case — locking the phone or backgrounding the app still kills audio on return, with the CPU sticker blinking from buffer starvation. Without console access on the phone we can't tell which failure mode we're in (ctx never reaches running, ctx running but voices silent, ctx running + voices producing but audio session lost). This commit instruments the visibility return so we can see the engine state from the device. Opt-in via `?ios-diag=1` URL param so it only runs during debug. When enabled and HOLD is on at visibility return, samples `ctx.state` immediately, calls the existing resume path, then 600 ms later samples again plus a master-bus peak read; surfaces the result as a notification toast: `iOS-diag: ctx ${pre}→${post} · out ${live|silent} (peak ${dB})`. Adds `engine.probeAudioPresence()` (cheap analyser read; no side effects). Result drives the next iteration: ctx-stuck → context rebuild; voices-silent → voice rebuild fallback; output-route-lost → tap-to-resume affordance.

## 1.20.22 — 2026-05-02

- ci: rebaseline tests after the 1.20.13 / 1.20.15 / 1.20.17 voice + COMB changes. The deploy workflow runs lint + typecheck + node-test + vitest before publishing to gh-pages, and three CI gates have been silently failing since 1.20.13 — explaining why the published build still showed an older version. Three test fixes:
  1. `tests/audit-revisions.test.mjs` — `setCombFeedback` cap assertion bumped 0.92 → 0.50 (matches 1.20.17).
  2. `tests/dsp-smoke.test.mjs` — 16-voice+FX `rmsMin` lowered 0.04 → 0.025 to absorb the cumulative −10 dB from TANPURA −6 dB and AMP −4 dB. Still ~250× the silence floor.
  3. `tests/baselines/preset-fingerprints.json` — regenerated via `npm run audit:fingerprints` to capture post-trim LUFS for the fingerprinted presets (tanpura-drone shifted −6 dB, others proportionally).

## 1.20.21 — 2026-05-02

- ios: keep the screen awake while playing + handle audio session interruptions (post-cert finding #1, partial). Two complementary changes that together cover the most common iOS pain pattern (long listen with phone idle):
  1. **Screen wake lock during HOLD.** When `headerHolding` is true the layout acquires a `navigator.wakeLock.request("screen")` sentinel and reacquires it on `visibilitychange` (the OS releases sentinels when the tab backgrounds). This prevents the iPhone from auto-locking mid-drone — the most common reported failure mode. Mirrors the pattern already used in `MeditateView.tsx`. Released cleanly on HOLD off and on unmount.
  2. **Stronger AudioContext recovery.** The pre-existing `visibilitychange → resume` handler only fired on `state === "suspended"`. iOS Safari additionally uses an `"interrupted"` state for audio-session interruptions (lock screen, phone calls, AirPods disconnect), which the old check missed. Relaxed to "anything that isn't running," and added a `pageshow` listener for the iOS back-forward-cache case where `visibilitychange` doesn't fire. Calling `resume()` on a running context is a no-op so the change has zero blast radius for desktop. The user gesture on subsequent HOLD tap continues to provide the resume credential where iOS demands one.
- Manual-lock suspend/resume voice-rebuild fallback (the heavier part of finding #1) is left for a follow-up — listening verification on this commit will tell us whether resume alone is sufficient or whether we need the rebuild path too.

## 1.20.20 — 2026-05-02

- rename: "certified" → "tested" across the recent preset-quality-tag work. The author is the human listener, not a certifying authority — "tested" is the honest framing. `Preset.certifiedAt` → `testedAt`, `Preset.certHardware` → `testedHardware`. Tooltip "✓ Certified …" → "✓ Tested …". Picker badge class `preset-btn-cert` → `preset-btn-tested` (no CSS attached to the old name, so no style migration needed). The 6 preset entries from 1.20.14 updated atomically. The older `presetCertification.ts` listening-protocol devtool is unrelated and unchanged.

## 1.20.19 — 2026-05-02

- ux: HOLD button breathes gently for ~10s after pressing play (post-cert finding #4). Drone DSP needs ~10s to settle delay lines, feedback states, and oversamplers; pushing macros fast inside that window produces audible "frr" artifacts that go away once the engine has converged. This isn't a DSP bug — it's intrinsic to feedback-rich audio — so the fix is communication, not engine work. Added a `header-hold-btn-warming` class with a 4×2.5s opacity pulse (1.0 → 0.72 → 1.0) that auto-clears after 10s. Tooltip changes during the window to "Engine warming up — let it settle for ~10s before pushing macros." Respects `prefers-reduced-motion`. Implementation: `headerWarming` state + cleanup timer in `Layout.tsx`, optional `warming` prop on `Header`, single CSS keyframe block. Triggers on HOLD on/off only — preset-switch settling can land in a follow-up if it turns out to need its own indicator.

## 1.20.18 — 2026-05-02

- mix: per-preset gain compensation for voice-trim spillover (post-cert finding #6, plan 2). The 1.20.13 TANPURA −6 dB and 1.20.15 AMP −4 dB voice trims fixed real loudness imbalances at the voice level but dropped any preset using those voices proportionally — some by more than the trim itself depending on voice mix. Three presets had been authored at polite-middle loudness (−28 to −32 LUFS) and were inadvertently dropped to the quiet group: `hollow-drone` −32.1 → −36.1, `sitar-sympathy` −29.9 → −35.8, `coil-time-machines` −28.9 → −31.9. Compensated each via per-preset `gain` field bumps using the audit-measured drop: `hollow-drone` 0.34 → 0.54 (+4 dB), `coil-time-machines` 0.19 → 0.27 (+3 dB), `sitar-sympathy` 0.85 → 1.67 (+5.9 dB). Re-audit confirms each lands exactly on its pre-trim target. Plan 2 (selective): the three "authored quiet" presets (`doom-bloom`, `wiese-baraka`, `alice-coltrane-devotional`) are left alone — they were already in the quiet group and the additional 3–5 dB drop doesn't break their identity. `sunn-amp-drone` is also untouched — its 1.20.15 drop was the point of the AMP trim.

## 1.20.17 — 2026-05-02

- fx: tighten COMB after 1.20.16 listening confirmed it still whistled / Larsen-ed on sustained drone input. The 1.20.16 fix (LP + 0.55 default) reduced harmonic-stack saturation but didn't address the fundamental: comb peak amplification at the root ≈ 1/(1-feedback), so 0.55 still yielded +6.9 dB peak boost — enough to build an audible whistle on a sustained reed at any pitch, worse at higher tonics. Verified offline with `scripts/comb-test.mjs` (renders shruti-box reed at 110/174.6/440 Hz, ramps COMB feedback in at t=2s, measures peak/RMS pre/transient/steady): OLD 0.68 produced +10–11 dB peak rise; 1.20.16 0.55 still +8–10 dB; 1.20.17 0.35 → +4.5–6 dB ("color" not "resonator"). Two changes: (1) lowered default `combFeedback` 0.55 → 0.35 in both the FxChain runtime field and the `applyPreset` fallback in `presets.ts`; (2) capped user-facing `setCombFeedback` max from 0.92 → 0.50 — even max-fader stays at +7–9 dB peak rise, no whistle territory. The 4 presets that explicitly set `combFeedback: 0.4` are unaffected. Combined with the 1.20.16 feedback-path 3 kHz lowpass, COMB is now an honest sustained-input color effect.

## 1.20.16 — 2026-05-02

- fx: address COMB resonance pile-up on harmonic-rich inputs (post-cert finding #3). The user reported audible saturation when COMB was added on top of `Shruti Box` at F3 — diagnosis: COMB's resonant peaks land at every integer multiple of the root frequency, and the soft clipper inside the feedback loop prevents catastrophic runaway but does not prevent every input harmonic from simultaneously hitting a resonance peak when input is harmonically rich. With feedback at 0.68 the cumulative resonance pile-up reads as audible saturation. Fix: (1) added a 3 kHz feedback-path lowpass (Q 0.7) inside the comb loop, between the DC blocker and the soft clipper — attenuates higher harmonics on each iteration so 4×, 5×, 6× root no longer pile up; (2) lowered default `combFeedback` from 0.68 → 0.55 (both the runtime field and the `applyPreset` fallback in `presets.ts`). The 4 presets that explicitly set `combFeedback: 0.4` are unaffected. ON_LEVELS.comb (wet mix amount, separately) left at 0.68 — that controls wet output level, not feedback. Verification still pending: re-enabling COMB in `audit-presets.mjs` and listening on `Shruti Box` + COMB at F3.

## 1.20.15 — 2026-05-02

- mix: trim AMP voice intrinsic gain by −4 dB (×0.63 at output write). Same diagnosis as the 1.20.13 TANPURA fix: AMP voice was tuned for peak headroom, not equal-loudness parity. The 1.20.14 audit measured `sunn-amp-drone` at −23.1 LUFS — 4th-loudest preset, ~5–9 dB above the polite −28 to −32 LUFS middle — and the user reported "frr" / saturation when stacking AMP onto `Tired Eyes` (a reed+air preset). Smaller trim than tanpura's −6 dB because AMP's distortion-stage harmonics spread across the band rather than concentrating in the 2–8 kHz ear-sensitive zone, so less perceptual penalty per measured dB. After trim: `sunn-amp-drone` at −27.1 LUFS (right at edge of polite middle), `coil-time-machines` −28.9 → −31.9, `hollow-drone` −32.1 → −36.1, `doom-bloom` −39.8 → −43.7. Non-AMP presets unaffected: `tanpura-drone`, `shruti-box`, `stars-of-the-lid`, `fennesz-endless`, `sotl-tired-eyes` all unchanged. `hollow-drone` dropped into the quiet group as collateral — flagged for the per-preset gain compensation pass under post-cert finding #6 (`misc/2026-05-02-post-cert-todos.md`). Constant lives at top of `voices/amp.js` as `AMP_INTRINSIC_GAIN = 0.63`.

## 1.20.14 — 2026-05-02

- cert: 6 presets certified on Apple Silicon (MBP M3 + Mac Studio + iPhone). Each passed the 20-min hands-and-ears protocol from `misc/2026-05-02-preset-cert-log.md` (active listen + parameter stress + idle + long-tail at +3 dB gain). `Endless Summer` additionally passed the 60-min idle hold backstop. Certified: `Tanpura Drone`, `Shruti Box`, `Nitrous Oxide` (stars-of-the-lid), `Tired Eyes`, `Endless Summer` (fennesz-endless), `Hollow` (hollow-drone). Surfaced as `certifiedAt` + `certHardware` fields on `Preset` and a small ✓ badge in the picker tile + tooltip. Engine stability informally validated by hours of preset-hopping in a single browser tab without restart — the strongest stress test for sanitizeState scoping (1.20.11) and the TANPURA loudness trim (1.20.13). iOS audio quality is good but a suspend/resume bug was discovered (lock screen / backgrounding freezes audio); logged in `misc/2026-05-01-highest-roi-todos.md` for a focused post-cert PR. AMP voice loudness imbalance and COMB+F3 saturation also logged as separate sound-design TODOs.

## 1.20.13 — 2026-05-01

- mix: trim TANPURA voice intrinsic gain by −6 dB (×0.5 at output write). The 1.20.12 preset audit measured `tanpura-drone` at −22.7 LUFS — the loudest "main voice" preset, ~6 dB above the polite middle (eno-airport −28.9, fennesz-endless −26.5, hollow-drone −32.0) and clearly perceived louder during 1.20.12 cert listening. Tanpura's jawari buzz puts harmonic energy in 2–8 kHz where ear sensitivity peaks, so peak-trim history (1.19.0 commits c64f10d / a31efac / f1b48de tuning post-sum 0.30 → 0.26 → 0.22) closed peak headroom but never closed perceptual loudness. After trim: tanpura-drone sits at −28.7 LUFS, mid-pack with eno-airport (−28.9) and the cert-candidate cohort (−26.5 to −35.0 excluding deliberately-quiet stars-of-the-lid). Other tanpura-using presets shifted proportionally; sitar-sympathy (−5.9 dB), wiese-baraka (−4.6 dB), alice-coltrane-devotional (−3.3 dB) — flagged for follow-up per-preset master gain compensation. Constant lives at top of `voices/tanpura.js` as `TANPURA_INTRINSIC_GAIN = 0.5` for future tuning.

## 1.20.12 — 2026-05-01

- fix: drop vestigial `hsL` / `hsR` from `_sanitizeAir`. After the 1.20.11 per-voice scoping, the diagnostic surfaced `voice=air fires=2 {hsL:1, hsR:1}` — narrowed from 37 cross-voice fields. A grep across all voice files confirmed no DSP ever initializes or writes `this.hsL`/`this.hsR` — they're orphaned state from an earlier voice iteration that the sanitize sweep kept checking. Removed; AIR now sanitizes only `airStates[][]`. Console should be silent under normal play; remaining fires would be real audio-processing NaN events.

## 1.20.11 — 2026-05-01

- diagnostics: scope `sanitizeState()` per voice type. The 1.20.10 instrumentation revealed each voice instance was firing a fixed boot-noise count (tanpura 31, fm 36, air 37, amp 21, etc.) on cross-voice prototype state that the constructor doesn't initialize — none of it touched by audio processing, all clamped to 0 once and silent forever after. Refactored `sanitizeState()` into a `switch (voiceType)` dispatcher that calls per-voice `_sanitizeTanpura/Reed/Air/Piano/Fm/Amp/Metal` methods touching only that voice's own state fields. NOISE has no feedback state. Halfband oversamplers (jawHb / ampHb / metalHb) scoped to their owning voices. Console is now silent under normal play; any nan-diag fire is a real audio-processing event worth investigating.

## 1.20.10 — 2026-05-01

- diagnostics: voice worklet `sanitizeState()` now counts non-finite clamps per state field and posts a throttled `nan-diag` message back to the main thread; surfaced in the console as `[mdrone:nan-diag]`. Reveals whether the NaN clamp ever fires in real use and names the voice / state field so the underlying instability can be fixed at the source.

## 1.20.9 — 2026-05-01

- stage-hardening: relax CI underrun budget to 2, document schedule drift (836da05)
- docs: stage-hardening — flake-vs-real triage and artifact-reading guide (718d5d5)
- README: document stage hardening, segmented recording, preset cert (98f089a)
- stage readiness: LIVE SAFE pill, cert listen-gate, segmented recording (4884460)
- Add stage-hardening browser burn-in checks (b61389a)
- about: rewrite around emergent melody concept (380e401)
- worker: add README documenting routes, deploy, and diagnostics (a10932e)

## 1.20.8 — 2026-04-29

- Revert "1.20.8 — intro tour: drop redundant WEATHER step" (1951bc1)
- intro tour: drop redundant WEATHER step (5618d5e)
- ARRIVE: inline targeted callouts + active-target glow (e8ca413)
- recording polish v1: REC WAV, auto-HOLD, named files (e93dfdb)
- ARRIVE: gesture-driven SHAPE → WEATHER → TONIC (2270989)
- arrival pool: add Sub Chamber + Microtone Wall (835f2c7)

## 1.20.7 — 2026-04-29

- recording polish v1: REC WAV, auto-HOLD, named files (e93dfdb)
- ARRIVE: gesture-driven SHAPE → WEATHER → TONIC (2270989)
- arrival pool: add Sub Chamber + Microtone Wall (835f2c7)

## 1.20.6 — 2026-04-29

- ARRIVE: gesture-driven SHAPE → WEATHER → TONIC (2270989)
- arrival pool: add Sub Chamber + Microtone Wall (835f2c7)

## 1.20.5 — 2026-04-29

- arrival pool: add Sub Chamber + Microtone Wall (835f2c7)

## 1.20.4 — 2026-04-29

_No user-visible changes._

## 1.20.3 — 2026-04-29

- ui: positioning — recordable, not shareable (9fc6f65)
- ui: remove beta badge from in-app header (3411798)
- ui: drop "beta" from StartGate first screen, surface in About colophon (49ed7f9)
- worker: instrument OG/card paths with SLOW_OG warning (15fa40e)
- ui: demote Beta badge — quieter status, stronger arrival (cba5339)
- a11y: dialog semantics, HOLD/LIVE SAFE state, WEATHER keyboard (7fa385d)

## 1.20.2 — 2026-04-29

_No user-visible changes._

## 1.20.1 — 2026-04-28

- fix: preset-change duck must fire when adaptive low-power is engaged (53d60b8)

## 1.20.0 — 2026-04-28

- fx-chain reorder: master-bus duck on serial rewire (50f7f5a)
- audio diagnostics: Copy Audio Report + window devtool (4f356ab)
- LIVE SAFE mode + preset-certification devtool (4ded937)
- adaptive stability engine + persistence-boundary hardening (065629a)
- adaptive stability: persistence boundary + progressive Stage 3 (5e13b75)
- feat: adaptive stability engine — staged auto-mitigation under audio load (87338a5)
- fix sub-chamber long tail + FxBar parallel-send display (2c00ee4)
- chore: gitignore public/version.json — generated build artifact (52c6c21)
- chore: untrack misc/scripts/ — superseded by npm run release + deploy.yml (f63be75)
- docs: badges above the fold + fix CI badge URL (d881517)

## 1.19.3 — 2026-04-28

- adaptive stability: persistence boundary + progressive Stage 3 (5e13b75)
- feat: adaptive stability engine — staged auto-mitigation under audio load (87338a5)
- fix sub-chamber long tail + FxBar parallel-send display (2c00ee4)
- chore: gitignore public/version.json — generated build artifact (52c6c21)
- chore: untrack misc/scripts/ — superseded by npm run release + deploy.yml (f63be75)
- docs: badges above the fold + fix CI badge URL (d881517)

## 1.19.1 — 2026-04-27

- seo: route crawlers to about.html via User-Agent (fix Googlebot path) (7587362)
- chore: add canonical AGPL-3.0 LICENSE text (1d53403)

## 1.19.0 — 2026-04-27

- chore: stamp public/version.json → 1.18.23 (c4d466e)
- audit: add per-preset click detection to preset audit (61019cf)
- audit: refresh fingerprint baseline metadata at 1.18.23 (055dee3)
- mobile-ux: dvh drawer, 44px touch targets, main-view wake-lock (19e2e1e)
- perf+a11y: lazy MeditateView/VisualizerPreview + Lighthouse fixes (f7c9971)
- a11y: first-pass audit fixes — aria labels, canvas roles, reduced-motion (21d2c53)
- docs: document tag-gated release flow in README (0dd1857)
- ci: add tag-triggered deploy + release script + CI badge (f5c25dc)
- harden: top-level ErrorBoundary + negative-path codec tests (350ba40)
- feat: adaptive MEDITATE fps + low-power mode toggle (dfd6ea6)
- perf: weak-hardware hardening (tanpura allocs, denormal sweep, browser-compat guards) (6ab6909)
- perf: harden engine for weak hardware and older browsers (2bd5a44)
- fix: duck master bus on preset change to mask swap-domain clicks (b6fe1b5)
- docs: rewrite README — drop deprecated 'three views', refresh counts (1e6e857)
- fix: refresh stale fx tests for freezeMode + halo additions (783a8d4)
- drop IR-loaded console.info noise (plate + cathedral) (829932b)
- fix: FX modal AMOUNT now scales the effect, not the chain (0eeef3e)
- fix: HALO survives RND / preset load (audio on, UI off desync) (5cdf58b)
- Ableton-style MIDI learn, mobile header rework, settings cleanup (931eb1a)
- HALO partial-bloom FX + INFINITE FREEZE mode (039eabd)
- preset change: kill click from parallel hall/cistern IR swap (eb3dd72)
- preset change: kill click from FDN reverb worklet swap (8d0c8df)
- BETA badge follows wordmark vibration + glow; calmer max amp (a260c7e)
- drop .header-holding wordmark dim that was overriding JS (e923474)
- wordmark: full-bright while playing, lightly dimmed when silent (496ff67)
- wordmark: dimmer at silence, crisp when playing (b7e90cc)
- wordmark glow inverts with sound + vibrates (8e9b0da)
- wordmark glow honours palette, narrower α range (284b840)
- drop marconi-weightless and ritual-tanpura-shruti presets (f63af83)
- Guard comb feedback toggle during retune flush (a0af014)
- ROOM cap 0.7 → 0.85 (audibly thin at 0.7) (0be415c)
- peak-safety + comb retune flush (audit revisions) (ffa8f19)
- bump version.json (missed in 61e444c) (4c2a6f7)
- preset selected halo eased back to 12px @ 33% (was 8px @ 32%) (61e444c)
- ui: hardware character — less SaaS pill, less glossy preset (f8f18ff)
- instrument-core warmth pass + clean screenshot (ba7baa7)
- ui: amber-as-status palette refine + hierarchy nudges (589925c)
- docs: trim verbose visualizer detail from README MEDITATE section (973db0b)
- docs: README + HelpModal for inline MEDITATE tile + 25 visualizers (30aacb4)
- meditate inline preview + visualizer palette unification (a95e5e9)
- header: MEDITATE toggle off/on states distinct + lit-when-on (0dfedc9)
- visualizers: unified mdrone parchment/ember palette + tape decay rework (3b56625)
- meditate: inline preview + reorganized header + visualizer iteration (45822fb)
- ui: scene controls in playing-preset header — ATTUNE rename + lit/dim states (3398cb9)
- tanpura: drop intrinsic level — source-side equalize vs reed/amp/etc (c64f10d)
- preset: ritual-room — reed-led balance (tanpura 1.0 → 0.3) (bc7a634)
- masterbus: enable 2× oversampling on drive WaveShaper (ce955c3)
- tanpura: soft-knee bridge projection — kill HF alias smeared by reverb (ebe8109)
- Refresh about page demo clips (acc5cdf)
- tanpura: trim post-sum 0.26 → 0.22 — drive headroom for peak voices (a31efac)
- docs: fix oversampling list — add REED, drop master DRIVE (2a192d5)
- tanpura: trim post-sum 0.3 → 0.26 — restore headroom regression (f1b48de)
- reed: oversample source-level tanh — kill aliased "crispy" hash (c51bee6)
- audit: voice-level budget + air-macro factor + SUB effect modelled (3535dd0)
- tests: spectral fingerprint regression + 16-voice full-engine integration (7771b71)
- audit feedback loop: tanpura DC blocker + FX rendering in audit + two retunes (f25ae0c)
- audit: offline preset render+measure tool (LUFS, peak, RMS, DC, bands, L/R corr) (edfac79)
- presets: targeted retune (sub-chamber, high-shimmer) + arrival-pool curation (2cbb034)
- tests: add cross-voice hot-stack stability test (ecd13ed)
- tests: extract long-hold helper, add noise / quiet-floor / sub-audio safety tests (ce4a239)
- presets: targeted retune after tanpura/amp/metal DSP upgrades (77353be)
- metal: measured-inspired modal doublets with mode-dependent decay (5191b74)
- amp: tighter cab voicing — higher-Q body, focused presence, 2-stage LP; bump 1.17.0 (125fa4d)
- tanpura: envelope-driven jawari bridge + sympathetic string coupling (16ec98a)
- tests: add noise voice to dsp-smoke voice coverage (8759dd2)
- visualizers: drop unused embToHsl helper (65cca8f)
- visualizers: remove SPECTRAL AURORA; bump 1.16.1 (35a057d)
- footer: add About link to /about.html (80a71a8)
- updated demo in about.html (738ca11)
- docs: README + HelpModal cover ROOM, COLOR, MUD, drift, plate IR, loudness RND (776bf24)
- mud trim: bump cut from -1.5 dB Q=1.5 to -3.5 dB Q=1.0 for audible toggle (49a885d)
- fxchain: swap algorithmic plate for EMT 140 IR; mixer: MUD on/off (f6f334c)
- Merge sound-quality-pass-2: pro-grade DSP polish + UI (ea944a1)
- public/irs: stage real EMT 140 plate IR (Greg Hopkins, CC-BY) (a354f93)
- sound-quality polish: phase jitter, mud trim, loudness-aware RND (cf713d1)
- masterbus: ROOM slider=1 now maps to unity (was 0.7) (d8575d8)
- masterbus: drop setRoomAmount trace log — slider wiring verified end-to-end (20c1360)
- diag: trace setRoomAmount calls so slider-vs-console parity is visible (8170bb2)
- masterbus: drop room diagnostics now that the sub-chain rebuild is verified (9ba207d)
- masterbus: rebuild entire room sub-chain (gain+convolver) on IR load (78d3660)
- masterbus: re-add testRoomStandalone impl (fixes test build after parallel-swap commit) (74dfd8b)
- masterbus: wire fresh convolver in parallel before disconnecting old (19f776f)
- diag: re-add testRoomDirect to verify live convolver output (f654300)
- masterbus: drop room/color diagnostic helpers now that ROOM is verified working (dbe0ab4)
- masterbus: replace ConvolverNode on IR load instead of mutating .buffer (977cdff)
- masterbus: route room convolver directly to outputTrim (c94fce6)
- diag: __engine.testRoomStandalone() builds fresh osc→convolver→destination chain (89b8646)
- diag: __engine.testRoomDirect() taps convolver to destination (444eb8c)
- diag: __engine.diagnoseRoom() dumps room/sat/exciter live state (25557d3)
- layout: expose __engine on window for room/color debugging (567535d)
- masterbus: bump ROOM send to -3 dB and log IR load result (985b378)
- mixer: ROOM + COLOR strips, real cathedral IR for the convolver (917ef5d)
- sound-quality pass 2 (cont.): FM anti-alias + parallel saturation + air-band exciter (eef6d0b)
- sound-quality pass 2: drift LFOs, per-voice pan, bass-mono, look-ahead limiter, master room (88e3f73)
- sound-quality pass (43978b1)
- fix silent FREEZE on preset apply (f284797)
- presets: 9 additions covering function-first + gap areas, 2 reworks (6febd8a)
- Fix tanpura demo naming (202907b)
- arrival presets: breathe like GOOD DRONE + ✦ marker + RND pips (4689eff)
- loop bounce: add stop button to cancel in-progress capture (8fc23c5)
- Add about page audio demos (24f38cf)
- visualizers: curate to 30 + make resonantBody richer (232862e)
- visualizers: curate to 30 + make resonantBody richer (c12fdb8)
- visualizers: cut inkBloom, halftone, color feedbackTunnel (→36 scenes) (bc66fb8)
- curate visualizer set (−6 +4 = 39) (57c9ace)
- visualizers: 7 new drone-native scenes + petroglyphs + reactive rewrites (43b4f02)
- visualizers: drop unused showNotification import and ensureDh helper (e166f7a)
- chore: bump version to 1.15.0 (222936b)
- session.ts: finalize halftoneClassic + feedbackTunnelBW allowlist entries (2c22edf)
- Complete halftoneClassic + feedbackTunnelBW registration (bc1007b)
- Add FEEDBACK TUNNEL BW to session allowlist + restore HALFTONE classic (8c33375)
- Add FEEDBACK TUNNEL · B&W (372faf4)
- Visualizers: move FLOW FIELD + IRON FILINGS after CRYSTAL LATTICE in GEOMETRIC (3287b33)
- Visualizers: move FLOW FIELD next to IRON FILINGS (86a9eb4)
- Sigil bloom: black & white, ink-sumi palette, peak sparks (1b05770)
- Iron filings: remove visible pole dots (d1cfb65)
- Illuminated / mirror glyphs: 24 rune shapes (was 12) (5ed9614)
- Iron filings: second orbiting pole, per-filament variation, peak shock (4071982)
- Visualizers: reorder each group by palette + type (42fd838)
- Cymatics: raise buffer resolution 96x64 -> 256x160 (7ee8e1d)
- Fractal zoom fix + halftone rework (261f196)
- Illuminated glyphs: multi-pitch stamps, peak bursts, halos, sparks (f06527e)
- Pitch beats: rotation, breathing rings, lobes, sweeps, shockwave (d8bcd59)
- Visualizers: toss HALO & RAYS BW and LIQUID LIGHT (3cdc254)
- Crystal lattice: cleavage, specular glints, growth veins, peak sparkle (d9a6a4e)
- Visualizers: remove 4, add 2, rework 4 (a7cb794)
- Visualizers: B&W palette for 5, toss ASH TRAIL (7133c28)
- Flow field: black & white ink strokes, denser, more trail (4fb26ff)
- Smoke plume: more smoke, gray incense palette (4863706)
- Scrying mirror: bigger stains, longer persistence, audio-gated spawn (84dd41f)
- Tape decay + dream house + smoke plume polish (27544ee)
- Phase mirror: black & white palette (2def6c6)
- Scrying mirror: Rorschach palette, persistent ink, no seam (4acda1a)
- Visualizers: remove 3, rework 10, add PHASE MIRROR (79950ee)
- Sand mandala: progressive outward growth + tiers + live bindu (8cea91c)
- Visualizers: drop PITCH HARMONICS, integrate 3 stray + add 10 new (fbab939)
- About rewrite + visualizer overhaul (a26f02a)
- bump-version: align with package.json-only source of truth (0eb3300)
- About: three primer variants (narrative, FAQ, hybrid) for review (a4b6df6)
- Fix release audit findings (3539f83)
- chore: bump version to 1.14.0 (d6f5f66)
- Copy: drop "serious" from tagline across splash, About, README (3cea8ee)
- README + About polish: drop crawler list, stronger button glow (33e5dd4)
- About: readable glossary, drop em-dashes, pulsing Open button (c920db8)
- About: refresh for current features, drop duplicate rubric/CTA (322fa3c)
- StartGate: rounded pills + refresh copy (shareable / open-source) (e562d32)
- Help: three-tab layout (Play · Reference · Concepts) (4a0816e)
- chore: bump version to 1.13.8 (375471f)
- Onboarding: 5 pill-offer tutorials + header help button (3a61a14)
- Hide Welcome from selection + ship icons for 3 tuning variants (fc7d50d)
- chore: bump version to 1.13.7 (da1811f)
- Complete README + Help: document new features, cut redundancy (2aad2db)
- chore: bump version to 1.13.6 (fcad2e0)
- Arrival experience: Welcome preset + first-launch guidance (14284f3)
- Unify top-level positioning around the canonical line (fbcf40b)
- chore: bump version to 1.13.5 (2e75c5f)
- Arrival-quality preset pool for Start New and first-3 RND (0f1eef1)
- chore: bump version to 1.13.4 (337b90f)
- Move "Good drone" to the scene-actions area, next to MUTATE (10d7fa6)
- fix: source APP_VERSION from package.json via vite define (d7ed9e9)
- chore: bump version to 1.13.3 (673e457)
- Add "Good drone" button — sample a curated tuning + subtle detune (4c57534)
- Make custom tunings portable through share URLs (643a730)
- Auto-open DETUNE panel on active offsets, transiently (a0659c6)
- Wire new tunings into curated presets + tuning-showcase variants (977ff19)
- Portal DropdownSelect popup to body with fixed positioning (8b975b0)
- Add 16 curated tunings — canon, concept, and house (b4c9424)
- Add NOISE voice to nww-soliloquy, merzbient, liles-closed-doors (82d16d3)
- fix: reset LFO 2 flicker when switching away from PULSE presets (fcbd4e6)
- mdrone screenshot new (835b901)
- tests fix (8b52942)
- Split presets and meditate view into separate build chunks (699f839)
- chore: bump version to 1.13.1 (3163999)
- Sharpen instrument-forward copy across app and site (458bde1)
- chore: bump version to 1.13.0 (a991cdd)
- Add NOISE voice with color control (fe85cd0)
- loop bounce: seamless-loop WAV export with RIFF smpl loop points (034dee2)
- mobile: move tonic+octave picker above SHAPE instead of bottom-pinned (3b14b10)
- mobile: focused ergonomics pass for phones + PWA home-screen launch (51cae15)
- pwa: installable manifest, hand-written service worker, media session (81ab061)
- share cards: rework tarot, add talisman, rename fractal → tessera — 1.12.4 → 1.12.5 (01c8c01)
- docs(privacy-modal): add matching feature-events bullet (missed in c7b45c7) (335ff12)
- docs: disclose anonymous feature events in README + PrivacyModal (c7b45c7)
- analytics: add 12 deduped GoatCounter events + bump 1.12.2 → 1.12.3 (f10eed4)
- meditate(ash): zoom further out — 85% base reach, up to ~120% at peak (7358fd4)
- meditate(waveform): aggressive motion-blur fade to prevent pop-out accumulation (019ede5)
- meditate: dt-scaled WAVEFORM RING fade + ash trail zooms further (2398176)
- meditate: setInterval fallback keeps pop-out at 30 fps (ff8d197)
- meditate(ash): larger reach + full spectral reactivity (ed75217)
- meditate: keep overlay composited while pop-out streams (0033092)
- meditate: keep pop-out responsive when fullscreen on another monitor (dc008a4)
- meditate: keep render loop alive while pop-out is open (0c70ede)
- docs: update README + HelpModal for MEDITATE rebuild; bump 1.12.1 → 1.12.2 (3ffade7)
- meditate(halo): accrete complexity over time (fb3d327)
- meditate: halo reacts to spectrum character + RND button in toolbar (76c6650)
- meditate(tape): advance tape via active-time delta, raise freshness threshold (4f7378e)
- meditate: drop ASCII/hybrid waterfalls, make fractal sound-react, and grow the breathing mandala over time (28fa3aa)
- feat(meditate): 5 new original visualizers, drop matrix-rain waterfall (75a684d)
- dsp(entrain): duck AM depth at slow rates so the drone stays primary (66947a8)
- feat(icons): redesign pulse-calm-alert to avoid ring collision (b499d00)
- feat(icons): SVG icons for the five Pulse / Studies presets (ebca5c8)
- feat(presets): Pulse / Studies — five FLICKER-driven études (36c5876)
- ui(entrain): flush-nest LFO 2 under LFO 1, clean redundant readouts (176ddfa)
- content: strip artist refs from user-facing copy + soften a few pretentious comments (ee44126)
- ui(entrain): rename panel to LFO 2 · FLICKER (internal symbols unchanged) (7ba6dd4)
- ui(entrain): keep SPREAD visible whenever the mode is dichotic/both (aa01160)
- ui(entrain): grey out rate slider in DICHOTIC-only mode (188d1cf)
- ui(entrain): align landmark ticks to the slider's thumb travel (cd10a38)
- docs + ui: complete the ENTRAIN coverage and brighten tick labels (c0bf302)
- docs: drop 'not a therapeutic feature' language from ENTRAIN copy (00d429a)
- docs: describe ENTRAIN in README + HelpModal (4b7f751)
- chore: bump 1.12.0 → 1.12.1 (ENTRAIN panel) (2bc0b9e)
- entrain: add ENTRAIN panel — second modulator, AM + dichotic, phase-locked (128a5b7)
- ui: mobile close button for MEDITATE / MIXER (a1dec45)
- cleaning (6da0d73)
- content: drop all artist suffixes from preset hints (strict cut) (67410e8)
- ui: double-click marquee to rename the session (173a248)
- content: tighten 47 preset tooltips to ~8–18 words; bump v1.11.8 → v1.12.0 (e3e48f1)
- content: reduce taste-signaling copy in about/help/presets (keep the soul) (eada5d8)
- content: remove artist names from preset attributions (b90eed2)
- content: rewrite preset hints — less pretentious, sonic-first, softened references (565cdd3)
- ui: add wrap-break before REC so it lives on its own row (82f6e25)
- ui: SHAPE scaffolding — MOTION/BODY labels + hover/focus hints (9a394c8)
- ui: move REC + preset XFADE to scene-actions row; settings cog to far right (99d5591)
- audio: formant default 0.6, WET_GAIN 1.5 — gives AMOUNT headroom (e266061)
- chore: bump v1.11.7 → v1.11.8 (5bb89ff)
- fix(ui): move mobile-mixer @media AFTER base rules so overrides win (9e9a2c8)
- ui: mobile mixer single-column rows; inline JOURNEY · MUTATE · REC (d9275b9)
- ui: mobile mixer → 4-column grid instead of squished single row (a1accfe)
- ui: shrink mixer strips on mobile so all fit without scroll (0c2fa79)
- ui: SHAPE macros → filled horizontal sliders (replace vertical faders) (26cb768)
- ui: widen mixer-layout so drawer shows all strips without scroll (83a92bb)
- ui: widen MIXER drawer to fit full mixer strip (a9a69ae)
- ui: MEDITATE → fullscreen overlay, MIXER → bottom drawer (3c145fe)
- footer: remove Try mpump / Try mloop cross-links (1239117)
- ui: split preset strip into identity/perform rows; mobile footer bar (e3cebad)
- ui: collapse disclosures — TIMBRE+FX always visible, one ADVANCED drawer (e1ab2ed)
- readme: dynamic version badge (reads package.json live) (3439c5f)
- readme: bump version badge to 1.11.7 (5402046)
- ui: SHAPE macros become vertical faders with tick marks (c2aeca0)
- ui: dim tonic Hz readout; collapse A/B snapshot to 2 buttons (2a2f3bd)
- ui: SHAPE subtitle reflects new two-tier hierarchy (2d5beb9)
- ui: reorder SHAPE macros — drivers on top, body below (9265cb6)
- migrate share worker to s.mdrone.org (ab71730)
- switch canonical domain to mdrone.org (c5f9817)
- cname updated (302c75a)
- sitemap fixed (aa523b7)
- audio: gate worklet-insert inputs when bypassed (Safari frrrr fix, v1.11.7) (edace22)
- audio: Safari hiss mitigation + reverb audibility overhaul (v1.11.5) (9444408)
- audio: revert latencyHint interactive — caused Safari frrrr regression (6fbb07d)
- audio: add ?nativetest, ?voicedirect, ?sinetest diagnostic flags (17383b8)
- audio: flush denormals in Halfband2x state (iPhone frrr hunt) (4f45d80)
- audio: add ?bypassmaster=hard — masterGain direct to destination (f36342d)
- header: BYPASS pill when ?bypassmaster=1 is active (186269c)
- audio: warmup grace for CPU warning + ?bypassmaster flag (c17c227)
- audio: latencyHint interactive + CPU warning indicator (a746c48)
- title + beta sticker (b2e3bb3)
- seo: target iPhone/iPad/desktop keywords + JSON-LD SoftwareApplication (0a22db8)
- Bump patch to 1.11.1 (10e6a6a)
- footer: tighten privacy modal layout (1a010df)
- footer: make privacy link open a modal (ccf581d)
- docs(readme): sync AI crawler blocklist with robots.txt (86e7f8a)
- added bing (e9f27a0)
- seo: add canonical, Open Graph, and Twitter Card meta tags (e1cef83)
- seo: allow indexing, expand AI crawler blocklist (632eb2b)
- fix(presets): drop unsupported parallelSends keys (shimmer, comb) (155ec26)
- Bump minor to 1.11.0 (bb2f56a)
- engine+presets: per-preset comb feedback override, tame 3 structural outliers (a7f871a)
- presets: loudness normalization 3rd pass (includes 6 new archetypes) (14fcaf9)
- presets: add material profiles for 5 of 6 new archetypes (9c754a5)
- presets: add 6 new archetypes for missing drone-music lineages (e4fe165)
- presets: loudness normalization 2nd pass (limiter-nonlinearity correction) (ca85c22)
- presets: normalize loudness across all 41 presets to -17 LUFS-S (118cc6e)
- presets: rebuild coil-time-machines as detuned analog-pad drone (de9b995)
- presets: remove orphan icon for deleted sotl-dopamine-clouds preset (700d853)
- presets: archetype-faithful refinements across 7 drone presets (73acb35)
- lint: drop setState-in-effect in ScaleEditorModal, prune useCallback deps in useSceneManager (4335ae9)
- docs: bump README version badge to 1.10.4 (00b77de)
- MeditateView: add pop-out window for second-monitor fullscreen (2936b7f)
- Bump version.json to 1.10.4 (c3e7681)
- E2E: stub share-relay to make share URL test hermetic (e6597c5)
- Create FUNDING.yml (e5f1162)
- Share: basic auth on /mddashboard (2c54133)
- Share: track share/play counters + /mddashboard (2e1b704)
- Bump patch to 1.10.4 (a997a44)
- UI polish: VU gate, share modal, morph relocation, macro hints (1c748f1)
- Share: sd.mpump.live URL shortener + offline-safe copy toggle (7f76194)
- Bump patch to 1.10.3 (2a759e3)
- Tier C #13: phase-vocoder magnitude-hold freeze (replaces loop-freeze) (ea67734)
- Tier C #11: scene-chain crossfade via silence morph (bc593e4)
- Tier C #12: limiter true-peak via 4-point Lagrange intersample detection (dd3d5b9)
- Tier B motion: slow fade, multi-timescale evolve, pitch-locked LFO (c822590)
- Master: M/S stereo width stage + scene round-trip (b69c1cb)
- FX DSP: seed granular RNG, accurate LUFS per-SR, honest shimmer/FDN labels (481b4ab)
- Microtuning: slendro distinct degrees + authored just tunings + honest WTP (a95a1b6)
- Bump patch to 1.10.2 (6c9e7d2)
- Stub isHeadphoneSafe / setHeadphoneSafe / getEffectOrder on test fake engine (5d243c8)
- Analytics off the critical boot path, silent in local/offline (8a418d6)
- Remove EXPERIMENTAL badge from splash and header (825103a)
- Scene carries tanpuraTuning and headphoneSafe (1cbd579)
- Splash + about: quieter tagline, unified between pages (3965886)
- Shared scenes now carry FX chain order (8dee494)
- Bump patch to 1.10.1 (57d6769)
- e2e: click preset-strip chevron, not the ambiguous container div (910140d)
- Cross-platform hardening: MIDI timeout, fullscreen fallback, quota, ms in WAV name (6b69bd3)
- README: bump version badge to 1.10.0 (22ef36e)
- Stop default saturation: cut level budget + drive (bd46fb8)
- Dev tool: automated preset-loudness audit (0014ff4)
- Deep Listening icon: descending sonar waves (not concentric circles) (8816749)
- Niblock Microtone Wall: distinct icon (vertical bars, not horizontal lines) (750f88f)
- Preset recat pass: fix 4 miscategorised presets (c1a3a54)
- Closed Doors preset: de-wall the processing (44679c1)
- AIR voice: redesign as pipe-flue resonator, not noise scream (47946fb)
- Halve reverb wet defaults — rebalance for additive reverbs (7e45341)
- Reverbs additive — fix hall volume drop at the source (d70aa94)
- Preset tuning pass: Disintegration noise + Low Chant vocal character (1c557cc)
- Mobile header: 3 rows — restore brand row above the controls (51fd2bf)
- Mobile header: compress to 2 rows with logo visible (fef30e1)
- Mobile: sigil restored + marquee actually full-width (f6f3bbc)
- Mobile: fix specificity so EXPERIMENTAL badge + sigil actually hide (020ce55)
- Mobile header reorg (option E practical): marquee gets its own row (d0e6ff8)
- Remove version label from header — footer already shows it (f2831cf)
- Header scene marquee is now clickable — opens the preset list (588f283)
- Mobile tonic button: pill shape (9ccbb90)
- Mobile preset strip: tighten spacing, inline chevron with picker (a1d17ec)
- Mobile tonic picker: fix CSS specificity so keyboard + octave hide (09c5d85)
- config: auto-sync APP_VERSION from package.json via vite define (3d8afbb)
- Mobile tonic picker, bump to 1.10.0 (69a58db)
- Docs refresh: visualizer library claims restored (b6e8528)
- Restore the full visualizer library (2235903)
- Mixer RESET button, remove Settings PANIC, fix CLIP LED tap point (737d899)
- Break the Settings modal into tabs (9953f8f)
- Surface silent failures via a toast tray (5ecded6)
- Ableton Link tempo sync for LFO RATE via the mpump Link Bridge (2f9dcc3)
- Performer-grade: MIDI preset recall, 24-bit WAV, light palette + docs (7d6b7e3)
- Expand MIDI CC mapping from 10 to 46 targets via a target registry (85d7861)
- Fix CLIP LED stuck-on — buffer/fftSize mismatch, byte-domain clamp (72f9663)
- Refresh README + Help for 1.9.2 feature set (07d9fff)
- chore: bump version to 1.9.2 + listening-review plan (57a49e3)
- Scene history + motion-surface clarity + share-safe custom tunings (a1fae94)
- Scale editor modal for custom tuning tables (ce40b84)
- Collapse MEDITATE to a single ethos-compliant pitch mandala (6c63602)
- Fix CLIP LED stuck-on by tapping pre-limiter peak (f64be63)
- Lazy-load HelpModal, ShareModal, FxModal to trim main bundle (b0431b7)
- Rebalance quiet presets and lift serial hall/cistern reverb levels (a62b47c)
- Preset strip layout tune + tanpura tuning picker in SHAPE (da1d669)
- P2 + P3 — motion collapse, FX reorder, keyboard-in-card, tanpura tunings, headphone-safe, LUFS-S meter, mobile cap, param docs (1b8a3c8)
- Complete per-voice split of the drone voice worklet (afcd1f6)
- chore: bump version to 1.9.1 (826f3c6)
- P1 DSP quality pass: oversampling, brickwall limiter, FDN reverb, voice split (406a355)
- DSP stability pass + minor bump to 1.9.0 (51efc6b)
- Remove legacy landing.html; gitignore stickers/ merch folder (35cda34)
- Fix shared scene links: preserve query+hash in prod root router; point SEO traffic at about.html (640739c)
- Analytics: point GoatCounter to dedicated mdrone.goatcounter.com site (55d0a28)
- Ritual redesign: sigil landing/about, StartGate, header sigil, favicon; Maqam Rast Sufi icon; bump 1.8.3 (20b93b7)
- Disintegration: restore graincloud, bump grain size 0.11→0.16 for smoother crossfades; bump 1.8.2 (b842974)
- Piano: replace presence boost with gentle HF rolloff to fix frrr on bright headphones (e02f06a)
- Piano: reduce re-excitation and strike noise to fix background frrr; bump 1.8.1 (71216dd)
- Trim to 41 presets: remove 3 redundant, retune 6, differentiate SOTL pair, restore Maqam Sufi; bump 1.8.0 (d4f3cb6)
- sort preset buttons alphabetically within each tab (7b8143c)
- retune overlapping presets to sharpen library (05334b9)
- Tanpura: 4 independent same-pitch strings with micro-detune beating; remove PLUCK UI; bump 1.7.9 (b8123d5)
- Revert tanpura to original single-buffer KS + hold mode; keep reed jitter, piano decay, metal 12 partials (6303798)
- 4-string tanpura, reed jitter, piano decay, metal 12 partials, pitch-scaled tanpura brightness (18b389b)
- Tanpura: continuous micro-excitation + hold auto-pluck to eliminate silence gaps; bump 1.7.8 (7339b3c)
- Move PLUCK to macros row; shorten pluck interval to eliminate silence gaps (74dafe6)
- Tanpura: pluck hold mode (rate=0), damping/LP tuning, stable delay length; bump 1.7.7 (cbeb8ed)
- DSP improvements: brighten tanpura, sine wavetable, thicker air, piano 14 partials, FM feedback op, seeded PRNG, preset fixes (16e4d06)
- Reduce CPU: cap Meditate to 30fps, skip RAF when hidden, shrink FFT; bump 1.7.6 (c9566b6)
- landing redirect, readme update (f55890a)
- improve mdrone about page seo and discovery setup (845ab85)
- refine mdrone landing page voice and typography (81896c3)
- mdrone screenshot updated (b8b585d)
- Fix FM preset round-trip, interruptible motion replay, livePatch recording (3c6aa23)
- Add GoatCounter anonymous page counts (shared gdamdam endpoint) (08161cd)
- Raise climate filter floor 400→800 Hz to reduce muddiness (545c892)
- Mobile header: row2=tabs+marquee+VOL+⚙, row3=HOLD+RND+↶+●+SHARE (ad3502b)
- Mobile header: compact 2-row layout below logo (bba9ff2)
- Waveform min radius 6px (cursor size) when silent; bump 1.7.4 (4e26b49)
- Fix default weather visual: flow→waveform in localStorage fallback (16e3873)
- Fix < > shortcuts: always active (not gated on ⌨), cycle ALL presets (36840e4)
- Shortcuts < > for prev/next preset; update README + HelpModal (7e97095)
- Cmd/Ctrl+. next preset, Cmd/Ctrl+, prev preset (within group) (ed4c5d3)
- Waveform default XY, remove spectrum, add waveformRing meditate viz (bb4e051)
- Two new XY visual modes: Waveform + Spectrum (e7b4c09)
- Remove freqRing, strata, waterfallBlock; matrix rain 4x faster (5bd9e91)
- Waterfall 3px/step faster scroll, cymatics pure B&W (07162f9)
- Flow field B&W, frequency ring rewrite with harmonic web (4eb323b)
- Meditate fullscreen: click=weather XY, drag=tonic, double-click=next viz (31ba263)
- Waterfall: doubled again (0.025→0.012, ~80 rows/sec, fills in ~6s) (fbf6047)
- Flow Field visualizer, faster waterfall, remove harmonograph (f00006e)
- WeatherPad: motion-blur trails, visible particles, exciting flow (5c8b7fe)
- Flow particles: brighter (base 0.15 + rms*0.45), larger (1.5-4.5px) (6cd747d)
- Shrink weather gradient glow: 70%→20% radius, 5-17%→3-8% mix, circle not ellipse (e1b3563)
- Rewrite WeatherPad: clean single-loop architecture, proper trail (dbac545)
- Remove aurora bands, fix trail glow size (proportional to cursor), drop FFT (8f4ecd3)
- Shrink weather cursor: 22px→12px, glow 20+40px→6+14px, subtler (381834d)
- Fix weather visual: use ref for mode, single rAF loop, no stacking artifacts (aae6e52)
- Remove aurora mode, reduce overall weather visual brightness (4071a04)
- Trail: radial-gradient glow halos per dot, recency-weighted size/brightness (eff9909)
- Clear particles and trail on weather visual mode switch (c371c9b)
- Fix weather canvas: transparent clear so CSS gradient shows through, no black fill (7543e81)
- Weather trail: dotted glowing dots that fade with distance (mpump style) (cd96ef2)
- Weather visual: 3 selectable styles in Settings (flow/aurora/minimal) (dda6589)
- WeatherPad: spectral aurora + flow field + cursor wake (31508ed)
- Tarot scene-mapped arcana, fractal cymatics overlay, e2e fixes (1.7.3) (c2ceb8a)
- Worker: bump to 1.7.2, add __APP_VERSION__ define for wrangler build (47b30b9)
- Bump version to 1.7.2 (acecf17)
- MORPH/EVOLVE: use Macro component (same style as DRIFT/AIR/SUB) (ec12087)
- Sigil: use same algorithm as canvas visualizer (makeSigil) (c5e8b2d)
- Sigil rewrite: geometric angular Spare style from reference (98fdc5d)
- Share modal: scene name on top, style pills inline, Spare-style sigil (a2a0bdb)
- Fix TIMBRE+EFFECTS layout: prevent overflow, enforce 4-col timbre grid (a3476f3)
- LFO label clarity, FX grid 7-col, remove nested panel from FxBar (6b3c690)
- Eliminate ADVANCED section: MORPH/EVOLVE/SUB→SHAPE, LFO→TUNING (ce59559)
- Preset strip: add tonic + octave + Hz badge (e.g. G#2 · 103.8 Hz) (df1fbb9)
- TIMBRE + EFFECTS: merged into single two-column collapsible section (848af1c)
- Preset strip: compact active-preset bar, click to expand full grid (21dd667)
- Tired Eyes: add tanpura anchor (0.5), reduce air (0.45→0.25, macro 0.78→0.6) (bb1aa82)
- Advanced instrument ideas: sympathetic coupling, speaker feedback, grain→plate (1.7.1) (327c566)
- Fix Dattorro plate stability + granular buffer wrap (1461a76)
- Formant SVG: peaks move with vowel selection and shift slider (e33cdd2)
- Rewrite formant: peaking EQ filters instead of bandpass (d0d49a0)
- Fix formant AMOUNT: now controls formant wet level, not total volume (37da63d)
- Make formant vowel changes audible: sharper Q, higher gain, dry cut (338971a)
- Formant vowel controls + version 1.7.0 (76683ce)
- FX modal audit: fix plate/hall routing, add missing controls + SVGs (5d71ee8)
- Remove shimmer sawtooth oscillator pair — shimmer is now FX-only (be2597b)
- Fix shimmer: MIX now controls both worklet and sawtooth oscillators (f0e8ceb)
- Fix shimmer controls: MIX now drives worklet param, not just wet gain (5428a48)
- Wire shimmer feedback/decay params to FxModal controls (dda2245)
- Fix shimmer self-oscillation: input-gated feedback decay (9094c1e)
- Remove artist name from Microtone Wall attribution; bump 1.6.7 (ff506c4)
- Preset retune pass + 5 new archetype presets (d9cb320)
- Bump version to 1.6.6 (c6ac97f)
- MIDI CC mapping: hardcoded defaults + learn mode (f152a9e)
- Auto-resume AudioContext after sleep/wake via visibilitychange listener (fe390a9)
- new screenshot (b2d3578)
- Fix e2e smoke test: tonic selector moved from grid to piano keyboard (923c36a)
- Retune Tired Eyes for Requiem for Dying Mothers character (6256159)
- Fix tanpura freeze: replace allpass with linear fractional delay (e6ef720)
- Glass Bell: replace shimmer with plate+hall (shimmer feedback tail lingered after voice mute) (f20993b)
- Fix glass bell timbre + weather particles gated on audio (cddef1d)
- Reed formant Q upgrade + PolyBLEP saw + preset icons (e493056)
- Sound pass: FM ratio, metal decay, tanpura fractional delay, air gusting, preset overhaul (9e5ca11)
- WeatherPad component + visual feedback (3aed54a)
- WEATHER intro hint: conditional glow on fresh start only (66b0c7d)
- StartGate logo vibration: subtle micro-tremor on the splash title (903289b)
- Startup journey: curated pool, authored copy, WEATHER intro glow (652f573)
- Replace all browser-native dialogs and selects with authored UI (b6cab63)
- Bump version to 1.6.3 (d6bd39f)
- UI hierarchy: WEATHER/SHAPE layout, header reorder, tonic piano keyboard (810aeea)
- fixed splash (f812714)
- Voice timbre upgrade: reed partials, piano soundboard, amp tubes, tanpura damping (e010204)
- Update README + HelpModal for graincloud, true sub, motion-rec opt-in (39b806c)
- Arturia-style granular features + REC-motion opt-in + preset expansion (cda66c9)
- Effects pass: graincloud, true sub, granular overhaul, modal coverage (3e2bb79)
- Preset audit fixes: random pool, slendro-bamboo tone, tonic ranges (ae0e047)
- Tame the voice-timbre upgrade: formants, shelves, air rollback (6d78938)
- Upgrade voice timbres — formants, body resonators, cabinet shaping (c04ea0a)
- Add preset icons for the five new presets (6a2ebfd)
- Add Marconi Union + two Andrew Liles presets (974fa68)
- Add Tired Eyes and Dopamine Clouds — two more Stars of the Lid facets (9ab2c20)
- Fix APP_VERSION to actually read from package.json at build time (8c9bf71)
- Bump version to 1.5.1 (8702b77)
- Split MODE panel into SCALE / MICROTONAL tabs with pitch-wheel viz (49f2dd8)
- Reduce main-thread churn during long sessions (0c493ec)
- Update package description and meta tag (f783887)
- Bump version to 1.5.0 (f04bf79)
- Stabilize long-session audio under rapid preset/layer churn (ef2bf03)
- msg interval overrides scale intervalss (8d3942b)
- Reduced the remaining long-session churn (b24a84b)
- Reduce drone rebuild overload and improve audio stability under rapid preset changes (1c57a1b)
- Improve Chrome/Windows audio stability by reducing UI hit-testing and lazy-loading reverbs (261614e)
- Update README and HelpModal for Journey, Partner, Motion Recording (5a35277)
- Add Ritual/Journey, Sympathetic Partner, and Motion Recording (861aad4)
- Microtonal: surface what's already shipped (ff385b9)
- Move MUTATE to top-right of preset panel, narrow the slider (a2774bb)
- Add URL-deterministic evolve loop + enabledChainFromSnapshot helper (c210aba)
- Move MUTATE control from header to top of preset panel (3aacfec)
- Add mutation workflow, chain validation, and seeded randomness (a4d0001)
- Dedup share-link scene normaliser between worker and client (v1.4.0) (bbb2a05)
- Fix Playwright smoke-test selectors after real-browser run (c679cb6)
- Add minimal test + CI setup (d13b56d)
- Meditate visualizer overhaul (v1.3.8) (cd3a859)
- Add tonic + octave controls to header, collapse HOLD on mobile (v1.3.7) (117a8df)
- Add .claude/ to .gitignore (e732b82)
- Bump version to 1.3.6 (3a35c72)
- Stop handlePresetNameChange from stomping generated drone names (96bc256)
- Add deterministic drone-scene name generator (96aba70)
- Hide fine-detune sliders behind a disclosure; open TIMBRE by default (19376be)
- Bump version to 1.3.5 (3c6e557)
- Band-limit tanpura pluck excitation (0227b40)
- Move TONIC above MODE on mobile preset row (v1.3.4) (68db7a9)
- Add help modal + canonicalize FX chain order (v1.3.3) (01f1d95)
- Retune voices in place for fine-tune slider updates (1ccc2a0)
- Polish mobile header row 2 + bump to 1.3.2 (055048c)
- fix npm build (77d104a)
- ftr: new version available banner (2f97d32)
- Reorganize mobile header into two explicit rows (c144604)
- fix mobile view (c6e69d3)
- added mdrone screenshot (abfbafd)
- Add interval readout for active microtuning (89d093f)
- Add minor-triad relation for darker microtonal presets (6ebdde0)
- Add fine detune offsets for active microtuned intervals (9e62396)
- all preset updated microtonal (319c550)
- V1 microtuning: tuning tables, interval relations, and resolver (43ad474)
- Progressive disclosure: collapsible TIMBRE, CONTROLS, EFFECTS, CLIMATE sections (da1bdd9)
- Route share links through sd.mpump.live worker for OG unfurl card art (9ed1bb6)
- Fix test failures + DroneView lint: update mock engine contract and stale preset assertions (8b92fee)
- v1.3.1 — preset genre tabs, piano keyboard tonic, VU meter above presets, final preset review (1415670)
- v1.3.0 — fix granular wobble, comb safety, preset polish (7c68901)
- v1.2.0 polish: QWERTY keyboard, VU mirror, marquee LED, comb safety, preset retunes (ceafc23)
- v1.2.0 — debug pass: continue-last-scene fix, header shrink, reset button, per-preset octave ranges (943e7a6)
- Phase 3 + Phase 7: parallel FX, ring mod, formant, FM voice, amp voice, piano strike, panic button (eda3518)
- Mega-update: piano voice, granular/cistern FX, microtonal scales, 12 new presets (1073690)
- Rework Terminal Airport — match the actual Eno Airports palette (92425ac)
- Preset safety audit: cap motion ranges and voice chains against resonance buildup (5982cc5)
- Update description: canonical drone-music scenes + shareable links (89feca3)
- Remove freeze from Merzbient — was looping captured audio underneath live signal (7bc17f8)
- v1.1.0 — SVG share cards + preset audit (4cac129)
- Preset sonic audit (P0–P3) and auto-start drone on load (94e1980)
- Replace pixel share card with SVG pipeline + style selector + layout reshuffle (b14e04e)
- mobile new presets layout (98353f7)
- Refine drone layout with centralized preset controls and reordered panels (f4aebe7)
- continue last scene (109dec4)
- Add preset-specific source motion for a more alive voice engine (e4cb7ad)
- Make evolve preset-aware with authored motion profiles (f60a95c)
- scene architecture split out of Layout and DroneView (1d4315b)
- Add glyph icons to preset grid buttons (85b8663)
- Complete audio engine split into voice, motion, bus, and recorder modules (b15f019)
- Refactor scene architecture and add regression tests (d9be745)
- Fix evolve state sync and preserve loaded scene names (c15bf64)
- feat: shared-link boot via SharedSceneGate with live card preview (cf875dc)
- feat(worker): sd.mpump.live scene-card unfurl + renderer parity with client (a2da56b)
- feat: scene share card with preview, 4 styles, and live canvas (7eae6bb)
- fix: keep footer at bottom on mobile (d7a30f4)
- feat: add portable scene sharing and upgrade mdrone session state (1415836)
- docs: refresh mdrone README and align footer/legal sections (6142897)
