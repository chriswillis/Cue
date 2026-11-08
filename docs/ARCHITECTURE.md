# How Cue works

Cue is a static web app: TypeScript and CSS, built by Vite, with no server. Everything happens in the browser. Your text is the single source of truth: slides, settings and layout are all derived from the markdown in the editor.

## Words used here

- **Deck:** one markdown document and the slides it makes. The **deck library** is the IndexedDB store of decks (menu → Recent).
- **Front matter:** the `---` block at the top of the text that holds the deck's settings (theme, fonts, colors, aspect…).
- **Line role:** what the parser decides each line is: `frontmatter`, `separator` (`---`), `heading`, `visible` (tab-indented), `image`, `code` (inside a fence), `note` (everything else: speaker notes), `comment` (`//`, which also carries directives), or `blank`.
- **Directive:** a `//` comment the parser reads, like `// layout: cycle` or `// timer: 5:00`.
- **Section slide:** a slide with the `section` layout, i.e. a smaller heading alone. A **break** is a section slide with a timer. **Kicker:** a small heading above a bigger one.
- **Editor:** the CodeMirror pane (`editor.ts`). **Strip:** the column of thumbnails beside it. **Preview:** the big copy of the current slide. **Overview:** the grid of every slide (the "slides" view). The three views are write, split and slides (⌘⌥1/2/3).
- **Stage:** fullscreen Present mode (`present.ts`, ⌘↵). The README calls it Present. **Presenter window:** the second window with notes, next slide and timer (`presenter.ts`, ⌘⇧↵).
- **Design panel:** the settings sidebar (`inspector.ts`). **Markdown guide:** the panel of clickable examples (`guide.ts`).
- **Shared mode:** the state after opening a share link; nothing is saved until "Save a copy".

## The text model

Three rules decide what a slide shows, and everything downstream depends on them:

1. Headings, tab-indented lines, images, tables and fenced code go **on the slide**. Everything else is **speaker notes**.
2. `---` on its own line starts a new slide.
3. `//` lines are comments; some are directives the parser reads.

`parser.ts` turns the text into a `ParsedDoc`: the front matter as `Settings`, and one `SlideSource` per slide with its visible text, notes, directives (`layout`, `timer`, `count`, `web`, `focus`…), index and line range. The editor colors lines by role from the same parse (`parsedField`, a CodeMirror StateField), so the two never disagree.

## The big picture

```mermaid
flowchart TB
  Store[("storage.ts<br/>deck library (IndexedDB)<br/>+ .md files on disk")]
  Share["share.ts<br/>encrypted #link"]
  Editor["editor.ts<br/>CodeMirror: your markdown"]
  Inspector["inspector.ts<br/>Design panel"]
  Parser["parser.ts<br/>text → slides, line roles, settings"]
  Markdown["markdown.ts<br/>markdown-it + extensions"]
  Themes["themes.ts · typefaces.ts<br/>flexoki.ts · fonts.ts"]
  Render["render.ts<br/>slide → DOM, autolayout, fit"]
  Views["main.ts views<br/>strip · preview · overview"]
  Present["present.ts<br/>fullscreen"]
  Presenter["presenter.ts<br/>second window"]

  Store <-- "open · autosave" --> Editor
  Share <-- "link in · Share out" --> Editor
  Inspector -- "rewrites front matter" --> Editor
  Editor -- "every change" --> Parser
  Parser --> Render
  Markdown --> Render
  Themes --> Render
  Render --> Views
  Render --> Present
  Editor <-. "BroadcastChannel" .-> Presenter
```

- **One page, two apps.** `index.html` loads `main.ts`. If the URL starts with `#presenter`, it boots the presenter window; otherwise it boots the editor. Each editor tab makes up a channel id when it loads and passes it as `#presenter&ch=…`, so two Cue tabs never drive each other's presenter windows.
- **Text in, slides out.** The editor holds the markdown. The parser splits it into slides and works out which lines are on the slide. The renderer turns each slide into DOM using a theme.
- **No deck state besides the text.** Theme, fonts, colors and aspect ratio live in the front matter at the top of the text. The Design panel edits that block, so undo, save and share include settings automatically. (Two UI preferences live in `localStorage`; see "Where things are stored".)

