# src

## Overview

The whole client of Cue: a static Vite + TypeScript browser app for writing
markdown presentations. One `index.html` runs two apps: `main.ts` boots the
editor shell, or, when the URL hash starts with `#presenter`, the presenter
window (`presenter.ts`). The CodeMirror document text is the only source of
truth. Settings live in its front matter, `parser.ts` derives slides from it,
and `render.ts` lays them out as fixed 1920px-wide DOM slides scaled to fit.
Decks persist to an IndexedDB library (and to `.md` files where the File System
Access API exists) and can be shared as encrypted URL fragments.

For diagrams of the data flow, see [docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md).

## Interface

### App shell and windows

- `main.ts`: no exports. Boot (`boot()` / `bootFailed()`), `renderAll()` with a
  slide cache, debounced render / autosave / broadcast, the single `data-act`
  click dispatcher, shared-link handling (`SHARED_KEY = 'cue.shared'`),
  `downloadLibrary()`, `loadStartDeck()` (migrates the legacy draft),
  `shellHTML()`.
- `present.ts`: `class Stage`, the fullscreen audience overlay (`open(slides,
  settings, index, fullscreen)`, `close()`, `go(i, instant, silent)`,
  `update()`, `index`, `askWeb`, `isOpen`, `onChange`, `onClose`).
- `presenter.ts`: `channelName(id)`, `Msg` (`hello` | `state` | `goto` | `bye`),
  `bootPresenter()`. Second window with notes, current/next slide, timer, clock.

### Text model and editor

- `parser.ts`: `parse()`, `serializeFrontMatter`, `parseTimer`, `renderKey`;
  types `LineRole`, `Settings`, `SlideSource`, `ParsedDoc`, `Timer`, `Size`,
  `Contrast`, `Leading`, `TitleWeight`, `Align`, `Labels`, `Numerals`,
  `ColorPair`, `TypeKey`; consts `DEFAULT_SETTINGS`, `TYPE_OPTIONS`,
  `SIZE_SCALE`. Single-pass line-role parser: text → slides + settings.
- `parsed-field.ts`: `parsedField`, a CodeMirror `StateField<ParsedDoc>`. Lives in
  its own file to break the `editor.ts` ↔ `complete.ts` import cycle.
- `editor.ts`: `createEditor(parent, text, hooks)`, `EditorHooks`, `setText`,
  `getParsed`, `revealSlide`, `markOverflow(view, indices)`; re-exports
  `parsedField`. CodeMirror 6 setup with line-role decorations and keymap.
- `complete.ts`: `completion` extension (slash menu, front matter keys/values,
  `//` directives, fences, callouts, images, inline charts).
- `badges.ts`: `slideVars(index, total)`, the editor-only blue → gold slide
  colors.
- `guide.ts`: `class Guide` (`toggle()`), `GUIDE_ITEMS`, `Example`, `guideGroupsHTML`,
  `guideCode`. The Markdown guide panel; the same list feeds the slash menu.

### Markdown and rendering

- `markdown.ts`: `md` (markdown-it, `html: false`), `prepare`,
  `imgTagsToMarkdown`, `onHighlighterReady(fn)`. The dialect: KaTeX math
  (`markdown-it-texmath`), `==mark==`, footnotes, definition lists, callouts,
  sub/sup, Datatype charts, safe `<img>`.
- `render.ts`: `renderSlide`, `renderDeck`, `renderNotes`, `fit`, `activate`,
  `mount`, `mountContain`, `fillSlot`, `sectionList`, `numberSections`,
  `isAgenda`, `formatTimer`; `Layout`, `LAYOUTS`, `ASPECTS`, `SLOT_PRESETS`,
  `RenderOptions`, `ActivateOptions`, `SectionEntry`; re-exports `md`.
  Autolayout, fit-to-slide and live behavior on the presented slide.
- `highlight.ts`: `tokenize(code, lang)`, `Line`. Lezer-based `tok-*` tokens,
  loaded on demand as a separate chunk.
- `chart.ts`: `chartSVG(table, kind, width, height, label)`, `ChartKind`
  (`bar` | `line`). `// chart:` tables as SVG.
- `cycle.ts`: `cycleDiagram(steps, box, opts)`, `cycleStyle(themeId)`,
  `CycleStep`, `Box`, `CYCLE_MAX = 7`. `// layout: cycle`.
