# Handoff: Cue

Read this first when you pick up the project in a new session. For how the code works, read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Status

Alpha 0.1.0, live and in daily use. Last commit on `main`: `90c86a7 Added Datatype` (2026-10-12). Everything in this file is built, committed and deployed unless this table says otherwise.

| Work | State |
| --- | --- |
| Next up, steps 1–6 (shared links, export, presenter channel, auto-name, hardening, smoke test) | committed |
| Themes, markdown and typography round (History, A) | committed |
| New slide types: timer, number, cycle, webview, agenda (History, B) | committed |
| Inline charts with Datatype (History, C) | committed |
| Doc clean-up and small code fixes of 2026-10-25 (section 10) | **edited, not committed**: Chris to review in GitHub Desktop |
| Import of a zip or several `.md` files | not started, spec in section 7 |
| Home Screen app (manifest) | not started, spec in section 7 |
| Move to `cue.cewillis.com` | not started, needs import first |

---

## 1. What Cue is

A browser app where you write a markdown script, and Cue turns it into designed slides, with good typography, color and grid, and no dragging of boxes.

- **Site:** https://cewillis.com/Cue/ (`chriswillis.github.io/Cue/` redirects there)
- **Repo:** https://github.com/chriswillis/Cue, public, branch `main`
- **Owner:** Chris Willis (cdub). Designer. Commits with **GitHub Desktop**, and is learning the code.
- **Local folder:** `~/Documents/GitHub/Cue` (it used to be called `MarkdownEditor`)

## 2. Run, build, ship

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # tsc --noEmit, then vite build → dist/
npm run smoke      # opens dist/ in headless Chrome and checks it works
```

- **Stack:** Vite **8** (rolldown), TypeScript, CodeMirror 6, markdown-it 15, KaTeX, Fontsource fonts. No framework, no server, no unit tests (see Testing below).
- **Deploy:** every push to `main` (or a manual run, `workflow_dispatch`) runs `.github/workflows/deploy.yml` (Node 22; checkout v7, setup-node v7, configure-pages v6, upload-pages-artifact v5, deploy-pages v5). It runs `npm ci`, `npm run build`, then `npm run smoke`; if the smoke test fails, nothing is published and the live site stays as it was. Pages source is set to **GitHub Actions**, HTTPS is enforced, and the custom domain comes from the account's user site.
- **Version:** `package.json` holds `version`. `vite.config.ts` injects `__APP_VERSION__` and `__APP_COMMIT__` (from `GITHUB_SHA`, or `git rev-parse` locally). They show at the bottom of the menu.
- `base: './'`, so the build works from any subfolder.

## 3. Working agreement

**For anyone**

- Chris reviews and commits in GitHub Desktop. Don't commit or push for him. At the end of a session, list which files changed.
- Before editing, check `git status` and compare the files with your last known version, because Chris sometimes edits or commits in between (for example `src/sample.md`).
- Before handing over: `tsc --noEmit`, a build and `npm run smoke`.
- Comment-only changes: compare the compiled output before and after with `esbuild --minify-whitespace`.

**Testing** (there are no unit tests)

- `npm run build` is the type check.
- **Smoke test** (`scripts/smoke.mjs`, run by the deploy): serves `dist/` under `/Cue/` like GitHub Pages, opens it in a fresh headless Chrome profile (so the sample deck loads) and fails on a page error, a CSP violation, a 404, an empty strip or preview, or a presenter window that doesn't show the slide. After the first failure it skips the rest, so a crash fails in about 15 seconds. It uses the machine's installed Chrome through `playwright-core` (no browser download); set `CHROME_PATH` to use another Chromium.
- Visual checks are ad hoc: a throwaway Playwright script against a dev server, screenshots of slides in several themes, light and dark. The "stress deck" mentioned in History is not in the repo; make one from the guide's examples when you need it.
- Chris's own `localhost:5173` can be checked in the desktop app's browser pane.

**For AI sessions in Chris's Claude desktop setup** (skip if that isn't you)

- Claude edits files directly in the connected `Cue` folder on Chris's Mac.
- The device sandbox on the Mac is linux-arm64 and can't run his `node_modules` (rolldown native binding). Build-test in a copy in the cloud container with his `package-lock.json`. The smoke test finds the container's Chromium on its own (`playwright-core` + `channel: 'chrome'`); set `CHROME_PATH` if it doesn't.

## 4. Conventions

- **The default theme is Nothing** (the theme of that name, since 2026-10-12): `DEFAULT_SETTINGS.theme` in `parser.ts` and the `getTheme()` fallback. Decks with front matter keep their theme; a deck without one opens in Nothing. Not a final decision; see section 8.
- **The sample deck is the product tour.** `src/sample.md` shows one feature per slide, and each slide's notes explain how it's done. Its voice: behind every great presentation lies a great story; Cue helps you write it, stays out of your way, and builds a design people will love and remember. Keep figures on it true (the "by the numbers" slide counts themes and layouts) and label example data as such.
- **The text is the only deck state.** Deck settings live in the front matter. `serializeFrontMatter` always writes `theme`, `appearance` and `aspect`, and the rest only when set. The Design panel edits the front matter; it never stores settings anywhere else. (Two UI preferences do live in `localStorage`: the Design panel's tab and the presenter's notes size.)
- **Flexoki for every color.** That covers themes, editor slide colors and UI accents (`src/flexoki.ts`).
  - When tinting toward a neutral, mix in **oklab**, not oklch: oklch mixing made blue tints drift green. Mixing between two hues (the editor's slide colors in `badges.ts`) is in oklch on purpose.
- **Slides are 1920 px wide** (or 1600 / 1080 depending on aspect) and scaled with transforms. `fit()` steps the type down when content overflows.
- **Writing rules:** headings, tab-indented lines, images, tables and fences go on the slide; everything else is speaker notes. `---` starts a new slide. `//` lines are comments and carry the directives listed under Layouts in section 5.
- **Copy style:** sentence case, plain and short. No "draft" jargon in the UI.
- **Security:** markdown `html: false`, because shared links carry other people's markdown. `<img>` lines are converted to markdown images instead. The built site has a Content-Security-Policy (added by `vite.config.ts`, build only, by replacing the exact string `<meta charset="utf-8" />` in `index.html`; change that tag and the CSP silently disappears) and `referrer: no-referrer`. If you add a feature that loads from another origin (fonts, fetch, workers), update the CSP or it will silently break in production but not in `npm run dev`.