## What happens on every keystroke

```mermaid
sequenceDiagram
  participant You
  participant Editor as editor.ts
  participant Main as main.ts
  participant Render as render.ts
  participant Store as storage.ts
  participant Pres as Presenter window

  You->>Editor: type
  Editor->>Editor: parsedField re-parses the text<br/>decorations recolor lines
  Editor->>Main: onChange(text)
  Note over Main: three debounced timers
  Main->>Render: after 90 ms: renderAll()<br/>(only changed slides re-render)
  Render-->>Main: slide nodes, fitted
  Main->>Main: update strip, preview,<br/>overview, Design panel, stage
  Main->>Store: after 600 ms: autosave<br/>(library; the .md file too once it's writable)
  Main->>Pres: after 300 ms: postMessage(state)
```

### The render cache

`main.ts` and `inspector.ts` each keep a `Map` from a key to a rendered slide node. The key (`keyFor` in `main.ts`) is `renderKey(slide)` from `parser.ts`, which serialises every input that changes a slide's DOM (its text, directives, index), plus the deck title, the settings, and for agendas the section list. A slide whose key is unchanged is reused; so typing on slide 7 re-renders slide 7 only, and changing a setting changes every key. **Anything that affects the output but isn't in the key won't re-render when it changes**, which is why the "Add a slide directive" recipe says to add it to `renderKey()`. The cache is cleared wholesale when the syntax highlighter chunk arrives (`onHighlighterReady`).

What "only changed slides re-render" covers is `renderSlide()`. The DOM work after it isn't incremental: the strip and overview rebuild every thumbnail (a clone and a `ResizeObserver` each), the Stage re-mounts and re-activates its current slide, and the presenter window re-renders the whole deck with no cache on every `state` message. See "Known risks".

**Two render entry points.** `render.ts` exports `renderSlide(slide, opts)` and `renderDeck(slides, opts)`, the uncached way to render everything (the presenter window, print, theme previews). `main.ts` has `renderAll()`, the cached loop behind the editor views. Both render agendas last, with `opts.sections` from `sectionList()`.

## From markdown to a slide

```mermaid
flowchart TD
  A["Slide text<br/>(visible lines only)"] --> B["markdown.ts<br/>md.render(prepare(text))"]
  B --> C["toBlocks()<br/>headings · images · text"]
  C --> D["extractLabels()<br/>kickers · ###### footnotes"]
  D --> E["analyze()<br/>title · subtitle · sections · images"]
  E --> F{"chooseLayout()<br/>or // layout: hint"}
  F --> G["Build DOM<br/>section.slide.theme-x.layout-y"]
  G --> H["applyLook()<br/>colors, fonts, size → CSS variables"]
  H --> I["fit()<br/>figures, code, step type down,<br/>grow sparse slides, hang punctuation"]
  I --> J["mount() scales the 1920 px slide<br/>to any frame with a CSS transform"]
```

Every slide is laid out at a fixed logical size (1920 × 1080 for 16:9) and scaled down with a CSS transform wherever it appears. Type is designed once in pixels and looks the same in thumbnails, the preview, the presenter window and fullscreen.

### Layouts

`chooseLayout()` reads the shape of the content:

