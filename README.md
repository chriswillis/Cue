# Cue

**Write the talk. The slides follow.**

A markdown presentation editor for the browser, inspired by the iA Presenter workflow: you write a script, and the slides design themselves from its structure. Typography, color and grid come from a small set of carefully tuned themes, so you never drag a text box.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # static site in dist/, deploy anywhere
```

## Writing

| You type | What happens |
| --- | --- |
| `---` on its own line | Starts a new slide |
| `# Heading` | Headings always show on the slide |
| `⇥` Tab at the start of a line | That line shows on the slide |
| Plain paragraphs | Speaker notes, visible only to you |
| `![](image.jpg)` on its own line | An image block on the slide |
| `### A` … `### B` … | Repeated subheadings become columns |
| `#### Act one` directly above `## Title` | The smaller heading becomes a kicker, a small label above the title (also works above column heads) |
| `###### Sources` at the end of a slide | A footnote at the bottom of the slide |
| `// anything` | A comment, hidden everywhere |
| `// layout: split` | Overrides the automatic layout |
| `// dark`, `// light`, `// invert` | Shows this one slide in the other appearance |
| `// image: contain` | Shows whole images (logos, diagrams) instead of cropping them |
| `// chart: bar` or `// chart: line` | Draws the slide's table as a chart |
| `// timer: 5:00` | A countdown that runs while you present. Add `ring` or `bar` to show it running down, `next` to move on at zero; `// timer: until 14:45` counts down to a clock time |
| `// count` or `// count: roll` | Big numbers count up (or roll like an odometer) when the slide comes up |
| `// number: ring` or `// number: bar` | Draws a big percentage as a meter |
| `// web: https://…` | A live web page on the slide, loaded when you present. `http://localhost` and `http://127.0.0.1` also work, for a demo on your own computer |
| `// focus: 2` | Keeps step 2 bright and fades the rest (cycles, columns, timelines, agendas); `2,4` or `2-4` also work |

The **Markdown guide** (the ? button) has an example of each; click one to insert it. It opens on its own when you start a new deck. The editor suggests front matter keys and values, `//` directives, code languages and callout types as you type. A slide with too much to fit gets an orange ring on its number.

In the editor, everything the audience will see is written in its slide's color, and tab-indented lines show a faint ⇥. Notes are plain ink and `//` comments are grey.

The colors warm up as the deck goes on, telling you where you are in the talk: **blue** is a cold start, **purple** is warming up, **magenta** is getting warmer, **red** is when things get hot, **orange** prepares a sweet end and **gold** is the afterglow. The first slide is always blue and the last always gold, with the slides in between blended smoothly. The slide numbers, the thumbnails and the cursor follow the same colors. They're only in the editor: slides, themes and exports don't change.

### Markdown