- `datatype.ts`: `DATATYPE`, `chartValues`, `chartLabel`, `withoutCharts`.
  Inline `{l:…}` `{b:…}` `{p:…}` charts drawn by the Datatype font.
- `web.ts`: `webTarget(raw)`, `webFrame(src, host, isolate)`, `WebTarget`.
  `// web:` slides: https-only URLs in a sandboxed iframe. YouTube, Vimeo, Loom,
  Figma and Google Slides links are rewritten to their embed URLs.

### Design system

- `themes.ts`: `THEMES`, `THEME_GROUPS`, `THEME_ALIASES`, `getTheme`, `themeCSS`,
  `injectThemeCSS`, `stepVars`, `labelVars`, `Theme`, `Palette`.
- `typefaces.ts`: `TYPEFACES`, `getTypeface`, `stackOf`, `Typeface`.
- `fonts.ts`: no exports; side-effect imports of the self-hosted OFL fonts.
- `flexoki.ts`: `BASE`, `HUES`, `ACCENT`, `c()`, `PATTERNS`, `getPattern`,
  `resolveColor`, `previewCSS`, `SWATCH_ROWS`, `Hue`, `Step`, `Pattern`.
- `inspector.ts`: `class Inspector` (`sync`, `showTab`, `invalidateThumbs`),
  `InspectorHost` (`update`, `setLayout`, `insert`, …), `inspectorHTML()`. The
  Design panel, with cached theme thumbnails.
- `icons.ts`: `icons`, inline SVG strings.

### Persistence and sharing

- `storage.ts`: `listDecks`, `getDeck`, `putDeck`, `deleteDeck`, `newDeckId`,
  `kvGet`, `kvSet`, `kvDel`, `persistStorage`, `supportsFS`, `class FileStore`
  (`handle`, `name`, `use`, `open`, `save`, `saveAs`, `write`, `rename`,
  `forget`, `canWriteSilently`, `legacyHandle`), `download(name, content, type)`, `Deck`, `Draft`.
- `share.ts`: `encodeDeck`, `decodeDeck`, `parseShareFragment`, `compress`,
  `decompress`, `toBase64Url`, `fromBase64Url`, `linkLevel`, `linkFit`, `shareSupported`,
  `ShareError`, `SharedDeck`, `ParsedLink`, `EncodeResult`, `LengthLevel`, `FitLevel`, `LinkFit`,
  `LINK_LIMITS` (text message 918 / 1,530, email 2,000 / 8,192, link 2 M),
  `PBKDF2_ITERATIONS = 600_000`, `MAX_DECK_BYTES = 20 MB`.
- `share-ui.ts`: `class ShareDialog` (`open`, `close`, `toggle`), `ShareHost`, `shareBaseURL()`,
  `askPassword(error?)`, `showLinkError(msg)`.
- `zip.ts`: `zip(entries)`, `ZipEntry`. Stored (uncompressed) zip writer with
  CRC32 for "Download all decks".

### Declarations and assets

- `vendor.d.ts`: ambient modules for the markdown-it plugins; build-time globals
  `__APP_VERSION__` and `__APP_COMMIT__` (defined in `vite.config.ts`).
- `sample.md`: the welcome deck.
- `fonts/`: `Datatype.woff2` and its OFL license (asset folder, no contract).
- `styles/`: `slide.css` (type, grid, layouts, themes, `tok-*`) and `app.css`
  (editor chrome). Asset folder, no contract.

## Invariants

- **Text is the only deck state.** Settings live in front matter; slides are
  derived. `Inspector` writes only through `host.update`, `host.setLayout` and
  `host.insert` (all edits to the text) and redraws from the text.
- `parsedField` re-parses only when `tr.docChanged`. Read the parse with
  `getParsed(view)`; do not call `parse()` a second time for the same text.
- The slide cache key is `JSON.stringify([renderKey(s), title, settings,
  sections])`. Anything that affects rendering must be in that key, or the cache
  must be cleared (as on highlighter-ready and fonts `loadingdone`). The
  Design panel keeps a second cache of theme thumbnails keyed on
  `[renderKey, aspect, short, deckTitle, sections]`; `invalidateThumbs()`
  clears it on highlighter-ready and on fonts `loadingdone`, like the main
  cache.
