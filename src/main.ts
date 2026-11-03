/**
 * main.ts — the app shell. Start learning here.
 *
 * WHAT HAPPENS WHEN THE PAGE LOADS
 *   1. The same index.html serves two windows. `#presenter` in the URL boots
 *      the presenter window (presenter.ts); anything else boots the editor.
 *   2. boot() draws the static UI (shellHTML at the bottom of this file), then
 *      decides what text to open: a shared link (#v1k… / #v1p…, or one this
 *      tab already opened), else the last deck from the library (storage.ts),
 *      else the sample deck.
 *   3. createEditor() (editor.ts) puts that text in CodeMirror. From then on
 *      the editor text is the single source of truth: settings live in its
 *      front matter, slides are derived from it, nothing else is stored.
 *
 * THE LOOP (every keystroke)
 *   type ─▶ editor onChange ─┬─▶ scheduleRender (90 ms) ─▶ renderAll()
 *                            │       parse (already done in editor state)
 *                            │       ─▶ renderSlide() per slide (render.ts, cached)
 *                            │       ─▶ fit() shrinks type until it fits
 *                            │       ─▶ strip, preview, overview, inspector, stage
 *                            ├─▶ autosave (600 ms) ─▶ deck library (IndexedDB)
 *                            │                     └▶ the .md file, if one is open
 *                            └─▶ broadcast (300 ms) ─▶ presenter window
 *
 * HOW UI EVENTS WORK
 *   Buttons carry `data-act="something"`. One click listener on the app
 *   (see "events" below) switches on that name. To add a command: put a
 *   button with a new data-act in shellHTML(), then add a `case` for it.
 *
 * Everything inside boot() shares its local variables (deck, view, slides,
 * current…) through closures; that's why most functions live inside it.
 */
import './fonts';
import './styles/app.css';
import './styles/slide.css';
import type { EditorView } from '@codemirror/view';
import { createEditor, getParsed, revealSlide, setText, markOverflow } from './editor';
import { serializeFrontMatter, renderKey, type ParsedDoc, type Settings, type SlideSource } from './parser';
import { renderSlide, fit, mount, renderNotes, numberSections, sectionList, isAgenda, ASPECTS, type SectionEntry } from './render';
import { Inspector } from './inspector';
import { Guide } from './guide';
import { injectThemeCSS, getTheme } from './themes';
import { FileStore, kvGet, kvSet, kvDel, download, listDecks, getDeck, putDeck, deleteDeck, newDeckId, persistStorage, type Deck, type Draft } from './storage';
import { Stage } from './present';
import { bootPresenter, channelName, type Msg } from './presenter';
import { icons } from './icons';
import { slideVars } from './badges';
import { onHighlighterReady } from './markdown';
import { parseShareFragment, decodeDeck, encodeDeck, ShareError, type SharedDeck } from './share';
import { ShareDialog, askPassword, showLinkError } from './share-ui';
import { zip } from './zip';
import sample from './sample.md?raw';

injectThemeCSS();

/**
 * A deck opened from a link is kept in sessionStorage: this tab only, never
 * the library. Declared up here because boot() reads it before its first await.
 */
const SHARED_KEY = 'cue.shared';

// Two apps, one page: the presenter window opens this same URL with #presenter&ch=….
if (location.hash.startsWith('#presenter')) {
  bootPresenter();
} else {
  boot().catch(bootFailed);
}

/**
 * boot() threw before the editor existed (storage refused to open, a corrupt
 * record…). Say so instead of leaving an empty shell, and keep the way to
 * a copy of the decks open: it only needs the library, not the editor.
 */
function bootFailed(err: unknown) {
  console.error(err);
  const app = document.getElementById('app')!;
  const box = document.createElement('div');
  box.className = 'boot-error';
  box.setAttribute('role', 'alert');
  const h = document.createElement('h1');
  h.textContent = 'Cue couldn’t start';
  const p = document.createElement('p');
  p.textContent = `${err instanceof Error ? err.message : String(err)}. Reload to try again, or close other Cue tabs first.`;
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = 'Download all decks';
  b.onclick = () => downloadLibrary().catch((e) => (p.textContent = `Couldn’t read the library: ${e instanceof Error ? e.message : e}`));
  box.append(h, p, b);
  app.replaceChildren(box);
}

/**
 * Every library deck as a zip of .md files (the menu's "Download all decks",
 * and the way out when Cue can't start). Returns how many it packed.
 */
async function downloadLibrary(): Promise<number> {
  const decks = await listDecks();
  if (!decks.length) return 0;
  const used = new Set<string>();
  const entries = decks.map((d) => {
    const base = deckLabel(d).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').replace(/^[.\s]+/, '').trim().slice(0, 100) || 'Untitled';
    let name = `${base}.md`;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base} ${n}.md`;
    used.add(name.toLowerCase());
    return { name, text: d.text, date: new Date(d.savedAt) };
  });
  const day = new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD
  download(`Cue decks ${day}.zip`, zip(entries));
  return decks.length;
}

const SAMPLE_NAME = 'Welcome to Cue.md';

/** The deck to open at start: the last one used, else the most recent. */
async function loadStartDeck(): Promise<Deck | null> {
  const id = await kvGet<string>('current-deck');
  const byId = id ? await getDeck(id) : undefined;
  if (byId) return byId;
  const all = await listDecks();
  if (all.length) return all[0];
  // First run with the library: bring over the single draft (and the one a
  // shared link set aside) from before it existed.
  const migrated: Deck[] = [];
  const legacyHandle = await new FileStore().legacyHandle();
  for (const [key, handle] of [['draft', legacyHandle], ['draft-previous', null]] as const) {
    const d = await kvGet<Draft>(key);
    if (!d?.text?.trim()) continue;
    const at = d.savedAt || Date.now();
    const deck: Deck = { id: newDeckId(), name: d.name || 'Untitled.md', text: d.text, createdAt: at, savedAt: at, handle };
    if (await putDeck(deck)) migrated.push(deck);
  }
  // Done with the old keys. Without this, emptying the library would bring the
  // old draft back on the next load.
  await Promise.all(['draft', 'draft-previous', 'handle'].map(kvDel));
  if (!migrated.length) return null;
  const first = migrated.sort((a, b) => b.savedAt - a.savedAt)[0];
  await kvSet('current-deck', first.id);
  return first;
}

/** A deck's name in lists. Unnamed decks go by their first # heading. */
function deckLabel(d: Deck): string {
  const name = d.name.replace(/\.(md|markdown|txt)$/i, '');
  if (name !== 'Untitled' || d.handle) return name;
  const title = /^#\s+(.+)$/m.exec(d.text)?.[1]?.replace(/[*_`]/g, '').trim();
  return title && title !== 'Untitled' ? title : name;
}