| Content | Layout |
| --- | --- |
| a `#` title alone, or the first slide whatever its heading level | cover |
| a smaller heading alone (a lone 4-digit year counts) | section |
| heading + text | content |
| only short tabbed paragraphs (under 180 characters in all; `is-short` under 64) | statement |
| a tabbed `>` quote | quote |
| text + image(s) | split |
| repeated subheadings | columns (or `// layout: timeline` / `cycle`) |
| a title that is only a figure or a growth (`A → B`), with no images and little text | number |
| several images | gallery |
| one image alone | full |
| `// web: https://…` | web |
| `// layout: agenda` | agenda (the deck's section slides) |
| nothing on the slide | blank ("Empty slide" in the preview; with a timer it becomes statement) |

`LAYOUTS` in `render.ts` is the list offered by `// layout:` autocomplete and the Design panel. `web` and `blank` are left out of it on purpose: they are only ever chosen automatically.

**Agendas are made last.** They list the deck's section slides, so `renderDeck()` (and `renderAll()` in `main.ts`) first render every other slide, collect the sections with `sectionList()`, then render the agendas with `opts.sections`. An agenda's cache key includes that list, so renaming a section re-renders the agendas.

### What runs while presenting: `activate()`

Rendered slides are still: final numbers, a full timer ring, a placeholder card for a web page. That's what the preview, the strip, the overview, the theme previews and print show. When a slide is actually presented, the Stage (`present.ts`) and the presenter window (`presenter.ts`) call `activate(slide, opts)` on their copy, which returns a function that stops everything again. The options:

```ts
activate(slide, {
  start?: number,          // performance.now() when the slide was first shown, so a re-render mid-talk doesn't restart its timer
  animate?: boolean,       // play count-ups: true when the slide arrives, false when an edit re-renders it
  onDone?: () => void,     // a `// timer: … next` reached zero
  web?: 'live' | 'ask' | 'off',  // load the page, ask first (shared decks), or keep the placeholder
}): () => void             // stop everything
```

- **Timers** tick (digits four times a second; rings and bars every frame). `onDone` fires 0.6 s after a running `next` timer shows 0:00; the Stage moves on at once, the presenter window waits a further 0.9 s and only moves if nothing else did, so the deck never skips two slides.
- **Count-ups** (`// count`, `// count: roll`) play when `animate` is true.
- **Web pages** load only on the Stage (`web: 'live'`, or `'ask'` for decks from a shared link; the presenter window passes `'off'`). The frame is sandboxed, gets no referrer (YouTube gets Cue's origin only, or it won't play) and sits behind a shield so clicks and keys still move the slides; `I` lifts the shield.

`prefers-reduced-motion` turns off count-ups and the smooth ring and bar movement.

### Keys

| Where | Keys |
| --- | --- |
| Editor window (`main.ts`) | ⌘S save · ⌘⇧S save as · ⌘O open · ⌘↵ Stage · ⌘⇧↵ presenter window · ⌘P print · ⌘⌥1 / 2 / 3 write / split / slides · Esc closes the menu and the Design panel. Double-click a thumbnail, the preview or an overview card to present from that slide. |
| Editor text (`editor.ts`, `complete.ts`) | Tab / Shift-Tab indent · Enter keeps the tab (and drops a tab-only line) · `/` on an empty line opens the guide's examples · Ctrl-Space opens suggestions anywhere they apply. |
| Stage (`present.ts`) | → ↓ PageDown Space Enter n j l next · ← ↑ PageUp Backspace p k h Shift-Space previous · Home / End · Esc closes (or lowers the web shield first) · I lifts the web shield · f toggles fullscreen. Clicking the left 30% of the stage goes back, elsewhere forward. |
| Presenter window (`presenter.ts`) | Arrows, PageUp/Down, Space, Enter, Backspace, Home, End. Buttons: pause and reset the timer, A− / A+ notes size. |

Ctrl stands in for ⌘ on Windows and Linux.

## How styling is layered

```mermaid
flowchart LR
  T["themes.ts<br/>type scale, fonts, margins"] -- "themeCSS() → .theme-id { --step-1 … }" --> CSS
  L["applyLook()<br/>palette for this slide"] -- "inline --bg --fg --title --accent…" --> CSS
  CSS["styles/slide.css<br/>layouts + per-theme personality"] --> S["What you see"]
```