- Agenda slides render after the others because they read `sectionList()` of
  the non-agenda slides.
- Slides are laid out at a fixed 1920px logical width and scaled with CSS
  transforms. Chart and cycle geometry is in slide pixels.
- Only the presented slide runs live behavior (timers, count-ups, web views)
  via `activate()`, and its returned stop function must be called. Every other
  copy shows the still end state.
- IndexedDB `cue` is at version 2 with stores `kv` and `decks` (keyPath `id`).
  Add a store only by bumping the version in `onupgradeneeded`. Deck records are
  unversioned: add optional fields only, never rename or remove one.
- Storage helpers swallow errors so editing works in private mode (`kvGet` →
  `undefined`, `listDecks` → `[]`, `putDeck` → `false`). Callers must check
  `putDeck`'s boolean.
- A deck opened from a share link (`sharedMode`) lives only in sessionStorage
  (`cue.shared`) and is never autosaved until the user keeps a copy.
- Share fragments (`#v1k.key.data`, `#v1p.salt.data`) bind the format tag as
  AES-GCM additional data. The v1k key is 32 bytes, the v1p salt 16 bytes, and
  decompression is capped at `MAX_DECK_BYTES`.
- markdown-it runs with `html: false` because share links carry other people's
  markdown. Interpolated strings must be escaped.
- Web slides from shared decks ask before loading (`stage.askWeb = sharedMode`),
  and the presenter window never loads them (`activate(…, { web: 'off' })`).
  Same-origin pages are framed without `allow-same-origin`.
- Each editor tab makes a fresh presenter channel id (`#presenter&ch=<id>`,
  `^[\w-]{1,64}$`, else `default`). This separates tabs; it is not a security
  boundary.
- UI commands go through `data-act` attributes and one click listener in
  `main.ts`.

## Side Effects

- **DOM:** `main.ts` replaces `#app` with `shellHTML()` and mounts slide clones
  in strip, preview and overview (with a `ResizeObserver`). `main.ts` and `presenter.ts` set
  `document.title`.
- **Theme CSS:** `main.ts` calls `injectThemeCSS()` (from `themes.ts`) at
  module load to add the theme stylesheet.
- **IndexedDB:** `storage.ts` reads and writes `kv` (`current-deck`, legacy
  `draft` / `draft-previous` / `handle`) and `decks`. Autosave runs on a 600ms
  debounce and flushes immediately on `visibilitychange` to hidden. `navigator.storage.persist()` is requested after the first
  successful save.
- **File System Access:** `showOpenFilePicker`, `showSaveFilePicker`,
  `queryPermission` / `requestPermission`, `createWritable` and `handle.move()`
  (rename) in `FileStore`; handles are stored in
  deck records. Fallback: hidden file input and `download()` via object URLs.
- **Web Storage:** localStorage `cue.inspectorTab`, `cue.notesSize`;
  sessionStorage `cue.shared`.
- **BroadcastChannel** `cue-presenter:<id>`: the editor posts `state` (300ms
  debounce, or immediately in reply to `hello`), `goto` and `bye`; the presenter posts `hello` and `goto`.
- **Windows and URL:** `window.open` of the presenter popup; reading
  `location.hash`; `history.replaceState` to clear a share fragment; reload when the
  hash changes to a new or damaged share fragment; `beforeunload` prompt; `pagehide` handling.
- **Browser APIs:** fullscreen (`present.ts`), clipboard write (`share-ui.ts`),
  `window.print()`, Web Crypto (PBKDF2-SHA-256, AES-GCM, `getRandomValues`,
  `randomUUID`), `CompressionStream` / `DecompressionStream` (`deflate-raw`).
- **Network:** no `fetch()`. `highlight.ts` is a dynamic import. Web slides load
  external https pages in sandboxed iframes (`no-referrer`, or `strict-origin`
  for youtube-nocookie.com).
- **Timers:** render 90ms, broadcast 300ms, autosave 600ms, toasts, `activate()`
  intervals and rAF loops, presenter clock, share-link regeneration debounce.

## Verification

- Run: `npm run typecheck`
- Run: `npm run build && npm run smoke` (see [scripts/EGM.md](../scripts/EGM.md))