## 5. Features, briefly

**Editor**

- CodeMirror with line roles and a slide-number badge on each slide.
- On-slide text is colored by the slide's place in the deck, **blue → purple → magenta → red → orange → gold** (`badges.ts`), with a faint ⇥ on tabbed lines. Notes are plain ink; comments are grey italics.
- The cursor takes the current slide's color.
- Enter keeps the tab; Enter on a line that's only a tab drops it.
- Autocomplete (`complete.ts`): front matter keys (unset ones only) and values (themes, fonts, sizes, colors as Flexoki hex or `pattern:…`, every header/footer slot), `//` directives ranked by what the slide at the cursor contains (a table lifts `chart:`, a percentage title lifts `number:`, repeated subheadings lift `focus:` and offer the step numbers), `// timer: 5:00` modifiers, fence languages, callout kinds, image paths (the samples and any image already in the deck) and `{` for an inline chart.
- **Slash menu:** `/` on an empty line lists the Markdown guide's examples, grouped as in the guide; pick one to insert it. Same list as the guide panel (`GUIDE_ITEMS`).
- A slide that doesn't fit even at the smallest type step gets an orange ring on its badge and thumbnail, and "Too much for one slide" under the preview.
- Keys: see "Keys" in ARCHITECTURE.

**Layouts**

- cover, section, content, statement, quote, split, columns, timeline, gallery, full, number, cycle, agenda, web, plus `blank` for a slide with nothing on it (chosen automatically, never offered).
- Kickers (a small heading above a bigger one) and `######` footnotes.
- Big-figure columns: when every column head is a short number. Figures never wrap; they share one size (the largest at which the widest fits), and units are set smaller (`$4.2M`).
- `fit()` steps type down until nothing overflows, and steps body text up (`--grow`, up to 1.24) on sparse content, columns and split slides. Titles keep their size.
- Slide directives: `// layout: x`, `// dark` / `light` / `invert`, `// image: contain`, `// chart: bar|line` (`column` is an alias of bar), `// timer: 5:00 [ring|bar] [next]` or `until 14:45` (also `2:45pm`, `14.45`, `5 min`/`mins`/`minutes`), `// count[: roll]` (`count: up` is the same as `count`), `// number: ring|bar`, `// web: https://…`, `// focus: 2`. Growth figures accept `→`, `->` and a few arrow lookalikes (`⟶`, `–>`, `—>`).

**Themes**

