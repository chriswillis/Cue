# scripts

## Overview

Build-time tooling. The only file, `smoke.mjs`, is a post-build smoke test: it
serves `dist/` under `/Cue/` (as GitHub Pages does) from its own local HTTP
server, opens the site in headless Chrome through `playwright-core`, runs a fixed
list of UI checks, and fails on any page error, console error, CSP violation or
failed local request.

## Interface

- `smoke.mjs`: top-level-await ES module, no exports. Run with `npm run smoke`
  (`node scripts/smoke.mjs`) after `npm run build`.
  - No CLI arguments. Optional env var `CHROME_PATH` sets the browser executable;
    otherwise Playwright launches the installed Chrome (`channel: 'chrome'`).
  - Constants: `DIST = ../dist/`, `BASE = '/Cue/'`, `TIMEOUT = 15_000` ms per
    wait, viewport 1440×900.
  - Checks, in order: page loads; editor shows the sample deck (`.cm-content`
    with non-empty text); at least 2 slides in the strip
    (`.strip-list .thumb .slide`, the first with text); preview shows a slide
    (`.preview-frame .slide`); presenter window opens
    (`button[data-act="presenter"]` → popup with `.pv-current .slide`), then
    Escape. Finally it waits 1000ms so late errors are recorded.
  - Output: `ok` / `FAIL` / `skip` per check on stdout, de-duplicated problems on
    stderr, `All good.` on success.

## Invariants

- `dist/` must already contain a built site. The script builds nothing; missing
  files surface as 404 problems.
- No dev or preview server is needed. The script binds its own server to
  `127.0.0.1` on a random free port.
- The browser context is fresh, so Cue must open the built-in sample deck, and
  that deck must have at least 2 slides.
- The checks depend on the selectors listed above. Renaming them in `src/`
  requires updating this script.
- Fail-fast: after the first recorded problem, remaining checks are skipped.
- Only requests to the local origin count. Console `Failed to load resource`
  messages are ignored because 404s are reported with their URL. CSP violations
  are turned into console errors, so they count.
- Server routing: `/` and `/Cue` redirect (302) to `/Cue/`; paths outside
  `/Cue/` → 404; paths escaping `DIST` → 403; directories serve `index.html`.

## Side Effects

- Starts an in-process Node HTTP server on loopback and launches a
  Chrome/Chromium process via Playwright (editor page plus presenter popup).
  Both are closed in `finally`, but both start *before* the `try`: if the
  browser fails to launch, the server is left open and the script exits on an
  unhandled rejection rather than the ok/FAIL path.
- Reads files from `dist/` only; writes no files.
- No external network calls from the script itself (the loaded page may make
  its own).
- Exits with code 1 when any problem was recorded, otherwise 0.

## Verification

- Run: `npm run build && npm run smoke`
