/**
 * Autocomplete for the parts of Cue's markdown that are hard to remember:
 *   /                 the Markdown guide's examples, on an empty line (slash menu)
 *   front matter      keys (ones not set yet first), then their values:
 *                     themes, fonts, sizes, colors and patterns, header/footer slots
 *   // directives     layout, dark/light/invert, image, chart, timer, count, number,
 *                     web, focus; the ones that fit this slide are listed first
 *   // timer: 5:00 _  ring, bar, next
 *   // focus: _       the slide's step numbers
 *   ``` fences        languages with syntax colors
 *   > [!              callout kinds
 *   ![](              the sample images, and images already in the deck
 *   {                 an inline chart
 *
 * Plain prose never gets suggestions. CodeMirror's autocomplete package draws
 * the list; app.css styles it under "Autocomplete". The slide at the cursor
 * comes from parsedField (parsed-field.ts), the same parse the editor colors
 * lines with.
 */
import { autocompletion, type Completion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete';
import type { Extension } from '@codemirror/state';
import { THEMES } from './themes';
import { TYPEFACES } from './typefaces';
import { LAYOUTS } from './render';
import { TYPE_OPTIONS, type SlideSource } from './parser';
import { ACCENT, BASE, HUES, PATTERNS } from './flexoki';
import { GUIDE_ITEMS } from './guide';
import { parsedField } from './parsed-field';

const opt = (label: string, detail?: string, apply?: string, boost?: number): Completion => ({ label, detail, apply: apply ?? label, type: 'keyword', boost });

const FM_KEYS: Completion[] = [
  opt('theme', 'Look of the deck', 'theme: '),
  opt('appearance', 'light or dark', 'appearance: '),
  opt('aspect', '16:9, 16:10, 4:3, 9:16', 'aspect: '),
  opt('title-font', 'Font for titles', 'title-font: '),
  opt('body-font', 'Font for text', 'body-font: '),
  opt('size', 'S, M, L, XL', 'size: '),
  opt('contrast', 'Title size contrast', 'contrast: '),
  opt('leading', 'Line spacing', 'leading: '),
  opt('weight', 'Title weight', 'weight: '),
  opt('align', 'Titles left or centered', 'align: '),
  opt('labels', 'Caps, small caps or plain', 'labels: '),
  opt('numerals', 'Lining or old style', 'numerals: '),
  opt('short', 'Short title for {title}', 'short: '),
  opt('header', 'left | center | right', 'header: '),
  opt('footer', 'left | center | right', 'footer: '),
  opt('title-color', 'light / dark', 'title-color: '),
  opt('body-color', 'light / dark', 'body-color: '),
  opt('background', 'light / dark', 'background: '),
];

const SLOTS = ['{title}', '{number}', '{count}', '{date}'].map((v) => opt(v));

/** Colors as they're written in front matter: hex (named here by their Flexoki name) or a pattern. */
const COLORS: Completion[] = [
  opt('-', 'Keep the theme’s color', '-', 2),
  ...PATTERNS.map((p) => opt(`pattern:${p.id}`, p.name, undefined, 1)),
  ...Object.entries(BASE).map(([name, hex]) => opt(hex, `base-${name}`)),
  ...HUES.flatMap((h) => ([50, 100, 150, 200, 300, 400, 500, 600, 700, 800, 850, 900, 950] as const).map((s) => opt(ACCENT[h][s], `${h}-${s}`))),
];
const COLOR_KEYS = ['title-color', 'body-color', 'background'];

const FM_VALUES: Record<string, Completion[]> = {
  theme: THEMES.map((t) => opt(t.id, t.name)),
  appearance: ['light', 'dark'].map((v) => opt(v)),
  aspect: ['16:9', '16:10', '4:3', '9:16'].map((v) => opt(v)),
  'title-font': TYPEFACES.map((t) => opt(t.id, t.name)),
  'body-font': TYPEFACES.map((t) => opt(t.id, t.name)),
  size: ['S', 'M', 'L', 'XL'].map((v) => opt(v)),
  ...Object.fromEntries(Object.entries(TYPE_OPTIONS).map(([k, vs]) => [k, (vs as readonly string[]).map((v) => opt(v))])),
  header: [...SLOTS, opt('none')],
  footer: [...SLOTS, opt('none')],
  ...Object.fromEntries(COLOR_KEYS.map((k) => [k, COLORS])),
};

/**
 * Directives. `fits` says whether one makes sense for the slide at the cursor;
 * those float to the top (boost), the rest stay available further down.
 */
interface Directive {
  label: string;
  detail: string;
  fits?: (s: Shape) => boolean;
}
const DIRECTIVES: Directive[] = [
  { label: 'layout: ', detail: 'Pick this slide’s layout' },
  { label: 'dark', detail: 'Show this slide dark' },
  { label: 'light', detail: 'Show this slide light' },
  { label: 'invert', detail: 'Flip this slide’s appearance' },
  { label: 'image: contain', detail: 'Show whole images, uncropped', fits: (s) => s.images > 0 },
  { label: 'chart: bar', detail: 'Draw the table as bars', fits: (s) => s.table },
  { label: 'chart: line', detail: 'Draw the table as lines', fits: (s) => s.table },
  { label: 'timer: 5:00', detail: 'A countdown when presenting' },
  { label: 'timer: 5:00 ring', detail: 'A countdown inside a ring' },
  { label: 'timer: 5:00 bar', detail: 'A countdown bar along the bottom' },
  { label: 'timer: until 14:45', detail: 'Count down to a clock time' },
  { label: 'count', detail: 'Numbers count up when shown', fits: (s) => s.numbers },
  { label: 'count: roll', detail: 'Digits roll into place', fits: (s) => s.numbers },
  { label: 'number: ring', detail: 'Draw a percentage as a ring', fits: (s) => s.percent },
  { label: 'number: bar', detail: 'Draw a percentage as a bar', fits: (s) => s.percent },
  { label: 'web: https://', detail: 'A live web page when presenting' },
  { label: 'focus: ', detail: 'Keep one step bright, fade the rest', fits: (s) => s.steps >= 2 },
];

/** What the slide at the cursor contains, for ranking directives. */
interface Shape {
  table: boolean;
  images: number;
  /** Repeated subheadings: columns, timeline, cycle steps */
  steps: number;
  /** A figure anywhere (so // count has something to animate) */
  numbers: boolean;
  /** The title is a percentage (// number: ring) */
  percent: boolean;
}

function shapeOf(slide: SlideSource | undefined): Shape {
  const md = slide?.visibleMd ?? '';
  const title = /^#{1,6}\s+(.+?)\s*$/m.exec(md)?.[1] ?? '';
  return {
    table: /^\s*\|.*\|\s*$/m.test(md),
    images: (md.match(/!\[[^\]]*\]\(/g) ?? []).length,
    steps: (md.match(/^#{3,6}\s+\S/gm) ?? []).length,
    numbers: /\d/.test(md),
    percent: /^\S*\d\S*%$/.test(title),
  };
}

/** The slide the cursor is on, from the editor's own parse. */
function slideAt(ctx: CompletionContext, lineNo: number): SlideSource | undefined {
  const parsed = ctx.state.field(parsedField, false);
  if (!parsed) return undefined;
  return parsed.slides[parsed.slideOfLine[lineNo - 1] ?? -1];
}

const LANGS = ['js', 'ts', 'jsx', 'tsx', 'python', 'css', 'html', 'json', 'rust', 'go', 'java', 'c', 'cpp', 'yaml'].map((v) => opt(v)); // keep in step with PARSERS in highlight.ts
const CALLOUTS = ['NOTE', 'TIP', 'IMPORTANT', 'WARNING', 'CAUTION'].map((v) => opt(v, undefined, `${v}]`));
const TIMER_WORDS = [opt('ring', 'A countdown inside a ring'), opt('bar', 'A countdown bar along the bottom'), opt('next', 'Go to the next slide at 0:00')];
const SAMPLE_IMAGES = ['samples/dusk.jpg', 'samples/moss.jpg', 'samples/ochre.jpg', 'samples/tide.jpg'];
const CHARTS = [opt('l:10,30,25,60,45,80}', 'Sparkline', undefined, 2), opt('b:40,70,55,90}', 'Bars', undefined, 1), opt('p:62}', 'Pie')];

/** The guide's examples as a slash menu, grouped like the guide. */
const GUIDE_MENU: Completion[] = GUIDE_ITEMS.map((it, i) => ({
  label: it.title,
  detail: it.hint,
  // Replace the typed word and the / before it with the example
  apply: (view, _c, from, to) => view.dispatch({ changes: { from: from - 1, to, insert: it.code }, selection: { anchor: from - 1 + it.code.length } }),
  type: 'text',
  section: { name: it.group, rank: GUIDE_ITEMS.findIndex((g) => g.group === it.group) },
  boost: -i / 100, // keep the guide's order inside a group
}));

function inFrontMatter(ctx: CompletionContext, lineNo: number): boolean {
  const doc = ctx.state.doc;
  if (lineNo < 2 || !/^\s*-{3,}\s*$/.test(doc.line(1).text)) return false;
  for (let n = 2; n <= Math.min(doc.lines, 40); n++) {
    if (/^\s*-{3,}\s*$/.test(doc.line(n).text)) return lineNo < n;
  }
  return false;
}

/** Keys already set in the front matter block, so they aren't offered twice. */
function setKeys(ctx: CompletionContext, lineNo: number): Set<string> {
  const doc = ctx.state.doc;
  const keys = new Set<string>();
  for (let n = 2; n <= Math.min(doc.lines, 40); n++) {
    const t = doc.line(n).text;
    if (/^\s*-{3,}\s*$/.test(t)) break;
    const m = n !== lineNo && /^\s*([\w-]+)\s*:/.exec(t);
    if (m) keys.add(m[1].toLowerCase());
  }
  return keys;
}

/**
 * Suggestions start after the first typed character (or Ctrl+Space), and
 * stop once the word is complete, so Enter is never swallowed: after ``` it
 * still makes a new line, and `// dark` needs only one Enter. `open` lists
 * before anything is typed (the slash menu, charts).
 */
function offer(ctx: CompletionContext, typed: string, options: Completion[], validFor: RegExp, open = false): CompletionResult | null {
  if (!typed && !ctx.explicit && !open) return null;
  if (!open && options.some((o) => o.label === typed)) return null;
  return { from: ctx.pos - typed.length, options, validFor };
}

function source(ctx: CompletionContext): CompletionResult | null {
  const line = ctx.state.doc.lineAt(ctx.pos);
  const before = line.text.slice(0, ctx.pos - line.from);
  // Front matter (between the --- lines at the top). Found here rather than
  // from the parser, which ignores a block while a line in it is half typed.
  if (inFrontMatter(ctx, line.number)) {
    // header: {title} | {date} | _   and   title-color: "#100F0F / _
    const multi = /^\s*(header|footer|title-color|body-color|background)\s*:\s*"?(?:.*[|/]\s*)?([^\s|/"]*)$/i.exec(before);
    if (multi) return offer(ctx, multi[2], FM_VALUES[multi[1].toLowerCase()], /^[\w:{}#-]*$/);
    const kv = /^\s*([\w-]+)\s*:\s*([^\s]*)$/.exec(before);
    if (kv) {
      const values = FM_VALUES[kv[1].toLowerCase()];
      return values ? offer(ctx, kv[2], values, /^[\w:{}#-]*$/) : null;
    }
    const key = /^\s*([\w-]*)$/.exec(before);
    if (key) {
      const set = setKeys(ctx, line.number);
      return offer(ctx, key[1], FM_KEYS.filter((k) => !set.has(k.label)), /^[\w-]*$/);
    }
    return null;
  }

  // / on an empty line: the guide's examples
  const slash = /^\s*\/(\w*)$/.exec(before);
  if (slash) return offer(ctx, slash[1], GUIDE_MENU, /^\w*$/, true);
  // // layout: x
  const lay = /^\s*\/\/\s*layout\s*:\s*(\w*)$/i.exec(before);
  if (lay) return offer(ctx, lay[1], ['auto', ...LAYOUTS].map((l) => opt(l)), /^\w*$/);
  // // timer: 5:00 _
  const timer = /^\s*\/\/\s*timer\s*:\s*(\S.*?)\s+(\w*)$/i.exec(before);
  if (timer) {
    const has = timer[1].toLowerCase();
    return offer(ctx, timer[2], TIMER_WORDS.filter((w) => !new RegExp(`\\b${w.label}\\b`).test(has)), /^\w*$/);
  }
  // // focus: _   the slide's steps
  const focus = /^\s*\/\/\s*focus\s*:\s*([\d,-]*)$/i.exec(before);
  if (focus) {
    const n = shapeOf(slideAt(ctx, line.number)).steps;
    if (n < 2) return null;
    return offer(ctx, focus[1], Array.from({ length: n }, (_, i) => opt(String(i + 1), `Step ${i + 1} of ${n}`)), /^[\d,-]*$/, true);
  }
  // // directive, the ones that fit this slide first
  const dir = /^\s*\/\/\s?([\w]*)$/.exec(before);
  if (dir) {
    const shape = shapeOf(slideAt(ctx, line.number));
    const options = DIRECTIVES.map((d) => opt(d.label, d.detail, undefined, d.fits ? (d.fits(shape) ? 2 : -1) : 0));
    return offer(ctx, dir[1], options, /^\w*$/);
  }
  // ```lang
  const fence = /^\t?\s*(```|~~~)(\w*)$/.exec(before);
  if (fence) return offer(ctx, fence[2], LANGS, /^\w*$/);
  // > [!NOTE]
  const call = /^\t?\s*>\s*\[!(\w*)$/.exec(before);
  if (call) return offer(ctx, call[1], CALLOUTS, /^\w*$/);
  // ![alt](  the sample images and any image already in the deck
  const img = /!\[[^\]]*\]\(([^)\s]*)$/.exec(before);
  if (img) {
    const used = new Set<string>();
    for (const m of ctx.state.doc.toString().matchAll(/!\[[^\]]*\]\(([^)\s]+)\)/g)) used.add(m[1].replace(/#[\w,.%-]*$/, ''));
    const options = [...[...used].map((u) => opt(u, 'In this deck', `${u})`, 1)), ...SAMPLE_IMAGES.filter((s) => !used.has(s)).map((s) => opt(s, 'Sample', `${s})`))];
    return offer(ctx, img[1], options, /^[^)\s]*$/, true);
  }
  // {  an inline chart (outside code; the parser's own rule decides the rest)
  const chart = /\{([a-z]?)$/.exec(before);
  if (chart && !/`[^`]*$/.test(before)) return offer(ctx, chart[1], CHARTS, /^[a-z]*$/, true);
  return null;
}

export const completion: Extension = autocompletion({ override: [source], icons: false, activateOnTyping: true });