Everything in [iA Presenter's Markdown guide](https://ia.net/presenter/support/basics/markdown) works, on slides and in notes:

- CommonMark: paragraphs, line breaks (two spaces or `\`), headings, lists (nested and multi-paragraph), blockquotes, inline code and fenced code, inline and reference links
- `**bold**` `__bold__`, `*italic*` `_italic_`, `~~strikethrough~~`, `==highlight==`
- Superscript `100m^2` or `y^(a+b)^`, subscript `x~z` or `H~2~O`
- Task lists `- [ ]` and `- [x]`, and definition lists (a term, then `: definition`)
- Footnotes: inline `text[^A note.]` or by reference `text[^id]` with `[^id]: A note.` anywhere in the file. They're numbered per slide and set at the bottom of the slide.
- Link and footnote definitions apply to every slide, wherever you write them (in notes too)
- Tables with alignment (`:--`, `:-:`, `--:`), merged cells (`| a || b |` joins a cell with the next), and a `[Caption]` line directly above or below
- Math with KaTeX: `$x+y^2$`, `\(x\)` or `\\(x\\)` inline; `$$…$$`, `\[…\]` or `\\[…\\]` for display
- `<img src="…" alt="…">` on its own line is treated as an image. Other HTML is ignored, which keeps shared links safe to open.

Cue adds:

- Callouts: `> [!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]` and `[!CAUTION]`, with an optional title after the marker
- Code with syntax colors (js, ts, jsx, python, css, html, json, rust, go, java, c, cpp, yaml) and line focus: ` ```js {2,4-5} ` keeps those lines bright and fades the rest
- Image captions from the title, `![Tide](tide.jpg "Low tide")`, and a focal point for cropped images: `tide.jpg#bottom`, `#top-left` or `#30,70` (percent)
- In big-figure columns, units and symbols are set smaller than the number (`$4.2M`, `118%`)
- Charts the size of a word, anywhere in a line: `{l:20,45,60,55,80}` is a sparkline, `{b:30,60,45,80}` bars and `{p:62}` a pie. Values are whole numbers from 0 to 100, with no spaces, up to 20 of them. The chart takes the size, weight and color of the text around it, and screen readers hear the values. Anything Datatype can't draw stays as typed

In Cue, list markers `-`, `+` and `*` follow standard Markdown: changing the marker starts a new list.

### Layouts (chosen automatically)

- **cover**: a `#` title alone, plus an optional subtitle heading
- **section**: a smaller heading alone
- **content**: a heading with text
- **statement**: one short tabbed paragraph with no heading
- **quote**: a tabbed `>` quote, with an optional `— attribution`
- **split**: text with one or more images. The image bleeds off the edge, and putting the image first flips the sides.
- **gallery**: several images
- **full**: one image alone, edge to edge
- **columns**: two or more subheadings of the same level. When every column head is a short number (`### 0`, `### 42%`), they're set as big figures.
- **timeline** (`// layout: timeline`): the columns hang from one horizontal line, with a dot for each entry. Use dates as the subheadings.
- **cycle** (`// layout: cycle`): two to seven subheadings in a loop of arrows, for work that repeats. A short tabbed line before the first subheading sits in the middle. Quiet and bookish themes draw it with hairlines and dots; the rest with thick arrows.
- **number**: a title that is only a figure (`## $4.2M`, `## 118%`), set as big as it fits, with a kicker above and a caption below. `## $2.9M → $4.2M` shows the change. A year on its own (`## 2026`) stays a section.
- **agenda** (`// layout: agenda`): lists the deck's section slides by themselves. The next section lights up and the ones behind you step back, so one agenda slide before each part of the talk shows where you are. Breaks (a section with a timer) and a closing slide are left out. A tabbed list on the slide is used instead, if you write one.
- **web** (`// web: https://…`): a live page in a frame under the title, or edge to edge on a slide with nothing else. YouTube, Vimeo, Loom, Figma and Google Slides links are turned into their players. Slides only show a placeholder; the page loads when you present.

Long content steps the type scale down until it fits. Sparse content steps the body text up a little, so a short slide doesn't sit in the top third. Titles keep their size either way.

### Themes

Sixteen themes in five groups, by how they feel, all in Flexoki colors, each with light and dark versions:

- **Plain:** Swiss, Zurich, Plex
- **Book:** Garamond, Editorial, Paris, Basel
- **Loud:** New York, Poster, San Francisco
- **Color:** LA, Tokyo, Milano
- **Quiet:** Quiet, Copenhagen, Nothing

Several are interpretations of iA Presenter's built-in themes. Some change the background on every slide (LA, Milano), use gradients (Tokyo), alternate between two colors (Paris), color each title differently (San Francisco) or use one headline size throughout (Zurich). Some have a detail of their own: Swiss sets a big number on section slides, Editorial rules its columns and dates its slides, Poster runs a band across the top and sets huge section numbers, and Basel sets titles on a band of ink.

Vancouver and Helvetica were folded into LA and Swiss. Decks that use them still open with the same fonts.

**Nothing** is minimalism at museum-placard rigor: a bone ground, thin Hanken Grotesk at dramatically varied scale, uppercase mono field notes (kickers, subtitles, footnotes), hairline structure and one hollow circle as the recurring mark. Its one accent, Flexoki red-400, is kept for the circle, the timeline dots, list dashes, quote marks and links, and for `**bold**` text: in Nothing, emphasis is red at the surrounding weight, in headings too (`## Nothing, **designed**`). Section slides show their number in large thin figures. Prose slides rest the text on the bottom margin. A lede followed by a list sets the list beside the heading.

### Design panel

Open **Design** to change the look. Nothing in your text changes.

- **Themes:** live previews of the current slide in every theme
- **Style:**
  - title and body font, chosen from 28 faces (26 bundled, plus System and Helvetica)
  - size (S, M, L, XL)
  - type: contrast between title sizes, title weight, line spacing, title alignment, label style (caps, small caps or plain) and numbers (lining or old style)
  - appearance (light or dark)
  - title, body and background colors, set separately for light and dark: any Flexoki color, a pattern that changes every slide, or a custom color
  - header and footer slots, and a short title for `{title}`
  - aspect ratio
- **Slide:** the current slide's layout, and the Markdown guide: every option as an example you click to insert

### Settings

Settings are stored as front matter at the top of the file, so they travel with your markdown. Only values you've changed are written:

```yaml
---
theme: tokyo                       # any theme id
appearance: dark                   # light | dark
aspect: 16:9                       # 16:9 | 16:10 | 4:3 | 9:16
title-font: bodoni-moda            # optional, see src/typefaces.ts
body-font: inter
size: L                            # S | M | L | XL
title-color: "#100F0F / #DFB431"   # light / dark, "-" keeps the theme's
background: "pattern:pastel / -"   # a color or a pattern
header: " |  | {date}"             # left | center | right
footer: "{title} |  | {count}"     # {title} {number} {count} {date} or any text
short: "Platform review"           # what {title} shows; long titles are cut at a word
contrast: dramatic                 # subtle | standard | dramatic
weight: bold                       # light | regular | bold (title weight)
leading: loose                     # tight | normal | loose
align: center                      # start | center (titles and statements)
labels: small-caps                 # caps | small-caps | normal
numerals: oldstyle                 # lining | oldstyle
---
```

## Saving

- **Every deck is kept in the browser.** It autosaves as you type into IndexedDB. **New** starts a fresh deck without touching the others, and the menu lists them all under **Recent**, newest first, so you can switch between them. Hover a deck and click × to delete it; a toast offers **Undo**. A deck that lives only in the browser is named after its first `#` heading until you rename it.
- **Download all decks** (menu) saves every deck in the library as `.md` files in one zip. Browser storage can be cleared, so it's the way to keep a copy or move to another browser.
- **Real files.** In Chrome, Edge and Arc, **Open** and **Save** read and write `.md` files on disk through the File System Access API. A deck remembers its file, so later edits write straight to it, and reopening the same file continues the same deck.
- Safari and Firefox fall back to file upload and **Download .md**.
- Cue asks the browser to keep its storage (`navigator.storage.persist()`). Safari still clears a website's data after about seven days without a visit. On iPhone and iPad, adding Cue to the Home Screen avoids that.
- **Print or save as PDF** exports one slide per page.

## Sharing a link

**Share** puts the whole deck inside a link. Nothing is uploaded and no server is involved.

1. The markdown is compressed with `deflate-raw`. Compression has to come before encryption, because encrypted data doesn't compress.
2. It's encrypted with AES-GCM-256. A random 12-byte IV is placed in front of the ciphertext, and the link format is bound in as additional data, so changing the link makes decryption fail.
3. The result is base64url-encoded into the URL **fragment** (`#…`). Browsers never send fragments to the server, so hosting, logs and link-preview crawlers only see the bare page address.

There are two kinds of link:

- **Key in the link** (`#v1k.<key>.<data>`), the default. One click opens it. Anyone who has the link can read the deck.
- **Password** (`#v1p.<salt>.<data>`). The key is derived from a password with PBKDF2-SHA-256 at 600,000 iterations. Send the password separately.

Opening a link starts the deck in a **shared** state. Edits stay in that tab, and your own decks and files are never touched. **Save a copy** adds it to your library as a new deck.

Once the deck opens, Cue removes the `#…` part from the address bar, so the key isn't left on screen or in a copied URL, and keeps the deck for that tab only, so a reload doesn't lose it. Leaving the page with unsaved edits asks first. This can't remove the link from browser history or from anywhere it was already sent.

**Link length:** Markdown compresses about 2.5–3.5×, so a link runs about 0.4–0.6 characters per byte of markdown. The dialog gives two verdicts. **Text message:** a link up to 918 characters fits (six SMS parts of 153), up to 1,530 usually arrives but some carriers stop sooner, and anything longer is too long for SMS. **Email:** up to 2,000 characters is safe in every mail app, up to 8,192 works in current ones (older Outlook for Windows cuts links at 2,084), and above that it suggests sending the `.md` file instead. It won't make links over 2 MB. Links that expand to more than 20 MB are refused when opened.

A link only works for other people if the app is hosted somewhere they can reach. Links made on `localhost` only open on your own computer.

## Hosting

Every push to `main` builds the app and publishes it to GitHub Pages (`.github/workflows/deploy.yml`). One-time setup: in the repository's **Settings → Pages**, set **Source** to **GitHub Actions**. The site is then at `https://<user>.github.io/<repo>/`. The build is fully static (`base: './'`), so `dist/` can also go to Netlify, Cloudflare Pages or any static host.

## Presenting

- **Present** (`⌘↵`): fullscreen. Use the arrow keys, Enter or a click to move, and `Esc` to exit. Start a drag on text to highlight it in translucent Flexoki yellow; start on an image or background to draw a Flexoki bright red arrow. The tool stays the same throughout the drag. Hold `Shift` while starting a drag to draw an arrow anywhere. Click normally to navigate. Highlights and arrows stay until you press `Space` (or `C`), use Clear annotations, or change slides. `Esc` clears annotations first, then exits. Annotations are temporary and are not saved to the deck.
  - Count-ups, rolling digits and timers run only here and in the presenter window. Everywhere else (the preview, thumbnails, print) shows the final numbers and a full ring. With "reduce motion" turned on in your system settings, numbers don't animate.
  - On a web page slide, press `I` to use the page (click, scroll, type), and click beside it to get back to your slides. Until you press `I`, clicks and keys move the slides. Some sites refuse to be shown inside another page; the slide then offers "Open in new tab".
  - Web pages load in a sandbox and aren't told which deck they're on. In a deck opened from a shared link, each page asks before it loads.
- **Presenter** (`⌘⇧↵`): opens a second window with your notes as a teleprompter, the current and next slide, a timer and a clock. Navigating in either window keeps both in sync.

## Structure

**How it all fits together, with diagrams: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).** Picking up the project in a new session? Start with [HANDOFF.md](HANDOFF.md).

```
src/
  main.ts       app shell: boot, render loop, menu, saving, presenter sync (start here)
  editor.ts     CodeMirror 6 setup, line roles, slide colors, ⇥ marks
  parser.ts     markdown script → slides (visible vs. notes, front matter)
  markdown.ts   the markdown dialect (markdown-it + iA Presenter extensions)
  render.ts     autolayout, slide DOM, fit-to-slide, scaling, activate() (what runs while presenting)
  highlight.ts  syntax colors for code (a separate chunk, loaded when a fence has a language)
  datatype.ts   inline charts {l:…} {b:…} {p:…} (the Datatype font in fonts/ draws them)
  chart.ts      // chart: bar | line, a table drawn as SVG
  cycle.ts      // layout: cycle, the loop drawn as SVG
  web.ts        // web: addresses, embed links, the sandboxed frame
  complete.ts   editor autocomplete (front matter, directives, languages, callouts)
  guide.ts      the Markdown guide panel
  themes.ts     theme data → CSS custom properties
  typefaces.ts  the bundled font library (fonts.ts imports the files)
  flexoki.ts    the Flexoki palette, patterns and swatches
  badges.ts     the editor's blue → gold slide colors
  inspector.ts  the Design panel
  storage.ts    deck library (IndexedDB) + real .md files
  zip.ts        zip writer for "Download all decks"
  share.ts      compress + encrypt decks into URL fragments
  share-ui.ts   the Share dialog and password prompt
  present.ts    fullscreen stage
  presenter.ts  presenter window (BroadcastChannel)
  icons.ts      inline SVG icons
  styles/       slide.css (type, grid, layouts), app.css (editor chrome)
  sample.md     the welcome deck, a tour of what Cue can do
```

All theme colors come from [Flexoki](https://stephango.com/flexoki) by Steph Ango (MIT): warm paper and ink neutrals, with accents chosen per theme.

All fonts are open source (SIL OFL) and self-hosted through Fontsource: Inter, Inter Tight, DM Sans, Hanken Grotesk, Montserrat, Space Grotesk, IBM Plex Sans and Mono, Noto Sans, Instrument Sans, Geist and Geist Mono, Bricolage Grotesque, Archivo, Atkinson Hyperlegible Next, Noto Serif, Newsreader, Source Serif 4, Literata, EB Garamond, Cormorant, Bodoni Moda, Fraunces, Instrument Serif, Martian Mono and JetBrains Mono. System and Helvetica use the fonts already on your computer. Inline charts are drawn by [Datatype](https://franktisellano.github.io/datatype/) by Frank Tisellano (SIL OFL, bundled in `src/fonts/` with its license).
