# EGM Drift Report — 2026-10-31

Scope: the four contracts written by `egm-bootstrap` today (`EGM.md`,
`src/EGM.md`, `scripts/EGM.md`, `spike/EGM.md`), checked against the code by
fresh read-only reviewers. Only differences are listed. Items marked
**(fixed)** were corrected in the contracts after this report; the rest are
low-impact omissions or code findings left for review.

## EGM.md

- [MISSING] CSP list omits `font-src 'self' data:`, `object-src 'none'`,
  `base-uri 'none'`, `form-action 'none'` — vite.config.ts:30,34-36 **(fixed)**
- [MISSING] `__APP_COMMIT__` truncates `GITHUB_SHA` to 7 chars and is `''` when
  git is unavailable — vite.config.ts:9-15 **(fixed)**
- [MISSING] Deploy also runs on `workflow_dispatch`, uses Node 22, and publishes
  from a separate `deploy` job that `needs: build` —
  .github/workflows/deploy.yml:8,26,38-46 **(fixed)**

## src/EGM.md

- [WRONG] "`themes.ts` injects a theme stylesheet at module load". `themes.ts`
  only defines `injectThemeCSS()`; `main.ts` calls it at load —
  themes.ts:543, main.ts:54 **(fixed)**
- [WRONG] "`Inspector` writes only through `host.update` / `host.setLayout`".
  `InspectorHost.insert(code)` is a third write path (still text-only) —
  inspector.ts:32,315 **(fixed)**
- [MISSING] Second render cache: `Inspector` theme thumbnails keyed on
  `[renderKey, aspect, short, deckTitle, sections]`, cleared via
  `invalidateThumbs()` on highlighter-ready but **not** on fonts `loadingdone` —
  inspector.ts:280,292; main.ts:250,255-258 **(fixed; the font-load gap may be
  a code bug worth a look)**
- [MISSING] Presenter window always activates slides with `web: 'off'` —
  presenter.ts:105-111 **(fixed)**
- [MISSING] `visibilitychange` flushes pending saves immediately —
  main.ts:463-469 **(fixed)**
- [MISSING] `hashchange` also reloads on a damaged share fragment —
  main.ts:432-438 **(fixed)**
- [MISSING] Editor answers presenter `hello` with an immediate, undebounced
  `state` — main.ts:836 **(fixed)**
- [MISSING] File System Access: `handle.move(name)` in `rename()`;
  `requestPermission` in `save()` / `rename()` — storage.ts:234,281-282
  **(fixed)**
- [MISSING] Markdown dialect also uses `markdown-it-mark` and
  `markdown-it-deflist` — markdown.ts:23,25,31 **(fixed)**
- [MISSING] `web.ts` rewrites YouTube, Vimeo, Loom, Figma and Google Slides
  links to embed URLs; referrer is `strict-origin` for youtube-nocookie.com,
  `no-referrer` otherwise — web.ts:42-61,75 **(fixed)**
- [MISSING] Unlisted members: `FileStore.use`, `forget`, `handle`, `name`;
  `Stage.open`, `close`, `go`, `onClose`; `Inspector.showTab`, `sync`,
  `invalidateThumbs`; `Guide.toggle`; `ShareDialog.toggle`, `open`, `close` —
  storage.ts:180-184,~290; present.ts:23,71,94,107; inspector.ts:195,214,292;
  guide.ts:131; share-ui.ts:114,119,133 **(fixed)**

## scripts/EGM.md

- [WRONG] "Server and browser closed in `finally`". Both start before the `try`
  (server line 93, `chromium.launch` lines 97-99). If launch throws, the server
  is never closed and the script dies on an unhandled rejection instead of the
  ok/FAIL path — scripts/smoke.mjs:93-99,127,166-169 **(contract fixed; code
  finding left for review)**
- [MISSING] Checks 2 and 3 also fail on empty text — smoke.mjs:138,146-147
  **(fixed)**
- [MISSING] Escape after the presenter check, then a 1000ms wait for late
  errors — smoke.mjs:161,165 **(fixed)**
- [MISSING] stderr header counts `problems.length` including duplicates while
  the list is de-duplicated — smoke.mjs:173 (cosmetic; not fixed)

## spike/EGM.md

- [WRONG] R2 is 8.5% of the slide's **short side** (`Math.min(W, H) * 0.085`) —
  poster.ts:428 **(fixed)**
- [WRONG] R3 whitespace is (box area − title area) / slide area —
  poster.ts:433 **(fixed)**
- [WRONG] `background()` input is `Omit<PosterInput, 'title' | 'measure'> &
  { keepClear; opacity }` — poster.ts:472 **(fixed)**
- [WRONG] poster.html builds a new element and swaps it in with
  `#out.replaceChildren(el)`, not `#out.innerHTML` — poster.html:57-74
  **(fixed)**
- [MISSING] Rows (landscape 4/6, portrait 8/12) and `generate()` margins
  (11.5% / 9.5% of the short side) — poster.ts:400-402 **(fixed)**
- [MISSING] `background()` returns a plain background immediately when the
  keep-clear box leaves no room, or after 24 failures — poster.ts:484,500
  **(fixed)**
- [MISSING] `background()` honors only 9 stages; `quarters`, `blocks`,
  `glyph` fall back to random — poster.ts:485-496 **(fixed)**
- [MISSING] R1 also snaps the text block's top/bottom to a row line —
  poster.ts:435-446 **(fixed)**
- [MISSING] `rng(0)` is treated as seed 1 — poster.ts:19 **(fixed)**
- [MISSING] `window.STAGES` is `STAGE_NAMES` (array), not the record;
  `window.stats` uses seeds `1000 + i`, default theme `swiss`; dynamic import of
  `THEMES` for the theme select — poster.html:78,84,93,97,106-109 **(fixed)**