1. **Theme variables.** Each theme compiles to CSS custom properties on `.theme-<id>`: the type steps (`--step--1`, `--step-0` … `--step-4`, plus `--step-uniform` for Zurich's one headline size and `--step-cover`), fonts, margins, label style (`--label-case`, `--label-caps`, `--label-size`).
2. **Per-slide variables.** `applyLook()` writes colors, and any font, size or type-control overrides (`contrast`, `leading`, `weight`, `labels`, `numerals`), inline on each slide; `align` is a class (`align-center`) rather than a variable. That's how patterns that change per slide, gradients and your Design panel overrides work.
3. **slide.css** uses only variables, so one set of layout rules serves every theme. Theme quirks are added as `.theme-nothing.layout-section …` rules near the bottom, then the signature details of a few themes, then callouts, code colors, charts and timers.

Things to know when editing slide.css:

- **Resets live in `:where()`.** `:where(.slide) :where(p, ul, ol, dl, pre, blockquote) { margin: 0 }` has zero specificity, so the `.s-body > * + *` spacing rules always win. A reset like `.slide p { margin: 0 }` would silently remove the gap between paragraphs.
- **Tracking scales with size.** Headings use `letter-spacing: calc(var(--display-tracking) * var(--track-k))`, with `--track-k` from 1 (titles, figures) down to 0.2 (h5/h6), and word spacing gives back what the tracking takes.
- **Lines are 2 px or more** for anything decorative. Slides are shown scaled down (a thumbnail is about a quarter size), so 1 px textures and grids disappear.
- **`--grow`** (set by fit) multiplies the slide's base font size: body text grows, titles don't, because they're set in explicit steps.

The editor chrome (toolbar, menu, panels) is styled separately in `styles/app.css`.

## Saving and sharing

```mermaid
flowchart TD
  Edit["Edit"] --> Auto["autosave (600 ms)"]
  Auto --> Lib[("IndexedDB 'cue'<br/>decks store: one record per deck<br/>kv store: current-deck")]
  Auto -->|"Chrome/Edge, file open"| File["your .md file<br/>(File System Access API)"]
  Lib --> Recent["Menu → Recent"]
  Share["Share"] --> Enc["deflate-raw → AES-GCM-256 → base64url"]
  Enc --> Link["https://…/Cue/#v1k.key.data<br/>(or #v1p.salt.data with a password)"]
  Link -->|"recipient opens"| Shared["Shared mode:<br/>nothing saved until 'Save a copy'"]
```

- **Deck library** (`storage.ts`). Every deck is a record `{ id, name, text, createdAt, savedAt, handle? }`. `handle` is the file on disk when there is one. New decks are only saved after the first real edit (an untouched blank page or the sample deck gets no entry). `name` always carries its extension (`Untitled.md`); `deckLabel()` strips it for display. A deck named `Untitled` with no file is named after its first `#` heading until you rename it by hand; a real `.md` file is never renamed that way.
- **The file is written only when the browser lets Cue write silently** (`canWriteSilently()`: permission already granted). Until then the status says "Saved in browser · ⌘S to write file" and the library copy is ahead of the file. Safari and Firefox have no File System Access API, so Open and Save are upload and download there.
- **Download all decks** (menu, and the error page if Cue can't start). Zips every deck in the library as `.md` files (`zip.ts`, stored, no compression). It's how people keep a copy: browser storage can be cleared.
- **If Cue can't start** (`boot()` throws), `bootFailed()` in `main.ts` replaces the shell with "Cue couldn't start" and a Download all decks button that needs only the library, not the editor.

### Where things are stored

| Store | Key | Holds |
| --- | --- | --- |
| IndexedDB `cue`, store `decks` | deck id | one record per deck (above) |
| IndexedDB `cue`, store `kv` | `current-deck` | id of the last open deck |
| | `draft`, `draft-previous`, `handle` | the pre-library draft; read once on an empty library, migrated into `decks`, then deleted |
| `sessionStorage` | `cue.shared` | the deck opened from a share link, this tab only: `{ name, markdown, text }` (`markdown` is what the link carried, `text` includes edits) |
| `localStorage` | `cue.inspectorTab` | which Design panel tab was open |
| | `cue.notesSize` | the presenter window's notes size |
| the URL fragment | `#v1k.key.data` / `#v1p.salt.data` | a share link (see README, "Sharing a link"); `#presenter&ch=<id>` is the presenter window, told apart by its prefix in `main.ts` |

The presenter channel (`BroadcastChannel`, name from `channelName(id)`) carries four messages, typed as `Msg` in `presenter.ts`: `hello` (the presenter window is up), `state` (`{ text, index }`, after every edit), `goto` (`{ index }`) and `bye` (the editor tab is going away).

**Saving on the way out.** `visibilitychange` → `flushSave()` is the only pre-close save for library decks; `beforeunload` only guards unsaved edits to a shared deck. Edits in the last 600 ms before a tab closes rely on the IndexedDB write finishing during unload.
- **Share links** (`share.ts`). The deck lives in the URL fragment (after `#`), which browsers never send to a server. Raw HTML in markdown is turned off, so a shared deck can't run code.
- **After a link opens** (`main.ts`). The fragment is removed from the address bar, and the deck is kept in `sessionStorage` (this tab only, never the library) so a reload doesn't lose it. Edits to a shared deck highlight "Save a copy", and leaving the page asks first (`beforeunload`).
- **Content-Security-Policy.** Added to the built `index.html` only, by a small plugin in `vite.config.ts` (the dev server needs inline scripts). The plugin inserts it after the exact string `<meta charset="utf-8" />`; change that tag's spelling and the build silently has no CSP (the smoke test would then stop reporting CSP violations, not fail). `index.html` also sets `referrer: no-referrer`.

## Shipping it

```mermaid
flowchart LR
  Mac["Your Mac<br/>~/Documents/GitHub/Cue"] -- "commit + push<br/>(GitHub Desktop)" --> GH["github.com/chriswillis/Cue"]
  GH -- ".github/workflows/deploy.yml<br/>npm ci → build → smoke test" --> Pages["GitHub Pages"]
  Pages --> Site["https://cewillis.com/Cue/"]
```

`vite.config.ts` stamps the version (from `package.json`) and the commit into the build. They show at the bottom of the menu.

Before publishing, the workflow runs a **smoke test** (`npm run smoke`, `scripts/smoke.mjs`). It serves `dist/` under `/Cue/`, opens it in headless Chrome with an empty profile and checks that the sample deck fills the editor, the strip and the preview, and that the presenter window shows the slide. Any page error, Content-Security-Policy violation or missing file fails the deploy, so a broken build never reaches the live site. It's the only place the production CSP is exercised automatically: `npm run dev` has no CSP.

## The files

| File | What it does |
| --- | --- |
| `index.html` | The page, meta and Open Graph tags. Loads `src/main.ts`. |
| `src/main.ts` | App shell: boot, render loop, menu, views, saving, deck library, presenter sync. **Start here.** |
| `src/editor.ts` | CodeMirror setup, line roles, slide colors, badges, ⇥ marks, Tab/Enter keys. |
| `src/parser.ts` | Text → slides: which lines show, which are notes, front matter → settings. |
| `src/markdown.ts` | The markdown dialect (markdown-it with `linkify` and `typographer` on, plus highlight, sup/sub, footnotes, math, tasks, callouts, code fences, inline charts…). |
| `src/highlight.ts` | Syntax colors for code (Lezer parsers). A separate chunk, loaded the first time a fence has a language tag (any tag; unknown ones then get no colors). |
| `src/render.ts` | Slide DOM, autolayout, fit-to-slide (shrink, grow, figures, code, hanging punctuation), header/footer slots, timers, big numbers, agendas, webview placeholders, scaling, and `activate()` (what runs while presenting). |
| `src/datatype.ts` | Inline charts (`{l:…}`, `{b:…}`, `{p:…}`): the syntax, its screen reader label, and stripping charts from plain-text titles. The markdown rule is in `markdown.ts`; the Datatype font draws them (`src/fonts/`, `.s-dt` in `slide.css`). |
| `src/chart.ts` | `// chart: bar` / `line` (`column` = bar): a slide's table drawn as SVG. Needs at least 3 rows; up to 4 series; each bar carries a native `<title>` tooltip. |
| `src/cycle.ts` | `// layout: cycle`: the loop's geometry in slide pixels, drawn as SVG, with HTML labels around it. |
| `src/web.ts` | `// web:`: which addresses are allowed (https only, plus http://localhost and http://127.0.0.1 for a demo on this computer, no credentials), embed rewrites for YouTube, Vimeo, Loom, Figma and Google Slides, the sandboxed frame (same-origin pages get no `allow-same-origin`). |
| `src/vendor.d.ts` | Declares `__APP_VERSION__`, `__APP_COMMIT__` and the untyped markdown-it plugins. |
| `src/complete.ts` | Editor autocomplete: the slash menu (`/` on an empty line lists the guide's examples), front matter keys and values, `//` directives ranked by the slide at the cursor, timer words, focus steps, fence languages, callouts, image paths, inline charts. |
| `src/parsed-field.ts` | `parsedField`: the parsed deck as CodeMirror state, read by `editor.ts` (line colors) and `complete.ts` (slide-aware suggestions). |
| `src/guide.ts` | The Markdown guide panel, with examples that insert at the cursor. |
| `src/themes.ts` | Every theme as data, compiled to CSS variables. |
| `src/typefaces.ts`, `src/fonts.ts` | Bundled fonts and their best weights. |
| `src/fonts/` | Fonts that aren't on Fontsource: Datatype (inline charts) and its OFL license. |
| `src/flexoki.ts` | The Flexoki palette, color patterns and swatches. |
| `src/badges.ts` | The editor's blue → gold slide colors. |
| `src/inspector.ts` | The Design panel. |
| `src/storage.ts` | IndexedDB deck library and real files. |
| `src/zip.ts` | A tiny zip writer for "Download all decks". |
| `src/share.ts`, `src/share-ui.ts` | Encrypted share links and the Share dialog. |
| `src/present.ts` | Fullscreen Present mode. |
| `src/presenter.ts` | The presenter window (notes, next slide, timer). |
| `src/icons.ts` | Inline SVG icons. |
| `src/styles/slide.css` | How slides look: type, layouts, themes. |
| `src/styles/app.css` | How the app looks: toolbar, editor, panels, menu. |
| `src/sample.md` | The welcome deck: a product tour, one feature per slide, with notes that explain each. |
| `scripts/smoke.mjs` | The smoke test the deploy runs on the built site. |

## Recipes

**Add a menu command.** Add `<button role="menuitem" data-act="my-thing">…</button>` to the menu in `shellHTML()` (`main.ts`). Then add `case 'my-thing':` to the click handler in the "events" section.

**Add a theme.** Copy a `define({...})` block in `themes.ts` and change its id, name, group, fonts and palettes. It shows up in the Design panel automatically. Extra styling goes in `slide.css` as `.theme-yourid …`.

**Add a font.** `npm install @fontsource-variable/<name>`, import its CSS in `fonts.ts`, and add an entry in `typefaces.ts`.

**Add a layout.** Add the name to `Layout` in `render.ts`, and to `LAYOUTS` if people should be able to pick it (leave it out for layouts only chosen automatically, like `web` and `blank`). Return it from `chooseLayout()` (or pick it with `// layout: name`), style `.layout-name` in `slide.css`, and add an example to `guide.ts`.

**Add a deck setting.** Add it to `Settings` and the defaults in `parser.ts`, read and write it in `toSettings()` and `serializeFrontMatter()`, use it in `render.ts`, add a control in `inspector.ts`, and add the key (and its values) to `FM_KEYS` / `FM_VALUES` in `complete.ts`. Settings change every cache key, so no `renderKey()` change is needed.

**Add markdown syntax.** Add a markdown-it plugin or rule in `markdown.ts`, and style its output in `slide.css`. Add an example to `guide.ts` (it appears in the guide panel and the slash menu at once), and a suggestion to `complete.ts` if it has something to remember.

**Add a slide directive** (like `// timer:`). Add a regex next to `RE_LAYOUT` in `parser.ts`, store it on `SlideSource`, add it to `renderKey()` in `parser.ts` (the cache key `main.ts` and `inspector.ts` both use, or edits to it won't re-render), and use it in `renderSlide()`. If it moves while presenting, start it in `activate()`. Add it to `DIRECTIVES` in `complete.ts` (with a `fits` test if it only makes sense for some slides, so it ranks first there) and an example to `guide.ts`.

**Add a code language.** `npm install @lezer/<language>`, then add its fence names to `PARSERS` in `highlight.ts` and to `LANGS` in `complete.ts`.

**Retire a theme.** Remove its `define()` and add it to `THEME_ALIASES` in `themes.ts` with the theme and fonts that replace it, so old decks keep their look.

## Browsers

Cue is built and tested in Chromium. There is no stated floor yet (see HANDOFF, "Ideas and open threads"); these are the hard dependencies and what happens without them:

| Needs | Minimum | Without it |
| --- | --- | --- |
| `CompressionStream` / `DecompressionStream` (share links) | Chrome 80, Safari 16.4, Firefox 113 | Share shows an error |
| `BroadcastChannel` (presenter window) | Safari 15.4 | boot throws (error page) |
| `color-mix()` with `calc()` percentages (cycle colors) | Safari 16.2 | wrong colors, silently |
| File System Access API (real `.md` files, rename) | Chromium only | upload / download instead; rename shows a toast |
| `crypto.randomUUID` | has a fallback | |
| IndexedDB | everywhere, but Safari drops it after 7 days unvisited | library empty; editing still works |

## Known risks

Verified against the code on 2026-10-25 and not yet fixed. Each has an entry under "Later" in HANDOFF; this is the list to check before building near them.

- **File and library can diverge.** A file-backed deck is restored from the library, never from disk, and nothing compares the file's `lastModified` with `savedAt`. An edit made to the `.md` in another app is overwritten by Cue's next silent write; reopening a file already in the library overwrites the library's newer edits with the disk copy.
- **The Design panel rewrites the whole front matter from a fixed list of keys.** Unknown keys (user metadata, a setting from a newer build) are dropped on the first change. If `parseFrontMatter` returns null (an unparseable line, or over 40 lines) while the text still starts with `---`, a second block is inserted above the first.
- **The presenter window follows the editor cursor.** Every `state` message carries the editor's current slide and the presenter shows it; the Stage keeps its own index. Editing during a talk moves the presenter window but not the projector.
- **Edits while presenting re-mount the live slide** (a webview reloads; its shield drops) and the presenter window re-renders every slide, with `fit()`'s forced layouts, on every state message.
- **Two tabs, one deck:** last save wins; a deck deleted in one tab comes back on the other's next autosave; `current-deck` is one key for all tabs.
- **No accessibility target.** Charts, the stage counter and save status have ARIA; dialogs don't trap focus; thumbnails are labelled "Slide n" only.

## Debugging

- Run `npm run dev` and open http://localhost:5173.
- In the browser console, `__cue` is a handle to the running app: `__cue.slides`, `__cue.parsed`, `__cue.goto(3)`, `__cue.updateSettings({ theme: 'nothing' })`.
- DevTools → Application → IndexedDB → `cue` shows the deck library.
- `npm run build` runs the TypeScript checker first. If it fails, the error says which file and line.
- `npm run smoke` after a build tells you what the deploy would see. If a deploy fails on GitHub, open the run under the repo's **Actions** tab: the smoke step lists each check (`ok`, `FAIL`, `skip`) and the errors it caught.
