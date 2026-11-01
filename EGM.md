# Cue Blueprint

## System Overview

Cue is a markdown presentation editor that runs entirely in the browser:
TypeScript and CSS built by Vite into a static site, with no server. You write a
script; headings and tab-indented lines become slides, everything else becomes
speaker notes, and themes handle typography, color and grid. The editor text is
the single source of truth for every deck. It is deployed to GitHub Pages at
`https://cewillis.com/Cue/`.

This file is the EGM contract index. For product documentation see
[README.md](./README.md); for how the code fits together, with diagrams, see
[docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md); for project status and next
steps see [HANDOFF.md](./HANDOFF.md).

## Local Interface & Invariants

- `index.html`: the single page for both apps. Mounts `<div id="app">` and loads
  `/src/main.ts`. Sets `referrer: no-referrer` and Open Graph / Twitter metadata
  with absolute `https://cewillis.com/Cue/` URLs.
- `vite.config.ts`: `base: './'`, dev server on port 5173,
  `chunkSizeWarningLimit: 900`. Defines `__APP_VERSION__` (from `package.json`)
  and `__APP_COMMIT__` (first 7 chars of `GITHUB_SHA`, else
  `git rev-parse --short=7 HEAD`, else `''`). Plugin
  `cue-csp` (build only) injects the Content-Security-Policy meta tag right after
  `<meta charset>`.
- `tsconfig.json`: strict, `noEmit`, `include: ["src"]` (so `spike/` and
  `scripts/` are not type-checked).
- `package.json` scripts: `dev`, `build` (`tsc --noEmit && vite build`),
  `preview`, `typecheck`, `smoke`. There is no `test` script.
- Invariant: the CSP (`default-src 'self'`, `script-src 'self'`,
  `style-src 'self' 'unsafe-inline'`, `img-src 'self' https: data: blob:`,
  `font-src 'self' data:`, `connect-src 'self'`, `frame-src https:`,
  `object-src 'none'`, `base-uri 'none'`, `form-action 'none'`) applies to the
  built site only. Any new script origin, fetch
  target or frame source must be added there, or the smoke test fails on the CSP
  violation.
- Invariant: `base: './'` keeps the build relocatable; the site is served from
  the `/Cue/` sub-path.

## Subdirectories & System Boundaries

- src: [./src/EGM.md](./src/EGM.md) - The whole client: app shell, CodeMirror
  editor, line-role parser, markdown dialect, renderer and autolayout, themes and
  fonts, Design panel, presenter window, IndexedDB/File System Access storage,
  and encrypted share links.
- scripts: [./scripts/EGM.md](./scripts/EGM.md) - `smoke.mjs`, a post-build
  smoke test that serves `dist/` under `/Cue/` and drives headless Chrome via
  `playwright-core`.
- spike: [./spike/EGM.md](./spike/EGM.md) - Paused "Poster" title-slide
  generator prototype. Imports from `src/flexoki.ts` but is not part of the
  shipped build.

Non-code folders (no contract): `docs/` (architecture), `examples/` (sample
markdown decks), `public/` (`og.png`, sample images), `Claude outputs/` (design
sketches), `.github/workflows/deploy.yml` (CI). `dist/` and `node_modules/` are
generated and git-ignored.

## Global Invariants

- **The text is the deck.** Theme, fonts, colors, aspect and layout overrides
  live in the front matter and `//` directives of the markdown. No other deck
  state exists, so undo, save and share carry settings automatically.
- **No server.** Everything runs client-side. The app makes no `fetch()` calls;
  the only network use is loading images by URL, `// web:` pages in sandboxed
  iframes, and dynamic imports of its own chunks.
- **Shared links are untrusted input.** markdown-it runs with `html: false`,
  web slides from shared decks ask before loading, and shared decks are not
  saved until the user keeps a copy.
- **Stored data is forward-compatible.** IndexedDB `cue` (v2) deck records only
  gain optional fields; share link formats (`v1k`, `v1p`) stay decodable.
- **Smoke-test selectors are a contract.** `scripts/smoke.mjs` depends on
  `.cm-content`, `.strip-list .thumb .slide`, `.preview-frame .slide`,
  `button[data-act="presenter"]` and `.pv-current .slide`, and on the sample
  deck having at least 2 slides.
- **Licensed assets.** Colors come from Flexoki (MIT); all bundled fonts,
  including Datatype in `src/fonts/`, are SIL OFL and self-hosted.

## Global Side Effects

- Browser storage on the user's machine: IndexedDB `cue` (deck library and
  key-value store), localStorage (`cue.inspectorTab`, `cue.notesSize`),
  sessionStorage (`cue.shared`), and `.md` files via the File System Access API.
- Cross-window messaging over BroadcastChannel `cue-presenter:<id>` between the
  editor and its presenter popup.
- Deployment: on every push to `main` (or a manual `workflow_dispatch`),
  `.github/workflows/deploy.yml` runs a `build` job on Node 22 (`npm ci`,
  `npm run build`, `npm run smoke`, upload `dist/`), then a separate `deploy`
  job publishes to GitHub Pages. A failing smoke test blocks the deploy.

## System Verification

- Run: `npm run typecheck`
- Run: `npm run build && npm run smoke` (the same gate CI uses before deploy)