/** "just now", "5 min ago", "3 h ago", "yesterday", "Oct 3" */
function ago(t: number): string {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 172800) return 'yesterday';
  return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/**
 * What New starts with: nothing, so the editor's placeholder shows how to
 * begin. Default settings need no front matter; the Design panel adds it.
 */
const BLANK_DOC = '';

/** Builds the editor app. Runs once; everything below shares its local state. */
async function boot() {
  const app = document.getElementById('app')!;
  app.innerHTML = shellHTML();
  const $ = <T extends HTMLElement = HTMLElement>(s: string) => app.querySelector(s) as T;
  const shell = $('.shell');

  /* ---------------- shared links ---------------- */
  // A deck opened from a link lives only in this tab until it is saved, so
  // the recipient's own draft and files are never overwritten.
  const shared = await openSharedLink();
  let sharedMode = !!shared;

  /* ---------------- state ---------------- */
  const files = new FileStore();
  // The deck being edited. null until a new deck (or the sample) is first edited.
  let deck: Deck | null = sharedMode ? null : await loadStartDeck();
  // Reopen the last deck; start with the sample deck when there is none (or it's empty).
  const initialText = shared?.text ?? (deck?.text?.trim() ? deck.text : sample);
  if (shared) files.name = shared.name;
  else if (deck) files.use(deck.name, deck.handle);
  else files.name = SAMPLE_NAME;

  let parsed: ParsedDoc;
  let slides: HTMLElement[] = [];
  let current = 0;
  let view: EditorView;
  const cache = new Map<string, HTMLElement>();
  const stage = new Stage();
  // This tab's presenter channel. A new id on every load (not kept in
  // sessionStorage, which a duplicated tab would copy); a reload closes the
  // old presenter window anyway ('bye').
  const channelId = newDeckId();
  const channel = new BroadcastChannel(channelName(channelId));
  let inspector: Inspector | null = null;

  /* ---------------- rendering ---------------- */
  // Slides are cached by their content + settings, so typing on slide 7
  // re-renders only slide 7. Changing a setting changes every key, so a theme
  // switch re-renders everything.
  // Agendas also depend on the deck's section titles.
  const keyFor = (s: SlideSource, p: ParsedDoc, sections?: SectionEntry[]) => JSON.stringify([renderKey(s), p.title, p.settings, sections ?? null]);
  let sections: SectionEntry[] = [];

  function renderAll() {
    parsed = getParsed(view);
    const opts = { settings: parsed.settings, deckTitle: parsed.title, total: parsed.slides.length };
    const nextCache = new Map<string, HTMLElement>();
    const make = (s: SlideSource, secs?: SectionEntry[]) => {
      const key = keyFor(s, parsed, secs);
      let node = cache.get(key);
      if (!node) {
        node = renderSlide(s, { ...opts, sections: secs });
        fit(node);
      }
      nextCache.set(key, node);
      return node;
    };
    // Agendas list the section slides, so they're made last
    const first = parsed.slides.map((s) => (isAgenda(s) ? null : make(s)));
    sections = sectionList(first);
    slides = first.map((n, i) => n ?? make(parsed.slides[i], sections));
    numberSections(slides);
    markOverflow(view, slides.flatMap((n, i) => (n.dataset.overflow ? [i] : [])));
    cache.clear();
    nextCache.forEach((v, k) => cache.set(k, v));
    current = Math.min(current, slides.length - 1);
    shell.dataset.appearance = parsed.settings.appearance;
    renderStrip();
    renderPreview();
    if (shell.dataset.view === 'slides') renderOverview();
    inspector?.sync();
    stage.update(slides, parsed.settings);
  }

  // Debounce: renders at most every 90 ms while typing.
  let renderTimer = 0;
  const scheduleRender = (delay = 90) => {
    clearTimeout(renderTimer);
    renderTimer = window.setTimeout(renderAll, delay);
  };

  // Syntax colors load on demand; re-render when they arrive.
  onHighlighterReady(() => {
    cache.clear();
    inspector?.invalidateThumbs();
    scheduleRender(0);
  });

  // Re-measure once web fonts arrive, since metrics change.
  document.fonts?.addEventListener?.('loadingdone', () => {
    cache.clear();
    inspector?.invalidateThumbs();
    scheduleRender(30);
  });

  function renderStrip() {
    const strip = $('.strip-list');
    const scroll = strip.scrollTop;
    strip.replaceChildren(
      ...slides.map((node, i) => {
        const b = document.createElement('button');
        b.className = 'thumb' + (i === current ? ' is-current' : '') + (node.dataset.overflow ? ' is-overflow' : '');
        b.dataset.i = String(i);
        b.setAttribute('aria-label', `Slide ${i + 1}`);
        b.setAttribute('style', slideVars(i, slides.length));
        b.innerHTML = `<span class="thumb-num">${i + 1}</span><div class="frame"></div>`;
        mount(b.querySelector('.frame')!, node.cloneNode(true) as HTMLElement, parsed.settings);
        return b;
      }),
    );
    strip.scrollTop = scroll;
  }

  function markCurrent() {
    app.querySelectorAll('.thumb').forEach((t) => t.classList.toggle('is-current', Number((t as HTMLElement).dataset.i) === current));
    const cur = app.querySelector('.strip-list .thumb.is-current') as HTMLElement | null;
    cur?.scrollIntoView({ block: 'nearest' });
  }

  function renderPreview() {
    const node = slides[current];
    if (!node) return;
    const frame = $('.preview-frame');
    mount(frame, node.cloneNode(true) as HTMLElement, parsed.settings);
    // Size the frame to fit the available box in both dimensions
    const box = $('.preview-stage');
    const { w, h } = ASPECTS[parsed.settings.aspect];
    const fitFrame = () => {
      const bw = box.clientWidth;
      const bh = box.clientHeight;
      const width = Math.min(bw, (bh * w) / h);
      frame.style.width = `${Math.floor(width)}px`;
    };
    fitFrame();
    ((box as any).__ro as ResizeObserver | undefined)?.disconnect();
    const ro = new ResizeObserver(fitFrame);
    ro.observe(box);
    (box as any).__ro = ro;

    const src = parsed.slides[current];
    $('.pm-pos').textContent = `${current + 1} of ${slides.length}`;
    $('.pm-layout').textContent = node.dataset.layout === 'blank' ? 'Empty slide' : `${cap(node.dataset.layout!)} layout${src.layoutHint ? '' : ' · auto'}`;
    const warn = $('.pm-warn');
    warn.hidden = !node.dataset.overflow;
    warn.textContent = 'Too much for one slide. Split it with ---';
    $('.preview-notes').innerHTML = src.notesMd ? renderNotes(src.notesMd) : '<p class="muted">No speaker notes. Paragraphs without a tab become notes.</p>';
  }

  function renderOverview() {
    const grid = $('.overview-grid');
    grid.replaceChildren(
      ...slides.map((node, i) => {
        const b = document.createElement('button');
        b.className = 'ov-card' + (i === current ? ' is-current' : '');
        b.dataset.i = String(i);
        b.innerHTML = `<div class="frame"></div><span class="ov-num">${i + 1}</span>`;
        mount(b.querySelector('.frame')!, node.cloneNode(true) as HTMLElement, parsed.settings);
        return b;
      }),
    );
  }

  /** Make slide i current. reveal: move the editor cursor there. broadcast: tell the presenter window. */
  function goto(i: number, opts: { reveal?: boolean; broadcast?: boolean } = {}) {
    const next = Math.max(0, Math.min(slides.length - 1, i));
    if (next === current && !opts.reveal) return;
    current = next;
    markCurrent();
    renderPreview();
    inspector?.sync();
    if (opts.reveal) revealSlide(view, current);
    if (opts.broadcast) channel.postMessage({ type: 'goto', index: current } satisfies Msg);
  }

  /* ---------------- editor ---------------- */
  // Three timers hang off every change: render (90 ms), autosave (600 ms) and
  // presenter sync (300 ms). `loading` marks programmatic text swaps (switching
  // decks) so they don't count as edits.
  let saveTimer = 0;
  let broadcastTimer = 0;
  let dirty = false; // edits not yet written to the library
  let loading = false; // replacing the text programmatically (switching decks)
  view = createEditor($('.editor'), initialText, {
    onChange: (text) => {
      scheduleRender();
      if (!loading) {
        if (autoName) applyAutoName();
        setStatus('Edited');
        dirty = true;
        clearTimeout(saveTimer);
        saveTimer = window.setTimeout(() => autosave(text), 600);
      }
      clearTimeout(broadcastTimer);
      broadcastTimer = window.setTimeout(() => channel.postMessage({ type: 'state', text, index: current } satisfies Msg), 300);
    },
    onCursorSlide: (i) => {
      if (slides.length) goto(i);
      else current = i;
    },
  });
  renderAll();
  setDocName();
  setStatus(sharedMode ? sharedStatus() : deck ? 'Restored' : 'Not saved yet');
  $('.shared-pill').hidden = !sharedMode;
  markSharedEdits();

  /* ---------------- deck library (storage.ts) ---------------- */
  // `deck` is the library record being edited, or null for a deck that hasn't
  // been saved yet (a fresh New, the sample, a shared link). persistCurrent()
  // creates the record on the first real edit.

  /**
   * Stop treating the open deck as a shared one. Whatever is saved next becomes
   * a new deck in the library; nothing already there is touched.
   */
  function leaveSharedMode() {
    if (!sharedMode) return;
    sharedMode = false;
    deck = null;
    clearHash();
    sessionRemove(SHARED_KEY);
    $('.shared-pill').hidden = true;
  }

  /** True when the shared deck has edits that exist only in this tab. */
  function sharedEdited(): boolean {
    return sharedMode && !!shared && view.state.doc.toString() !== shared.markdown;
  }
  function sharedStatus(): string {
    return sharedEdited() ? 'Edited · Save a copy to keep it' : 'Opened from a link';
  }
  /** Highlight "Save a copy" once there's something to lose. */
  function markSharedEdits() {
    $('.shared-pill [data-act="save-as"]').classList.toggle('is-nudge', sharedEdited());
  }
  /** Keep the shared deck (and edits to it) for this tab only, so a reload doesn't lose it. */
  function rememberShared() {
    if (!sharedMode || !shared) return;
    sessionSet(SHARED_KEY, { name: files.name, markdown: shared.markdown, text: view.state.doc.toString() } satisfies SharedSession);
  }

  /** Close the shared deck and go back to your own. Asks first if it has edits. */
  async function closeShared(force = false) {
    if (!force && sharedEdited()) {
      toast('Your edits to this shared deck aren’t saved.', { label: 'Close anyway', run: () => closeShared(true) });
      return;
    }
    leaveSharedMode();
    deck = await loadStartDeck();
    if (deck) files.use(deck.name, deck.handle);
    else {
      files.forget();
      files.name = SAMPLE_NAME;
    }
    loadText(deck?.text?.trim() ? deck.text : sample);
    syncAutoName();
    setStatus(!deck ? 'Not saved yet' : deck.handle ? `Saved · ${stripExt(deck.name)}` : 'Saved in browser');
  }

  // Reloading or closing the tab would lose edits to a shared deck. Browsers
  // show their own wording here; the highlighted "Save a copy" says the rest.
  window.addEventListener('beforeunload', (e) => {
    if (!sharedEdited()) return;
    e.preventDefault();
    e.returnValue = '';
  });

  window.addEventListener('hashchange', () => {
    try {
      if (parseShareFragment(location.hash)) location.reload();
    } catch {
      location.reload();
    }
  });

  const shareDialog = new ShareDialog($('[data-act="share"]'), {
    deck: () => ({ name: files.name, markdown: view.state.doc.toString() }),
    download: () => download(files.name, view.state.doc.toString()),
  });

  /** Write the open deck to the library (creating its entry on first save). */
  async function persistCurrent(text = view.state.doc.toString()): Promise<boolean> {
    if (sharedMode) return false;
    dirty = false;
    // An untouched blank page or sample isn't worth a library entry
    if (!deck && (text === BLANK_DOC || text === sample)) return true;
    const now = Date.now();
    if (!deck) deck = { id: newDeckId(), name: files.name, text, createdAt: now, savedAt: now, handle: files.handle };
    else Object.assign(deck, { name: files.name, text, savedAt: now, handle: files.handle });
    const ok = await putDeck(deck);
    if (ok) {
      await kvSet('current-deck', deck.id);
      persistStorage();
    }
    return ok;
  }

  /** Save any pending edits now (before switching decks or leaving the page). */
  async function flushSave() {
    clearTimeout(saveTimer);
    if (dirty) await autosave(view.state.doc.toString());
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushSave();
  });
  // A reload can come before the autosave timer: keep the shared deck's latest text.
  window.addEventListener('pagehide', () => rememberShared());

  /** Replace the editor's text without counting it as an edit. */
  function loadText(text: string) {
    loading = true;
    try {
      setText(view, text);
    } finally {
      loading = false;
    }
    dirty = false;
    current = 0;
    setDocName();
    renderAll();
    revealSlide(view, 0);
  }

  async function switchToDeck(id: string) {
    if (deck?.id === id && !sharedMode) return;
    await flushSave();
    const d = await getDeck(id);
    if (!d) {
      toast('That deck is no longer here.');
      return;
    }
    leaveSharedMode();
    deck = d;
    files.use(d.name, d.handle);
    loadText(d.text);
    syncAutoName();
    await kvSet('current-deck', d.id);
    setStatus(d.handle ? `Saved · ${stripExt(d.name)}` : 'Saved in browser');
  }

  async function removeDeck(id: string) {
    const d = await getDeck(id);
    if (!d) return;
    await deleteDeck(id);
    if (deck?.id === id) {
      // Deleting the open deck: move to the next most recent one, or a blank page
      clearTimeout(saveTimer);
      dirty = false;
      deck = null;
      const next = (await listDecks())[0];
      if (next) await switchToDeck(next.id);
      else {
        files.forget();
        loadText(BLANK_DOC);
        syncAutoName();
        setStatus('Not saved yet');
      }
    }
    refreshRecent();
    toast(`Deleted “${deckLabel(d)}”`, {
      label: 'Undo',
      run: async () => {
        await putDeck(d);
        refreshRecent();
        toast(`Restored “${deckLabel(d)}”`);
      },
    });
  }

  let disarmTimer = 0;
  function disarmDelete() {
    clearTimeout(disarmTimer);
    app.querySelectorAll<HTMLElement>('.recent-del.is-armed').forEach((b) => {
      b.classList.remove('is-armed');
      b.innerHTML = icons.close;
      b.title = 'Delete';
      b.closest('.recent-row')?.classList.remove('is-arming');
    });
  }
  function armDelete(btn: HTMLElement) {
    disarmDelete();
    const row = btn.closest<HTMLElement>('.recent-row')!;
    btn.classList.add('is-armed');
    btn.innerHTML = icons.trash;
    btn.title = 'Click again to delete';
    row.classList.add('is-arming');
    row.addEventListener('mouseleave', disarmDelete, { once: true });
    disarmTimer = window.setTimeout(disarmDelete, 4000);
  }
  function confirmDelete(btn: HTMLElement, id: string) {
    clearTimeout(disarmTimer);
    const row = btn.closest<HTMLElement>('.recent-row')!;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    row.style.setProperty('--row-h', `${row.offsetHeight}px`);
    void row.offsetHeight; // commit the fixed height so it can animate to 0
    row.classList.add('is-leaving');
    window.setTimeout(() => removeDeck(id), reduce ? 0 : 340);
  }

  async function refreshRecent() {
    const box = $('.menu-recent');
    const list = $('.menu-recent-list');
    const decks = await listDecks();
    box.hidden = decks.length === 0;
    list.replaceChildren(
      ...decks.map((d) => {
        const row = document.createElement('div');
        row.className = 'recent-row';
        const open = document.createElement('button');
        open.setAttribute('role', 'menuitem');
        open.className = 'recent-item' + (d.id === deck?.id && !sharedMode ? ' is-current' : '');
        open.dataset.act = 'open-deck';
        open.dataset.id = d.id;
        const name = document.createElement('span');
        name.className = 'recent-name';
        name.textContent = deckLabel(d);
        const time = document.createElement('span');
        time.className = 'recent-time';
        time.textContent = ago(d.savedAt);
        open.append(name, time);
        open.title = `${deckLabel(d)} · edited ${new Date(d.savedAt).toLocaleString()}`;
        const del = document.createElement('button');
        del.className = 'recent-del';
        del.dataset.act = 'delete-deck';
        del.dataset.id = d.id;
        del.setAttribute('aria-label', `Delete ${stripExt(d.name)}`);
        del.title = 'Delete';
        del.innerHTML = icons.close;
        row.append(open, del);
        return row;
      }),
    );
  }

  async function autosave(text: string) {
    if (sharedMode) {
      rememberShared();
      setStatus(sharedStatus());
      markSharedEdits();
      return;
    }
    const target = deck?.id ?? null;
    const handle = files.handle;
    const stored = await persistCurrent(text);
    // The deck changed while the library write was in flight (Recent, New,
    // Open): this text belongs to the old deck, so don't write it to the new file.
    if (target !== null && deck?.id !== target) return;
    if (files.handle !== handle) return;
    if (files.handle && (await files.canWriteSilently())) {
      try {
        await files.write(text);
        setStatus('Saved');
        return;
      } catch {
        /* fall back to draft status */
      }
    }
    setStatus(!stored ? 'Couldn’t save in this browser' : files.handle ? 'Saved in browser · ⌘S to write file' : 'Saved in browser');
  }

  function setStatus(s: string) {
    $('.doc-status').textContent = s;
  }
  /* ---------------- rename ---------------- */
  const nameInput = $<HTMLInputElement>('.doc-name-input');
  const nameButton = $<HTMLButtonElement>('.doc-name-text');
  const stripExt = (n: string) => n.replace(/\.(md|markdown|txt)$/i, '');

  function startRename() {
    nameInput.value = stripExt(files.name);
    nameButton.hidden = true;
    nameInput.hidden = false;
    sizeNameInput();
    nameInput.focus();
    nameInput.select();
  }
  function sizeNameInput() {
    nameInput.style.width = `${Math.max(6, Math.min(40, nameInput.value.length + 2))}ch`;
  }
  async function finishRename(commit: boolean) {
    if (nameInput.hidden) return;
    nameInput.hidden = true;
    nameButton.hidden = false;
    // File-name safe: no path separators or reserved characters
    const clean = nameInput.value.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!commit || !clean || clean === stripExt(files.name)) return;
    const ext = /\.(md|markdown|txt)$/i.exec(files.name)?.[0] ?? '.md';
    const result = await files.rename(clean + ext);
    if (result === 'unsupported') {
      toast('This browser can’t rename the file on disk. Use Save as… to save it under a new name.');
      return;
    }
    setDocName();
    autoName = false; // named by hand: stop following the first heading
    if (sharedMode) rememberShared();
    else await persistCurrent();
    toast(files.handle ? `Renamed file to ${files.name}` : `Renamed to ${stripExt(files.name)}`);
  }
  nameInput.addEventListener('input', sizeNameInput);
  nameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      finishRename(true);
      view.focus();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      finishRename(false);
      view.focus();
    }
  });
  nameInput.addEventListener('blur', () => finishRename(true));

  /* ---------------- names from the first heading ---------------- */
  // A deck that lives only in this browser is named after its first # heading
  // until it's renamed by hand. A real .md file on disk is never renamed this
  // way, and neither is a shared deck.
  let autoName = false;

  /** The first # heading, cleaned up to work as a file name. */
  function headingName(): string {
    return getParsed(view)
      .title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80)
      .replace(/[.\s]+$/, '');
  }
  /** After opening a deck: should its name follow the heading? */
  function syncAutoName() {
    const stem = stripExt(files.name);
    autoName = !sharedMode && !files.handle && (stem === 'Untitled' || stem === stripExt(SAMPLE_NAME) || stem === headingName());
    applyAutoName();
  }
  /** Rename to the heading. Not an edit: the new name is stored with the next save. */
  function applyAutoName() {
    if (!autoName || sharedMode || files.handle || !nameInput.hidden) return;
    const n = headingName();
    if (!n || `${n}.md` === files.name) return;
    files.name = `${n}.md`;
    setDocName();
  }
  syncAutoName();

  function setDocName() {
    $('.doc-name-text').textContent = files.name.replace(/\.(md|markdown|txt)$/i, '');
    document.title = `${files.name.replace(/\.(md|markdown|txt)$/i, '')} · Cue`;
  }

  /* ---------------- settings live in front matter ---------------- */
  // The Design panel never stores settings itself: it calls updateSettings,
  // which rewrites the front matter block at the top of the text. Undo, save
  // and share therefore include settings for free.
  function updateSettings(patch: Partial<Settings>) {
    const p = getParsed(view);
    const s = { ...p.settings, ...patch };
    const fm = serializeFrontMatter(s);
    const doc = view.state.doc;
    if (p.frontMatter) {
      view.dispatch({ changes: { from: 0, to: doc.line(p.frontMatter.to).to, insert: fm } });
    } else {
      view.dispatch({ changes: { from: 0, to: 0, insert: fm + '\n\n' } });
    }
    renderAll();
  }

  function setLayoutHint(layout: string) {
    const p = getParsed(view);
    const s = p.slides[current];
    const doc = view.state.doc;
    // Look for an existing layout comment inside the slide
    for (let ln = s.startLine; ln < s.endLine; ln++) {
      const line = doc.line(ln + 1);
      if (/^\s*\/\/\s*layout\s*:/i.test(line.text)) {
        const to = layout === 'auto' ? Math.min(line.to + 1, doc.length) : line.to;
        view.dispatch({ changes: { from: line.from, to, insert: layout === 'auto' ? '' : `// layout: ${layout}` } });
        renderAll();
        return;
      }
    }
    if (layout === 'auto') return;
    // Insert after leading blank lines of the slide
    let ln = s.startLine;
    while (ln < s.endLine - 1 && doc.line(ln + 1).text.trim() === '') ln++;
    const at = doc.line(Math.min(ln + 1, doc.lines)).from;
    view.dispatch({ changes: { from: at, insert: `// layout: ${layout}\n` } });
    renderAll();
  }

  /* ---------------- inspector ---------------- */
  // The Design panel (inspector.ts) reads state through these callbacks and
  // writes through update/setLayout. It never touches the editor directly.
  inspector = new Inspector($('.inspector:not(.guide)'), {
    settings: () => parsed.settings,
    slide: () => parsed.slides[current],
    deckTitle: () => parsed.title,
    total: () => slides.length,
    sections: () => sections,
    current: () => current,
    update: (patch) => updateSettings(patch),
    setLayout: (layout) => setLayoutHint(layout),
    insert: (code) => insertSnippet(code),
  });

  function toggleInspector(force?: boolean) {
    const ins = $('.inspector:not(.guide)');
    const open = force ?? ins.hidden;
    ins.hidden = !open;
    $('[data-act="theme"]').setAttribute('aria-expanded', String(open));
    if (open) {
      toggleGuide(false);
      inspector?.sync();
    }
  }

  /* ---------------- Markdown guide (guide.ts) ---------------- */
  // Clicking an example inserts it at the cursor, on lines of its own.
  function insertSnippet(code: string) {
    const st = view.state;
    const line = st.doc.lineAt(st.selection.main.head);
    const blank = !line.text.trim();
    const prev = line.number > 1 ? st.doc.line(line.number - 1).text.trim() : '';
    const next = line.number < st.doc.lines ? st.doc.line(line.number + 1).text.trim() : '';
    const insert = blank ? `${prev ? '\n' : ''}${code}${next ? '\n' : ''}` : `\n\n${code}${next ? '\n' : ''}`;
    const from = blank ? line.from : line.to;
    view.dispatch({ changes: { from, to: blank ? line.to : from, insert }, selection: { anchor: from + insert.length - (next ? 1 : 0) }, scrollIntoView: true, userEvent: 'input' });
    view.focus();
  }
  const guide = new Guide($('.guide'), insertSnippet);
  function toggleGuide(force?: boolean) {
    const open = force ?? !guide.open;
    guide.toggle(open);
    $('[data-act="guide"]').setAttribute('aria-expanded', String(open));
    if (open) toggleInspector(false);
  }

  /* ---------------- views ---------------- */
  function setView(v: 'write' | 'split' | 'slides') {
    shell.dataset.view = v;
    app.querySelectorAll<HTMLButtonElement>('[data-view]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.view === v)));
    if (v === 'slides') renderOverview();
    else {
      renderPreview();
      requestAnimationFrame(() => view.focus());
    }
  }
  // Always start in Split view: script, slide strip and preview side by side.
  setView('split');

  /* ---------------- present ---------------- */
  // Present mode (present.ts) reuses the rendered slide nodes. The presenter
  // window is a separate page that talks to this one over a BroadcastChannel:
  // it says 'hello', we answer with the full text ('state'); either side sends
  // 'goto' when the slide changes.
  stage.onChange = (i) => goto(i, { broadcast: true });
  stage.onClose = () => view.focus();

  function present(from = current) {
    if (!slides.length) return;
    stage.askWeb = sharedMode;
    stage.open(slides, parsed.settings, from);
  }

  function presenterView() {
    const w = window.open(`${location.pathname}${location.search}#presenter&ch=${channelId}`, `cue-presenter-${channelId}`, 'popup,width=1280,height=800');
    if (!w) toast('Allow pop-ups for this site to open presenter view.');
    present();
  }

  channel.onmessage = (e: MessageEvent<Msg>) => {
    const m = e.data;
    if (m.type === 'hello') channel.postMessage({ type: 'state', text: view.state.doc.toString(), index: current } satisfies Msg);
    if (m.type === 'goto') {
      if (stage.isOpen) stage.go(m.index, false, true);
      goto(m.index);
    }
  };
  // pagehide, not beforeunload: the latter can still be cancelled (see shared decks).
  window.addEventListener('pagehide', () => channel.postMessage({ type: 'bye' } satisfies Msg));

  /* ---------------- file actions ---------------- */
  async function doOpen() {
    await flushSave();
    const opened = { handle: files.handle, name: files.name };
    const r = await files.open();
    if (!r) {
      files.use(opened.name, opened.handle); // cancelled: stay on the current deck
      return;
    }
    leaveSharedMode();
    // Reopening a file that's already in the library continues that deck
    let existing: Deck | null = null;
    if (files.handle) {
      for (const d of await listDecks()) {
        if (d.handle && (await (d.handle as any).isSameEntry?.(files.handle).catch(() => false))) {
          existing = d;
          break;
        }
      }
    }
    deck = existing;
    loadText(r.text);
    syncAutoName();
    await persistCurrent(r.text);
    setStatus(files.handle ? 'Saved' : 'Opened · edits are saved in this browser');
  }
  /**
   * "Save a copy" on a shared deck: keep it in this browser's library, under
   * the sender's name, and let autosave take over. No file dialog and no
   * download; ⌘S / Save as… still write a file afterwards.
   */
  async function keepSharedCopy() {
    if (!sharedMode) return;
    const text = view.state.doc.toString();
    leaveSharedMode();
    files.forget();
    files.name = shared?.name ?? 'Untitled.md';
    setDocName();
    syncAutoName();
    const ok = await persistCurrent(text);
    refreshRecent();
    setStatus(ok ? 'Saved in browser' : 'Couldn’t save in this browser');
    toast(ok ? `Saved ${stripExt(files.name)} to Recent` : 'Couldn’t save in this browser');
  }
  async function doSave(as = false) {
    const text = view.state.doc.toString();
    const r = as ? await files.saveAs(text) : await files.save(text);
    if (r === 'cancelled') return;
    leaveSharedMode();
    setDocName();
    await persistCurrent(text);
    setStatus(r === 'file' ? 'Saved' : 'Downloaded');
    toast(r === 'file' ? `Saved ${files.name}` : `Downloaded ${files.name}`);
  }
  /** Start a fresh deck. The current one stays in the library (menu → Recent). */
  async function doNew(text = BLANK_DOC, name = 'Untitled.md') {
    await flushSave();
    leaveSharedMode();
    deck = null;
    files.forget();
    files.name = name;
    loadText(text);
    syncAutoName();
    setStatus('Not saved yet');
  }
  /**
   * Every deck in the library as .md files in one zip. Browser storage can be
   * cleared (Safari does it after 7 days without a visit), so this is how
   * people keep a copy or move their decks to another browser.
   */
  async function downloadAll() {
    await flushSave();
    const n = await downloadLibrary();
    if (!n) {
      toast('There are no saved decks yet.');
      return;
    }
    toast(`Downloaded ${n} ${n === 1 ? 'deck' : 'decks'}`);
  }

  function doPrint() {
    const root = document.getElementById('print-root') ?? document.body.appendChild(Object.assign(document.createElement('div'), { id: 'print-root' }));
    const { w, h } = ASPECTS[parsed.settings.aspect];
    root.replaceChildren(
      ...slides.map((s) => {
        const page = document.createElement('div');
        page.className = 'print-page';
        page.appendChild(s.cloneNode(true));
        return page;
      }),
    );
    let style = document.getElementById('print-page-size');
    if (!style) style = document.head.appendChild(Object.assign(document.createElement('style'), { id: 'print-page-size' }));
    style.textContent = `@page { size: ${w}px ${h}px; margin: 0; }`;
    window.print();
  }

  /* ---------------- events ---------------- */
  // One delegated listener for every [data-act] button in the app. To add a
  // command: give a button data-act="my-thing" in shellHTML(), then add
  // `case 'my-thing':` below.
  app.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const btn = target.closest<HTMLElement>('button, [data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    if (btn.dataset.view) setView(btn.dataset.view as any);
    if (btn.classList.contains('thumb')) goto(Number(btn.dataset.i), { reveal: true, broadcast: true });
    if (btn.classList.contains('ov-card')) {
      goto(Number(btn.dataset.i), { broadcast: true });
      if ((e as MouseEvent).detail >= 2) present(Number(btn.dataset.i));
    }
    if (act !== 'menu' && !target.closest('.menu')) closeMenu();
    switch (act) {
      case 'play':
        present();
        break;
      case 'presenter':
        presenterView();
        break;
      case 'rename':
        startRename();
        break;
      case 'share':
        closeMenu();
        shareDialog.toggle();
        break;
      case 'leave-shared':
        closeShared();
        break;
      case 'theme':
        toggleInspector();
        break;
      case 'close-inspector':
        toggleInspector(false);
        break;
      case 'menu':
        toggleMenu();
        break;
      case 'new':
        closeMenu();
        // A blank page opens the Markdown guide, so people can build slides
        // by clicking examples. Not on phones, where the panel would cover
        // the editor.
        doNew().then(() => {
          if (!matchMedia('(max-width: 760px)').matches) toggleGuide(true);
        });
        break;
      case 'open':
        closeMenu();
        doOpen();
        break;
      case 'save':
        closeMenu();
        doSave();
        break;
      case 'save-as':
        closeMenu();
        if (sharedMode && btn?.closest('.shared-pill')) keepSharedCopy();
        else doSave(true);
        break;
      case 'download':
        closeMenu();
        download(files.name, view.state.doc.toString());
        break;
      case 'download-all':
        closeMenu();
        downloadAll();
        break;
      case 'print':
        closeMenu();
        doPrint();
        break;
      case 'sample':
        closeMenu();
        doNew(sample, SAMPLE_NAME);
        break;
      case 'open-deck':
        closeMenu();
        if (btn.dataset.id) switchToDeck(btn.dataset.id);
        break;
      case 'delete-deck':
        // Two steps: × arms the button (it turns into a red trash can), the trash deletes
        if (!btn.dataset.id) break;
        if (btn.classList.contains('is-armed')) confirmDelete(btn, btn.dataset.id);
        else armDelete(btn);
        break;
      case 'beta':
        toggleBeta();
        break;
      case 'credit':
        closeMenu(); // the link itself opens the repository in a new tab
        break;
      case 'help':
        closeMenu();
        toggleGuide(true);
        break;
      case 'guide':
        toggleGuide();
        break;
      case 'close-guide':
        toggleGuide(false);
        break;
    }
  });
  app.addEventListener('dblclick', (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('.thumb, .preview-frame');
    if (t) present(t.dataset.i ? Number(t.dataset.i) : current);
  });

  function toggleMenu() {
    const m = $('.menu');
    m.hidden = !m.hidden;
    if (!m.hidden) refreshRecent();
    $('[data-act="menu"]').setAttribute('aria-expanded', String(!m.hidden));
  }
  function toggleBeta(force?: boolean) {
    const pop = $('.beta-pop');
    const open = force ?? pop.hidden;
    pop.hidden = !open;
    $('[data-act="beta"]').setAttribute('aria-expanded', String(open));
    if (open) closeMenu();
  }
  document.addEventListener('pointerdown', (e) => {
    const t = e.target as HTMLElement;
    if (!$('.beta-pop').hidden && !t.closest('.beta-pop, [data-act="beta"]')) toggleBeta(false);
    // Clicking anywhere outside the menu closes it (the toast's Undo included)
    if (!$('.menu').hidden && !t.closest('.menu, [data-act="menu"], .toast')) closeMenu();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('.beta-pop').hidden) toggleBeta(false);
  });

  function closeMenu() {
    $('.menu').hidden = true;
    $('[data-act="menu"]').setAttribute('aria-expanded', 'false');
  }

  window.addEventListener('keydown', (e) => {
    if (stage.isOpen) return;
    const mod = e.metaKey || e.ctrlKey;
    const k = e.key.toLowerCase();
    if (mod && k === 's') {
      e.preventDefault();
      doSave(e.shiftKey);
    } else if (mod && k === 'o') {
      e.preventDefault();
      doOpen();
    } else if (mod && k === 'enter') {
      e.preventDefault();
      if (e.shiftKey) presenterView();
      else present();
    } else if (mod && k === 'p') {
      e.preventDefault();
      doPrint();
    } else if (mod && e.altKey && ['1', '2', '3'].includes(e.key)) {
      e.preventDefault();
      setView((['write', 'split', 'slides'] as const)[Number(e.key) - 1]);
    } else if (k === 'escape') {
      closeMenu();
      toggleInspector(false);
    }
  });

  // Debug handle for the browser console and automated tests, e.g.
  //   __cue.updateSettings({ theme: 'nothing' })   __cue.goto(3)   __cue.slides
  (window as any).__cue = { share: { encodeDeck, decodeDeck, parseShareFragment }, view, get parsed() { return parsed; }, get slides() { return slides; }, goto, updateSettings, present, getTheme };
}