- 16 themes in 5 groups by feel: **Plain** (Swiss, Zurich, Plex), **Book** (Garamond, Editorial, Paris, Basel), **Loud** (New York, Poster, San Francisco), **Color** (LA, Tokyo, Milano), **Quiet** (Quiet, Copenhagen, Nothing).
- Vancouver and Helvetica were merged into LA and Swiss (`THEME_ALIASES` in `themes.ts`): old decks open in the survivor with the old fonts.
- Signature details in `slide.css` ("Signature moves"): Swiss (a big red number on section slides; the grid lines behind it were removed), Editorial (column rules, date at top right), Poster (top band, huge section numbers), Basel (titles on a band of ink; its rules sit in the block of `slide.css` headed with the iA Presenter-inspired themes). Editorial's dark ground is warm gray and San Francisco's is deep purple.
- **Nothing:** Hanken Grotesk 300/400, IBM Plex Mono labels, hairlines. A Red-400 accent (#D14D41) in light and dark, used for a hollow circle mark. `**bold**` is red, not heavier.
- Rejected explorations are listed in section 8 so they aren't redone.

**Design panel**

- Theme thumbnails.
- Title and body fonts (28 faces: 26 bundled, plus System and Helvetica), size S–XL, appearance (light / dark).
- Type controls, each a front matter key written only when set: `contrast`, `weight`, `leading`, `align`, `labels` (caps / small caps / plain), `numerals`.
- Colors: Flexoki swatches, patterns, or custom, set separately for light and dark.
- Three-slot header and footer with `{title} {number} {count} {date}`, and a `short:` title for `{title}`. Slots that don't fit are cut at a word.
- Aspect ratio and a per-slide layout.
- The Markdown guide (`guide.ts`): every option as a grouped example (Slides, Layouts, Data and code, Text, Slide settings) that inserts at the cursor when clicked. It shows on the Design panel's Slide tab and in its own panel (the ? button, or menu → Markdown guide). **New** opens it automatically so a blank deck starts with examples to click (not on screens 760 px or narrower, where it would cover the editor; not for Load sample deck).

**Markdown**

- All of [iA Presenter](https://ia.net/presenter)'s syntax: highlight, sup/sub, task lists, definition lists, footnotes (numbered per slide), math (KaTeX), merged table cells, table captions, `<img>`.
- Callouts (`> [!NOTE]` and the four other GitHub kinds), code with Flexoki syntax colors and line focus (` ```js {2,4} `), charts from tables, timers, image captions from the title and focal points (`photo.jpg#bottom`).
- Inline charts the size of a word: `{l:…}` sparkline, `{b:…}` bars, `{p:62}` pie (Datatype font; History, C).
- Code never shows ligatures, keeps whole lines (it shrinks to 60% before wrapping) and uses the full width; so do tables, math and charts. Text keeps an 8-column measure.
- markdown-it runs with `linkify` and `typographer` on, so straight quotes become curly (which is what the hanging-punctuation rule looks for).

**Saving**

- A deck library in IndexedDB, with **Recent** in the menu.
- Browser-only decks are named after their first `#` heading until renamed by hand. Files on disk are never renamed silently. **New** starts empty, so the editor placeholder shows.
- **Download all decks**: a zip of every library deck as `.md` (`src/zip.ts`). The same zip is offered on the error page if Cue can't start.
- Two-step delete: × turns into a red trash can, then the row fades out, with Undo.
- Real `.md` files via the File System Access API in Chromium. Cue asks for persistent storage. The file is written silently only once the browser has granted write permission; until then the status says "Saved in browser · ⌘S to write file".

**Sharing**

- Deflate, then AES-GCM-256, then base64url in the URL fragment. The key travels in the link, or you set a password (PBKDF2, 600k iterations).
- Opening a link puts the app in shared mode; nothing is saved until **Save a copy**, which keeps the deck in this browser's library under the sender's name (no file dialog, no download) and hands it to autosave. ⌘S / Save as… write a file after that, as for any deck. (Until 2026-10-26 the pill's button ran Save as…, so Chrome opened a file picker and Safari downloaded the `.md` before anything reached Recent.)
- After it opens, the fragment is removed from the address bar and the deck is kept in `sessionStorage` (`cue.shared`, this tab only) so reloads keep it, edits included. Edits highlight "Save a copy"; closing the shared deck (×) or leaving the page with edits asks first.

**Presenting**

- Stage: fullscreen Present mode (⌘↵).
- Presenter window (⌘⇧↵) with notes, next slide and a timer, synced over a BroadcastChannel. Each editor tab uses its own channel (`#presenter&ch=<id>`), so two tabs don't cross-talk.
- Print to PDF.

**App chrome**

- An ALPHA pill with a short note, a credit line and the version in the menu, and an Open Graph card (`public/og.png`).

## 6. Gotchas we hit

- **Code at module level runs before `boot()`'s first `await`.** `shellHTML()` runs synchronously, so any `const` it uses must be declared above `boot()` or inside the function. That caused a blank page once (`REPO` before initialization), and again on 2026-10-09 (`SHARED_KEY`). Anything `boot()` reads before its first `await` must be declared above the `boot()` call. Since 2026-10-25 a throw in `boot()` shows "Cue couldn't start" with a download button instead of an empty shell.
- **Safari clears site data after about 7 days without a visit.** Adding Cue to the Home Screen avoids it. The Alpha note tells people.
- **Programmatic text swaps must not count as edits.** `loadText()` sets a `loading` flag; otherwise switching decks would bump `savedAt` and reorder Recent.
- **Fit only measures `.s-inner`.** Measuring children misfires because glyphs overhang tight line heights.
- **Bodoni Moda** uses `wght.css`, not `opsz.css`; the latter gave odd spacing.
- **Rename** uses `FileSystemFileHandle.move()`, which only exists in Chromium; elsewhere it falls back to a toast.
- **Share links made on localhost only open on the same machine.** Make share links from the live site.
- **Margin resets must be `:where()`** (2026-10-11). `.slide p { margin: 0 }` outranked `.s-body > * + *`, so paragraphs, and lists or quotes after a paragraph, had no gap. The resets now have zero specificity.
- **1 px lines vanish in thumbnails.** Slides are shown at a quarter size or less, so any texture or grid needs lines of 2 px or more.
- **Hanging punctuation skips list items:** a hung quote mark collided with the bullet.
- **The parser drops the whole front matter while a line in it is half typed** (no colon yet), so `complete.ts` finds the front matter block itself.
- **Syntax colors arrive after the first render.** `highlight.ts` is a separate chunk, loaded when any fence has a language tag (even an unknown one); when it loads, `onHighlighterReady` clears the slide cache and re-renders (main window and presenter window).
- **app.css styles every `svg` as an 18 px icon** (2026-10-12). Slide SVGs must set their own `width`/`height` (`.c-svg`, `.cy-svg`, the ring meters) and `stroke: none` where they draw text, or they render as tiny stroked icons.
- **An absolutely positioned grid item measures from its grid area** (2026-10-12). `.s-timer` has `grid-column: 1 / -1`, so `right: var(--mx)` landed two margins in; `right: 0` sits on the margin.
- **YouTube embeds need a referrer** (error 153 "video player configuration error" without one). `web.ts` sends only Cue's origin (`strict-origin`) to youtube-nocookie.com and no referrer anywhere else.
- **Zurich's one headline size uses `!important`** on every heading, so a heading that isn't a title (the big number, cycle labels) needs its own `!important` override at the end of slide.css.
- **The presenter channel id is per page load, not in `sessionStorage`.** Duplicating a tab copies its sessionStorage, which would bring the cross-talk back. A reload sends `bye` (on `pagehide`), which closes the old presenter window anyway.
- **An autosave can finish after you've switched decks** (2026-10-25). `persistCurrent` awaits IndexedDB; if Recent or Open changed the deck meanwhile, the file write that follows would have gone to the new deck's file with the old text. `autosave()` now remembers the deck id and file handle it started with and stops if either changed.
- **The view tabs float over the bar** (2026-10-26). `.views` is absolutely centered, so anything in `.bar-left` that reaches the middle sits under it and can't be clicked: the "Save a copy" button was covered on a 1440 px screen. `.bar-left` now stops at `calc(50% - 104px)`; the name and status truncate, the shared pill doesn't shrink. Anything new on the left has to fit in that half.
- **Bumping the IndexedDB version with Cue open in two tabs** (2026-10-25). The second tab's connection used to block the upgrade forever and the app never booted. `db()` now closes on `versionchange` and rejects on `blocked`, so the worst case is the error page, not a hang.

## 7. Next up

Agreed with Chris on 2026-10-09, after reviewing a list of UX and security suggestions, and reordered on 2026-10-25 so that each step's prerequisite comes first.

**Done** (details in `git log` and the code): shared links hide the key and keep the deck (`clearHash`, `cue.shared`, `beforeunload`); Download all decks (`downloadLibrary` in `main.ts`, `zip.ts`); per-tab presenter channel (id per page load, see Gotchas); decks named from the first heading (browser decks only, `syncAutoName`); hardening (`referrer: no-referrer`, `textContent` in `share-ui.ts`, the build-only CSP in `vite.config.ts`); the smoke test on every deploy (`scripts/smoke.mjs`).

**Remaining, in this order**

### 7.1 Import

Data loss is Cue's biggest real risk (Safari's 7-day rule, cleared browser data, switching computers), and both steps below need a way to move decks. Export exists; import doesn't. Spec:

- **Menu:** "Import decks…" next to "Download all decks" (`data-act="import"`). Picker accepts `.md`, `.markdown`, `.txt` and `.zip`, several at once. Chromium: `showOpenFilePicker({ multiple: true })` (`FileStore.open()` is single-file today; add a separate method). Safari/Firefox: `<input type="file" multiple>`, the same fallback `FileStore` already uses for Open.
- **Zip reading:** `zip.ts` is a writer only. Add a reader for stored (method 0) and deflate (method 8) entries; inflate with `new DecompressionStream('deflate-raw')`, which `share.ts` already depends on. Skip folders, hidden files (`__MACOSX/`, `.DS_Store`) and anything that isn't `.md`/`.markdown`/`.txt`. Cap one zip at 20 MB unpacked, the same figure as the share-link decompress cap.
- **Name → deck:** the file's name becomes `Deck.name` (keep the extension, as `FileStore` does; `deckLabel()` strips it). No `handle`: an imported deck lives in the browser, it isn't linked to the file it came from. `createdAt` and `savedAt` from the zip entry's date or the file's `lastModified`, else now.
- **Duplicates:** same name and identical text → skip. Same name, different text → add as "Name 2" (reuse the numbering in `downloadLibrary`). Never overwrite.
- **Auto-name:** imported decks keep their file name; the heading auto-name only applies to decks named `Untitled` (`syncAutoName`), which stays true here.
- **After import:** open the newest imported deck (`current-deck`), refresh Recent, toast "Imported 7 decks (2 skipped, already here)".
- **Export side, do first:** add a `manifest.json` to the zip (`[{ id, name, createdAt, savedAt }]`). Import matches on `id` when the manifest is present, so re-importing your own export updates instead of duplicating; the name rules above apply when it isn't.
- **Acceptance:** Download all decks → clear site data → Import the zip gives back every deck with the same text and names, Recent in the same order; importing the same zip twice adds nothing; a zip from macOS Finder (deflated, with `__MACOSX`) imports cleanly.

### 7.2 Home Screen app (manifest)

- `public/manifest.webmanifest`: `name` "Cue", `short_name` "Cue", `start_url` and `scope` `./` (so it works at `/Cue/` now and at the subdomain later), `display: standalone`, `background_color` and `theme_color` from `--ui-bg` light (`oklch(0.99 0.002 90)` ≈ `#fcfcfb`).
- Icons: 192 and 512 px PNG in `public/`, plus a 180 px `apple-touch-icon`. Source artwork: Chris, from the ALPHA pill's mark or the Nothing hollow circle; nothing exists yet.
- `index.html`: `<link rel="manifest">`, `<link rel="apple-touch-icon">`, `<meta name="apple-mobile-web-app-capable" content="yes">`. The CSP's `default-src 'self'` already covers `manifest-src`.
- **iPhone catch:** a Home Screen web app gets its **own storage**, separate from Safari, so decks made in Safari won't appear in it. Import (7.1) is how people move them. Add to the Alpha note: "On iPhone, the Home Screen app keeps its own decks: download them in Safari and import them there."
- **Presenter window in standalone mode:** `window.open()` from a Home Screen app opens Safari, a different storage and channel context, so the presenter window won't sync. Accept it for now and say so in the Alpha note; don't hide the button.
- Skip an offline service worker. A wrong caching rule on a site that redeploys often leaves people stuck on an old version.
- **Acceptance:** the smoke test fetches the manifest without a CSP error (add one check); Chrome's "Install app" prompt appears on the live site; on an iPhone the icon and standalone window work.

### 7.3 Move to cue.cewillis.com

Give Cue its own origin, the real security boundary. Today Cue shares `cewillis.com` with everything else there, including analytics or embeds on the main site, and any of those scripts could read Cue's IndexedDB. A subdomain gets its own storage and channels. Best done while Cue is still in alpha.

- **Needs 7.1 first.** Storage doesn't move with the address, so people need to download their decks at the old address and import them at the new one.
- **Test the redirect before anything else:** on a throwaway Pages repo with a custom domain, check that `old/#v1k…` redirects to `new/#v1k…` with the fragment intact. If the fragment is lost, every existing share link dies and the plan changes: keep the old address serving a static "Cue has moved, download your decks" page instead of a redirect.
- **Banner at the old address, shipped first:** shown when `location.hostname === 'cewillis.com'`, text "Cue is moving to cue.cewillis.com on <date>. Download all decks first.", with a Download button and a dismiss that sticks for the session (`sessionStorage`). Leave it up for at least two weeks.
- **DNS** (Chris, at his domain host): a CNAME record `cue` → `chriswillis.github.io`.
- **GitHub:** in the Cue repo, Settings → Pages → Custom domain: `cue.cewillis.com`. When the certificate is issued, tick **Enforce HTTPS**. No CNAME file is needed when deploying with Actions.
- **Code:** update the absolute URLs in `index.html` (`og:url`, `og:image`, `twitter:image`), the README, this file, `docs/ARCHITECTURE.md`, the comment in `web.ts`, and the sample deck's `// web: https://cewillis.com` slide: after the move that page is a different origin, so it's framed with `allow-same-origin` like any other site (fine, but the sample's notes describe it as "Cue's own site"). The build itself is address-independent (`base: './'`).
- **After the switch:** open an old `#v1k…` link, and check the banner is gone.

### 7.4 Later

- **Remote images in shared mode:** on hold (decision of 2026-10-25, section 8). The write-up of what a placeholder would cost in usability is kept there for when it comes back.
- **Trap focus** in the Share and password dialogs, and return focus afterwards.
- **Load KaTeX only when a deck contains math.** Reuse the `highlight.ts` pattern: a separate chunk, `onHighlighterReady`-style re-render when it lands. Trigger on a texmath delimiter in the text before parsing. Present, the presenter window and print must still get it.
- **Expose `__cue` only in development** (`import.meta.env.DEV`). Housekeeping, not security. The smoke test doesn't use `__cue`.
- **Two tabs editing one deck:** on save, compare the stored `savedAt` with the one in memory in `persistCurrent()`; if it moved, don't overwrite: toast "This deck changed in another tab" with "Reload" and "Keep mine" (which saves as a copy). Also handle a deck deleted in another tab (today the next autosave resurrects it) and refresh Recent on a `storage`/BroadcastChannel event.
- **Preserve unknown front matter keys.** `serializeFrontMatter` only writes keys it knows, so the Design panel drops user metadata and settings from newer builds. Round-trip the raw lines and replace only known keys; when `parseFrontMatter` returns null but the text starts with `---`, don't insert a second block.
- **File vs library conflicts.** A file-backed deck is restored from IndexedDB, never from disk, and nothing compares the file's `lastModified` with `savedAt`. Decide a policy (newest wins is the obvious one), store `fileModifiedAt` on the Deck record, and check on open and before a silent write.
- **Presenter follows the cursor.** Every edit broadcasts the editor's current slide and the presenter window jumps to it, while the Stage keeps its own index. Decide whether the Stage's index should win while presenting (it should) and send that instead.
- **Edits while presenting re-mount the live slide** (`stage.update()` → `go(index, true)`), which reloads a webview and drops its shield; and the presenter window re-renders the whole deck with `fit()` on every state message. Skip the update when the current slide's `renderKey` didn't change, and send keys so the presenter can reuse its own cache.

## 8. Decisions

Dated so nobody relitigates them by accident. Add to this list rather than scattering "don't revisit" notes.

- **2026-10-09** Share-link design stays as it is: AES-GCM-256, PBKDF2 600k, AAD-bound `v1k`/`v1p`, fragment-only, 20 MB decompress cap, markdown `html: false`.
- **2026-10-09** Keep both the two-step delete and the Undo toast, at least for deleting the open deck.
- **2026-10-09** No offline service worker for now (see 7.2).
- **2026-10-11** Tried and rejected, don't redo: signature details for Garamond (drop cap, centered running head and folio), Paris (italic titles, blue ink), Plex (bracketed labels), Tokyo (lettered station badge) and Milano (gold frame); tinted dark grounds for Plex, Garamond, Copenhagen and Quiet; four new themes, Riso, Archive, Blueprint and Signal. Chris compared each before and after and kept the originals. Kept: Swiss, Editorial, Basel, Poster, San Francisco, and the Vancouver and Helvetica merges.
- **2026-10-11** Tint toward neutrals in oklab, not oklch.
- **2026-10-12** Nothing is the default theme, provisionally. Revisit once there are more quiet themes.
- **2026-10-12** Charts are bar and line only, up to 4 series, no interactive hover beyond the browser's native `<title>` tooltip: slides are presented, not explored.
- **2026-10-12** Timer visuals (ring, bar) are opt-in; `// web: URL` is the webview syntax.
- **2026-10-25** Presenter channel id is per page load, not in `sessionStorage` (duplicated tabs would copy it).
- **2026-10-25** Deck records get no schema version: only ever add optional fields, so older builds can still open a newer library.
- **2026-10-25** Remote images in shared decks load immediately, no placeholder. The privacy case (an image host can see who opened a deck and when) is narrow, and a person making a deck is choosing what to put in it; immediacy and convenience come first for now. Revisit if Cue is used for decks sent to strangers. If it comes back, the usability costs to design around: every split, gallery and full slide shows grey cards on first open, so the deck looks broken; the placeholder must count as an image for `chooseLayout()` and hold a box for `fit()` without knowing the real aspect ratio; images show in the strip, preview, overview, print and presenter window, so the ask must be reachable from the preview and consistent everywhere; one deck-wide "Load" grouped by domain, not one per slide or host; the choice should stick for the tab (`cue.shared` record, and `renderKey()`) and Save a copy ends shared mode, so images would load after saving without an ask; and the click would be paid on every share to guard against a rare sender, so weigh "load by default with a one-time note" against "one tap that remembers the sender's domains". Scope if built: any `img` not `data:`, `blob:` or same-origin.

## 9. Ideas and open threads

- **Posters / generated backgrounds:** paused. See `spike/HANDOFF.md`. Chris wants to explore a node-based generator in the style of [Book of Shapes](https://bookofshapes.com/) next.
- **More minimal / "textural" themes:** Chris asked for "some more" and gave one (Nothing). New themes should start from Chris's briefs: name, description, typography and screenshots (see the 2026-10-11 decision).
- **Bundle size:** the main JS chunk is about 1.3 MB minified, 430 KB gzipped (KaTeX, CodeMirror, markdown-it); fonts load per face, only when used. Syntax colors are a separate 310 KB chunk loaded only for decks with code. See 7.4 (lazy KaTeX).
- **Charts:** ideas: horizontal bars for long labels, a stacked option, small multiples. A table needs at least 3 rows or no chart is drawn.
- **Inline charts:** a preview of the chart in the editor; scaling real numbers (`{l:1210,1380,…}`) to 0–100 automatically. That last one changes the documented contract ("anything else stays plain text" in the guide and the sample deck), so those change with it.
- **Slide types:** `// qr` (a QR code for the slide's link, made in the browser), `// layout: process` (a straight row of chevrons), hub and spoke (most of the cycle's geometry), `// focus` on agenda-style builds for lists.
- **Autocomplete, next:** snippets with tab stops (`snippetCompletion`, so `timer: 5:00 ring` inserts with the time selected); `info` previews (a theme thumbnail, a font name set in its face, a color swatch); derive the fence-language list from `PARSERS` in `highlight.ts` without pulling that chunk into the main bundle (a shared names module); and lint (`@codemirror/lint`) for unknown directives, themes, layouts, a `timer:` that doesn't parse or a `{l:…}` value over 100, with one-click fixes. That last one covers the silent failures where Cue does nothing and the writer doesn't know why.
- **Browser support** is unstated. Share links need `CompressionStream` (Safari 16.4+), the presenter needs `BroadcastChannel` (15.4+), cycle colors need `color-mix()` (16.2+), real files are Chromium-only with fallbacks. Decide a floor and add a Safari pass to the pre-handoff checklist. Nothing has been tested in Safari or Firefox since the 2026-10-11 round.
- **Accessibility** has no stated target. Done: `role="img"` + `aria-label` on charts, `aria-live` on the stage counter and (since 2026-10-25) the save status, `aria-hidden` on decorative SVGs. Missing: focus trapping in dialogs, slide titles on thumbnails ("Slide 7" only), and slide role in the editor is conveyed by color with only the ⇥ mark as a second cue.

## 10. Doc clean-up and small fixes (2026-10-25, edited, not committed)

A review of HANDOFF and ARCHITECTURE against the code, then edits on Chris's Mac for him to review and commit.

- **Docs:** this file restructured (status table, build order with specs, decisions list, history moved to the end); ARCHITECTURE gained a glossary, the text model, the render cache, the full storage picture, the keys, `activate()`'s options, browser floors and a "Known risks" list, and its layout table and file notes were corrected against the code.
- **`src/storage.ts`:** `db()` closes on `versionchange` and rejects on `blocked`; new `kvDel()`; the layout comment states the no-schema-version rule.
- **`src/main.ts`:** `boot().catch(bootFailed)` shows "Cue couldn't start" with a working Download all decks button (`downloadLibrary()`, now shared with the menu); the legacy `draft`/`draft-previous`/`handle` keys are deleted after migration; `autosave()` won't write to a file if the deck or handle changed while the library write was in flight; `.doc-status` is a polite live region.
- **`src/parser.ts`:** the `serializeFrontMatter` comment says what is actually written.
- **`src/styles/app.css`:** `.boot-error` styles; autocomplete section headers.
- **Save a copy** (2026-10-26): `keepSharedCopy()` in `main.ts`; the pill's button routes there, the menu's Save as… still writes a file. Fixed the bar layout that hid the button (see Gotchas). Tested in headless Chromium at 1200, 1440 and 1800 px: a shared link → Save a copy → deck in the library, no download, edits autosaved across a reload.
- **Autocomplete round** (same day): `src/complete.ts` rewritten with the slash menu, slide-aware directive ranking and the missing values (see Features → Editor). `src/parsed-field.ts` now holds `parsedField` so `complete.ts` can read the parse without importing `editor.ts` (which imports `complete.ts`); `editor.ts` re-exports it. `guide.ts` exports `GUIDE_ITEMS`. Tested in headless Chromium by typing each trigger and reading the list; `tsc`, build and `npm run smoke` pass.
- **Tested** in the cloud container: `tsc`, build and `npm run smoke` pass; the error page was exercised by removing `BroadcastChannel` before load (screenshot checked). Not tested on Chris's Mac or in Safari.

## History

Dated rounds, already folded into sections 4–6 above. Kept for the reasoning and the test notes.

### A. Themes, markdown and typography round (2026-10-11, committed)

From an audit of all 18 themes as they were then (16 after the Vancouver and Helvetica merges), light and dark, with a stress deck. Chris picked every item; all are built:

- **Fixes:** paragraph spacing (the `:where()` resets), big figures that broke mid-number, code width/wrapping/ligatures, footnotes in sentence case, display math at step 1 and start-aligned, size-aware tracking with word spacing, footer titles cut at a word plus `short:`.
- **Type:** sparse slides grow, real small caps (`labelCase: 'small-caps'`, available to themes and as the `labels` setting), optical sizes for Fraunces (now `full.css`), hanging punctuation on headings and paragraphs, 9 new faces (Instrument Sans, Geist, Bricolage Grotesque, Archivo, Atkinson Hyperlegible Next, Source Serif 4, Literata, Martian Mono, Geist Mono), and the six type controls.
- **Themes:** regrouped, two merged, signature details for four themes, two new dark grounds. After a before/after review Chris kept those and rejected the rest (section 8).
- **Markdown:** callouts, syntax colors and line focus, image fit/focus/captions, smaller units in figures, charts, timers.
- **Editor:** autocomplete, the too-full warning, the Markdown guide panel.

Tested in headless Chromium: every theme light and dark on the sample deck and a stress deck, portrait 9:16, the alias decks, the Design panel, the guide and autocomplete; `tsc`, build and `npm run smoke` pass. Not tested on Chris's Mac: Helvetica and System (they fall back to Inter on Linux), and Safari.

### B. New slide types (2026-10-12, committed)

Inspired by Beautiful.ai's Action Number, Timer, Webview and Arrow Cycle templates, done Cue's way: written as text, laid out automatically. Chris picked all four plus an agenda, `// web: URL` as the webview syntax, and timer visuals as opt-in. All built as planned; what's below is how they ended up.

0. **`activate(slide, opts)`** in `render.ts` replaced `startTimers()`. The Stage and the presenter window call it on their copy of the current slide; it runs timers, count-ups and webviews and returns a stop function. Every other copy stays still (final numbers, full rings, placeholders). See ARCHITECTURE, "What runs while presenting".
1. **Timer ring and bar.** `parseTimer()` in `parser.ts` reads `5:00`, `90`, `5 min` or `until 14:45` (also `2:45pm`), plus `ring`, `bar`, `next` in any order. `SlideSource.timer` is now an object (`Timer`), not seconds.
   - Ring alone: centered, 86% of the text height. With a title or text (`timer-beside`): the words take six columns and the ring sits on the right margin; in portrait, below them.
   - Bar: a band on the slide's bottom edge. On a slide with other content (anything but statement, section or cover), the digits are set small on the footer line, centered (no theme uses the center footer slot).
   - `next` only fires for a timer that was running when its slide came up. A duration timer restarts when you go back to its slide (as before), so it runs its full time again before moving on; an `until` timer that has passed never moves you on.
   - Ring stroke weight per theme, `--ring-w`: 2.4 by default; Nothing 0.8; Quiet, Copenhagen, Milano, Garamond, Paris and Zurich 1.2; Poster, New York and LA 4.
2. **Big number.** `chooseLayout()` picks `number` for a title that is only a figure (`isFigure()`: up to 12 characters, no spaces, 3-character prefix, 4-character suffix) or a growth (`growthOf()`: `A → B`, also `->`). A lone 4-digit year stays a section, so decks with `## 2026` section slides don't change (checked: the sample deck and every example render the same layouts as before).
   - The figure fits its width (`fitNumber()`, `--num-k`), with units smaller (`splitUnits()` now also wraps the number in `.s-num` with its value, decimals and separators, which is what `// count` animates; that works on figure columns too).
   - Growth shows the new value big, and "+45% from $2.9M" under it (percentage points for percentages).
   - `// number: ring` puts a percentage inside a ring with the words beside it; `bar` draws a meter under it. Both fill in step with `// count`.
   - `// count: roll`: each digit is a reel of 21 digits, 1.4em apart, clipped to the digit's height; leftmost settles last.
3. **Arrow cycle.** `src/cycle.ts`. Geometry in slide pixels: ring radius `min(h × 0.3, w × 0.21)` of the box beside the title (the right eight columns in landscape; below the title in portrait). Labels are HTML, anchored by which side of the circle they're on, as wide as that side allows. `overflows()` also checks the labels stay inside the cycle's box, so `fit()` shrinks them.
   - Chevron style everywhere except Nothing, Quiet, Copenhagen, Milano, Garamond, Paris and Editorial, which get the line style (hairline circle, hollow dots, small arrowheads, "01" labels).
   - Chevrons are the accent deepening toward the title color step by step (`--k`); on pattern backgrounds, shades of the text color.
   - More than 7 steps: falls back to columns with the too-full ring (`is-crowded`).
4. **Webview.** `src/web.ts`. https only, no credentials in the URL. A page on Cue's own origin is framed without `allow-same-origin`, so it runs in an opaque origin and can't read the deck library or lift its sandbox; any other site gets its own origin. YouTube (including youtu.be, shorts, live, `t=`), Vimeo, Loom, Figma (file, design, proto, board, slides) and Google Slides links are rewritten to their embed URLs. The bar and the card's address are set without letter spacing. Placeholder card (domain, "Live when presenting", "Open in new tab ↗"); an image on the slide becomes its poster. Framed with a thin domain bar under a title, edge to edge alone (`is-bleed`, no header or footer).
   - CSP: `frame-src https:` added in `vite.config.ts`.
   - Live only on the Stage. Shield over the page; `I` lifts it (`is-interacting` on the stage) and focuses the page; a click beside it or Esc (when the page doesn't have focus) puts it back. Stage clicks ignore buttons now too.
   - Shared decks: `stage.askWeb = sharedMode`, so the card shows "Load example.com" first.
5. **Agenda.** `// layout: agenda`. Lists the section slides (`sectionList()`), leaving out breaks (a section with a timer) and a section that's the last slide. The section after the agenda is lit and the earlier ones step back; an agenda before all sections (the opening one) or after all of them lights nothing. A tabbed list on the slide replaces the automatic one. `// focus: n` overrides. More than six items go in two columns.
6. **`// focus: 2`** (also `2,4` and `2-4`): dims the other steps in cycles, columns and timelines, and picks the current agenda item.
7. Guide examples, autocomplete for every new directive, and the sample deck (cycle, growth with `// count`, an agenda before part three, a webview of cewillis.com, the questions timer now a ring; "by the numbers" says 14 layouts).

**Tested** in headless Chromium: all 16 themes light and dark, 9:16, live Present mode (count, roll, ring meter, timer ring, webview load, `I` and click-out), a shared link (asks before loading), Zurich's uniform headlines. `tsc`, build and `npm run smoke` pass. **Not tested:** Safari (`color-mix()` with `calc()` percentages in the cycle colors needs Safari 16.2+), real presenting on a second screen, and sites other than YouTube and example.com inside the webview.

### C. Inline charts with Datatype (2026-10-12, committed)

Charts the size of a word, from [Datatype](https://franktisellano.github.io/datatype/), a variable font by Frank Tisellano (SIL OFL). Its ligatures turn typed text into a chart, so no drawing code is needed.

- **Syntax:** `{l:…}` sparkline, `{b:…}` bars, `{p:62}` pie. Whole numbers, comma-separated, no spaces, up to 20 values (a pie takes one). The regex takes up to three digits; `chartValues` then rejects anything over 100. Anything else stays plain text: over 100, spaces, 21 values, a pie with two values, and anything in code.
- **Where:** `src/datatype.ts` holds the regex, `chartLabel()` (the `aria-label`, e.g. "Sparkline: 10, 30, 25") and `withoutCharts()`. An inline rule in `markdown.ts` (before `emphasis`) turns a match into `<span class="s-dt" role="img" aria-label="…">` with the text unchanged. `{` already stops markdown-it's text rule, so the rule sees it.
- **Font:** `src/fonts/Datatype.woff2` (v1.000, the full axes: `wdth` 0–100, `wght` 100–900) plus `Datatype-OFL.txt`. Where the full-axis file was downloaded from isn't recorded; ask Chris before replacing it. Self-hosted because Google Fonts only serves `wdth` 50–100. Bundled by Vite, so the CSP (`font-src 'self'`) needed no change.
- **CSS:** `.s-dt` in `slide.css`, unscoped so it also works in notes. It inherits size, weight (line thickness) and color, and resets everything that would change the letters before the ligatures form: `text-transform`, small caps, `letter-spacing`, numerals, other features, `font-variation-settings`. `font-stretch: 50%` is Datatype's default spacing.
- **Kept out of plain text:** the deck title (`{title}` in footers) and agenda entries use `withoutCharts()`. A column head that holds a chart isn't treated as a big figure. `textLength()` counts a chart as about 4 characters, so it doesn't push a slide toward a denser layout.
- **Guide and sample:** "Chart in a line" in the guide's Data and code group. Two sample slides after the bar chart, both labeled as example data: "Charts the size of a word" (a sparkline and a pie in a sentence; the notes credit Frank Tisellano) and "Trends at a glance" (a table with a 12-week sparkline and a share pie per region; each sparkline is scaled from its own low to high).
- **In table cells** charts are set at 1.5× the cell's text (`.slide td .s-dt`), so a sparkline reads as the row's picture.

**Tested** in headless Chromium: a stress deck (cover title, kicker, heading, body, list, table cells, column heads, statement, section, agenda, footer, and the cases that must stay plain text) in Nothing, Swiss, Garamond, Poster, Editorial, LA and Tokyo, light and dark; the sample deck in split view and Present mode. `tsc`, build and `npm run smoke` pass. **Not tested:** Safari, Firefox and a screen reader.
