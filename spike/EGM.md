# spike

## Overview

A paused prototype (see [HANDOFF.md](./HANDOFF.md): paused 2026-10-08 after two
exploration rounds, not consistent enough to ship) for a future "Poster" title
slide. `poster.ts` is a deterministic, rule-based generator: it draws
Swiss-style SVG art on a grid, finds the largest empty rectangle, fits the title
there, and re-rolls until the layout rules pass. `background()` draws faint art
around a keep-clear content box.

The spike is **not part of the shipped app**. Nothing in `src/`, `index.html` or
`vite.config.ts` references it, and `tsconfig.json` includes only `src`. It runs
only through the Vite dev server at `/spike/poster.html`.

## Interface

- `poster.ts` (imports `ACCENT`, `BASE`, `HUES`, `Hue`, `Step` from
  `../src/flexoki`):
  - `generate(inp: PosterInput): Poster`: art plus title placement and `meta`
    (`seed`, `stage`, `tries`, `violations`, `coverage`, `ms`).
  - `background(inp: Omit<PosterInput, 'title' | 'measure'> & { keepClear;
    opacity }): string`: an SVG string. Honors only 9 stages (halftone,
    contour, weave, cubes, tilt, rhythm, orbit, bloom, sun); others fall back
    to a random choice.
  - `rng(seed)`: xorshift32 PRNG (`next`, `int`, `pick`, `chance`); seed 0 is
    treated as 1.
  - `paletteFromTheme(theme, dark, R): PosterPalette`, `contrast(a, b)` (WCAG
    ratio for hex colors).
  - `STAGES` (12 art styles: sun, orbit, quarters, rhythm, halftone, weave,
    cubes, contour, bloom, blocks, tilt, glyph) and `STAGE_NAMES`.
  - Types `PosterInput`, `Poster`, `PosterPalette`, `Measure`.
- `poster.html`: dev-only harness. Imports `poster.ts` and `../src/fonts.ts`,
  `themes.ts` (plus a dynamic import of `THEMES` for the theme select),
  `typefaces.ts`, `flexoki.ts`; exposes `window.render`, `window.renderBg`,
  `window.stats` (seeds `1000 + i`, default theme `swiss`) and `window.STAGES`
  (the `STAGE_NAMES` array).
- `HANDOFF.md`: status, rules and findings. `samples/`: PNG contact sheets from
  rounds 1 and 2 (no contract).

## Invariants

- Output is deterministic per seed (`generate`: `rng(seed*7919 +
  attempt*104729)`; `background`: `rng(seed*31337 + attempt*7)`), with at most 24
  attempts. When all fail, `generate()` returns the last attempt with
  `meta.violations` filled in. `background()` returns a plain background (no
  art) immediately when the keep-clear box leaves no room, or after 24
  failures.
- Layout rules: R1 text box spans ≥3 columns (≥2 in portrait), starts on the
  margin or an art anchor column, and its top or bottom snaps to a row line;
  R2 title size ≥8.5% of the slide's short side; R3 art covers 12–62% of the
  slide and (box area − title area) ≤34% of the slide area; R5 ≤6% title/art overlap and title
  contrast ≥3:1. In background mode, art may overlap `keepClear` by ≤2%.
- Grid in `generate()`: landscape 8 or 12 columns × 4 or 6 rows, portrait 4 or
  6 columns × 8 or 12 rows; margins 11.5% / 9.5% of the short side.
  `background()` fixes 12 columns, 6 rows, margins 6.5% W / 9% H.
- All colors come from the Flexoki tables in `src/flexoki.ts`; changes there
  affect the spike.
- `poster.ts` touches the DOM only through the injected `measure` callback (it
  also calls `performance.now()`).

## Side Effects

- `poster.ts`: none; returns strings and objects.
- `poster.html`: appends an offscreen measuring element, awaits
  `document.fonts`, builds output with `innerHTML` on a new element and swaps it
  in with `#out.replaceChildren(el)` (title and body text are not escaped;
  acceptable only as a local dev harness), scales `#out` to 0.5 outside
  webdriver, assigns `window.*` hooks,
  listens for form input, and hides its controls under `navigator.webdriver`.
- No storage or network use.

## Verification

- No automated checks; `tsconfig.json` does not include `spike/`, so
  `npm run typecheck` does not cover it.
- Manual: `npm run dev`, then open `http://localhost:5173/spike/poster.html`.