/* ---------------- helpers ---------------- */

function clearHash() {
  history.replaceState(null, '', location.pathname + location.search);
}

/** A deck opened from a link, as kept in sessionStorage under SHARED_KEY. */
interface SharedSession {
  name: string;
  /** what the link carried; `text` includes any edits */
  markdown: string;
  text: string;
}

/**
 * If the URL carries a shared deck, decrypt it (asking for a password if
 * needed). Once it opens, the fragment is taken out of the address bar so the
 * key isn't left on screen, in screenshots or in a copied URL. That can't
 * reach copies the browser history, chat apps or synced devices already have.
 * With no link in the URL, reopen the shared deck this tab had before a reload.
 */
async function openSharedLink(): Promise<SharedSession | null> {
  const opened = (d: SharedDeck): SharedSession => {
    const s = { name: d.name, markdown: d.markdown, text: d.markdown };
    sessionSet(SHARED_KEY, s);
    clearHash();
    return s;
  };
  try {
    const link = parseShareFragment(location.hash);
    if (!link) {
      const s = sessionGet<SharedSession>(SHARED_KEY);
      return s && typeof s.markdown === 'string' && typeof s.text === 'string' && typeof s.name === 'string' ? s : null;
    }
    sessionRemove(SHARED_KEY); // a new link replaces whatever this tab had open
    if (link.kind === 'key') return opened(await decodeDeck(link));
    let error: string | undefined;
    for (;;) {
      const pw = await askPassword(error);
      if (pw === null) {
        clearHash();
        return null;
      }
      try {
        return opened(await decodeDeck(link, pw));
      } catch (e) {
        if (e instanceof ShareError && e.reason === 'decrypt') {
          error = 'That password didn’t work. Check it and try again.';
          continue;
        }
        throw e;
      }
    }
  } catch (e) {
    await showLinkError(e instanceof ShareError ? e.message : 'Something went wrong while opening the link.');
    clearHash();
    return null;
  }
}

function sessionGet<T>(key: string): T | null {
  try {
    const v = sessionStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
}
function sessionSet(key: string, value: unknown): void {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: the deck still works until the tab closes */
  }
}
function sessionRemove(key: string): void {
  try {
    sessionStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

function cap(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

let toastTimer = 0;
function toast(msg: string, action?: { label: string; run: () => void }) {
  let t = document.querySelector<HTMLElement>('.toast');
  if (!t) {
    t = document.createElement('div');
    t.className = 'toast';
    t.setAttribute('role', 'status');
    document.body.appendChild(t);
  }
  t.replaceChildren(document.createTextNode(msg));
  if (action) {
    const b = document.createElement('button');
    b.className = 'toast-action';
    b.textContent = action.label;
    b.onclick = () => {
      t!.classList.remove('is-on');
      action.run();
    };
    t.appendChild(b);
  }
  t.classList.toggle('has-action', !!action);
  t.classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => t!.classList.remove('is-on'), action ? 6000 : 2400);
}

/** `Cue 0.5 · a1b2c3d`, linking to the exact commit that's running. */
function versionHTML(): string {
  // Kept inside the function: boot() runs before module-level constants below it exist
  const REPO = 'https://github.com/chriswillis/Cue';
  const v = `Cue ${__APP_VERSION__.replace(/\.0$/, '')}`;
  if (!__APP_COMMIT__) return `<div class="menu-version">${v}</div>`;
  return `<a class="menu-version" data-act="credit" href="${REPO}/commit/${__APP_COMMIT__}" target="_blank" rel="noopener" title="See this version on GitHub">${v} · <span>${__APP_COMMIT__}</span></a>`;
}

/**
 * The app's static markup. Element classes here are what the code above looks
 * up with $('.class'); styles are in styles/app.css.
 */
function shellHTML(): string {
  const mac = /Mac|iPhone|iPad/.test(navigator.platform);
  const M = mac ? '⌘' : 'Ctrl+';
  return `
  <div class="shell" data-view="split">
    <header class="bar">
      <div class="bar-left">
        <button class="icon-btn" data-act="menu" aria-label="File menu" aria-haspopup="menu" aria-expanded="false">${icons.menu}</button>
        <button class="beta-pill" data-act="beta" aria-haspopup="dialog" aria-expanded="false" title="Cue is in beta">Beta</button>
        <div class="beta-pop" role="dialog" aria-label="About this beta" hidden>
          <p><strong>Cue is in beta.</strong> Your decks are saved in this browser (menu → Recent) and to any .md file you save. To keep a copy of everything, use menu → Download all decks. Things may change.</p><p>On iPhone and iPad, add Cue to your Home Screen so Safari keeps your decks.</p>
        </div>
        <div class="doc-name"><button class="doc-name-text" data-act="rename" title="Rename presentation">Untitled</button><input class="doc-name-input" type="text" aria-label="Presentation name" spellcheck="false" maxlength="120" hidden /><span class="doc-status" role="status" aria-live="polite"></span></div>
        <div class="shared-pill" hidden>
          <span>Shared deck</span>
          <button data-act="save-as" title="Keep this deck in your browser">Save a copy</button>
          <button data-act="leave-shared" aria-label="Close the shared deck and open your own">${icons.close}</button>
        </div>
        <div class="menu" role="menu" hidden>
          <button role="menuitem" data-act="new">${icons.file}<span>New</span></button>
          <button role="menuitem" data-act="open">${icons.open}<span>Open…</span><kbd>${M}O</kbd></button>
          <div class="menu-recent" hidden>
            <div class="menu-label">Recent</div>
            <div class="menu-recent-list"></div>
          </div>
          <hr />
          <button role="menuitem" data-act="save">${icons.save}<span>Save</span><kbd>${M}S</kbd></button>
          <button role="menuitem" data-act="save-as"><span class="sp"></span><span>Save as…</span><kbd>${M}⇧S</kbd></button>
          <button role="menuitem" data-act="download"><span class="sp"></span><span>Download .md</span></button>
          <button role="menuitem" data-act="download-all"><span class="sp"></span><span>Download all decks</span></button>
          <hr />
          <button role="menuitem" data-act="print">${icons.print}<span>Print or save as PDF</span><kbd>${M}P</kbd></button>
          <hr />
          <button role="menuitem" data-act="sample"><span class="sp"></span><span>Load sample deck</span></button>
          <button role="menuitem" data-act="help">${icons.help}<span>Markdown guide</span></button>
          <hr />
          <a role="menuitem" class="menu-credit" data-act="credit" href="https://github.com/chriswillis/Cue" target="_blank" rel="noopener" title="Cue on GitHub">Made with 🩷 by Chris Willis</a>
          ${versionHTML()}
        </div>
      </div>
      <div class="seg views" role="tablist" aria-label="View">
        <button role="tab" data-view="write" title="Write (${M}⌥1)">Write</button>
        <button role="tab" data-view="split" title="Split (${M}⌥2)">Split</button>
        <button role="tab" data-view="slides" title="Slides (${M}⌥3)">Slides</button>
      </div>
      <div class="bar-right">
        <button class="icon-btn" data-act="guide" aria-expanded="false" aria-label="Markdown guide" title="Markdown guide">${icons.help}</button>
        <button class="btn ghost" data-act="share" aria-haspopup="dialog" aria-expanded="false" title="Share a link">${icons.share}<span>Share</span></button>
        <button class="btn ghost" data-act="theme" aria-expanded="false">${icons.theme}<span>Design</span></button>
        <button class="btn ghost" data-act="presenter" title="Presenter view (${M}⇧↵)">${icons.presenter}<span>Presenter</span></button>
        <button class="btn primary" data-act="play" title="Present (${M}↵)">${icons.play}<span>Present</span></button>
      </div>
    </header>

    <nav class="strip" aria-label="Slides"><div class="strip-list"></div></nav>

    <main class="editor-pane"><div class="editor"></div></main>

    <section class="preview-pane" aria-label="Slide preview">
      <div class="preview-stage"><div class="frame preview-frame" title="Double-click to present"></div></div>
      <div class="preview-meta"><span class="pm-layout"></span><span class="pm-warn" hidden></span><span class="pm-pos"></span></div>
      <div class="preview-notes-wrap"><div class="pn-label">Speaker notes</div><div class="preview-notes"></div></div>
    </section>

    <section class="overview" aria-label="All slides"><div class="overview-grid"></div></section>

    <aside class="inspector" hidden aria-label="Design"></aside>
    <aside class="inspector guide" hidden aria-label="Markdown guide"></aside>
  </div>`;
}
