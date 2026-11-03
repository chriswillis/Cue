import type { Settings } from './parser';
import { mountContain, activate } from './render';

const SVG_NS = 'http://www.w3.org/2000/svg';

type AnnotationGesture = {
  id: number; x: number; y: number;
  anchor: Range | null;
  mark?: SVGElement;
};

/**
 * Fullscreen audience view. Lives in the main window as an overlay so it can
 * reuse the already-rendered slides.
 */
export class Stage {
  private root: HTMLElement;
  private layers: HTMLElement;
  private hud: HTMLElement;
  private counter: HTMLElement;
  private annotations: SVGSVGElement;
  private gesture: AnnotationGesture | null = null;
  private suppressClick = false;
  private slides: HTMLElement[] = [];
  private settings!: Settings;
  private hudTimer = 0;
  /** Stops what runs on the slide being shown: timers, count-ups, webviews (activate) */
  private stopActive: () => void = () => {};
  index = 0;
  /** Decks from a shared link ask before loading a webview */
  askWeb = false;
  isOpen = false;
  onChange: (index: number) => void = () => {};
  onClose: () => void = () => {};

  constructor() {
    this.root = document.createElement('div');
    this.root.className = 'stage';
    this.root.hidden = true;
    this.root.innerHTML = `
      <div class="stage-layers"></div>
      <svg class="stage-annotations" aria-hidden="true"></svg>
      <div class="stage-hud" role="toolbar" aria-label="Presentation controls">
        <span class="stage-hint">Drag text to highlight · Drag elsewhere for arrows · Space clears</span>
        <button class="hud-btn" data-act="prev" aria-label="Previous slide"><svg viewBox="0 0 20 20"><path d="M12.5 4.5 7 10l5.5 5.5"/></svg></button>
        <span class="hud-count" aria-live="polite"></span>
        <button class="hud-btn" data-act="next" aria-label="Next slide"><svg viewBox="0 0 20 20"><path d="M7.5 4.5 13 10l-5.5 5.5"/></svg></button>
        <span class="hud-sep"></span>
        <button class="hud-btn" data-act="clear" aria-label="Clear annotations (Space)" title="Space clears highlights and arrows · Shift-drag always draws an arrow"><svg viewBox="0 0 20 20"><path d="m4 12 8-8 5 5-8 8H6l-2-2zM9 17h8M8 8l5 5"/></svg></button>
        <button class="hud-btn" data-act="close" aria-label="Exit presentation"><svg viewBox="0 0 20 20"><path d="M5 5l10 10M15 5 5 15"/></svg></button>
      </div>`;
    this.layers = this.root.querySelector('.stage-layers')!;
    this.hud = this.root.querySelector('.stage-hud')!;
    this.annotations = this.root.querySelector('.stage-annotations')!;
    this.counter = this.root.querySelector('.hud-count')!;
    document.body.appendChild(this.root);

    this.hud.addEventListener('click', (e) => {
      const act = (e.target as HTMLElement).closest('button')?.dataset.act;
      e.stopPropagation();
      if (act === 'prev') this.go(this.index - 1);
      if (act === 'next') this.go(this.index + 1);
      if (act === 'clear') this.clearAnnotations();
      if (act === 'close') this.close();
    });
    this.layers.addEventListener('click', (e) => {
      if (this.suppressClick) {
        this.suppressClick = false;
        e.preventDefault();
        return;
      }
      const x = (e as MouseEvent).clientX / window.innerWidth;
      if ((e.target as HTMLElement).closest('a, button')) return;
      // Using a webview: a click beside it hands control back to the slides
      if (this.interacting) return this.interact(false);
      this.go(this.index + (x < 0.3 ? -1 : 1));
    });
    this.layers.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || !e.isPrimary || this.interacting ||
          (e.target as Element).closest('a, button, input, textarea, select, [contenteditable]')) return;
      this.suppressClick = false;
      this.gesture = {
        id: e.pointerId, x: e.clientX, y: e.clientY,
        // Lock the tool at pointer-down, even when the drag crosses an image or text.
        anchor: e.shiftKey ? null : this.textAt(e.clientX, e.clientY, true),
      };
    });
    this.layers.addEventListener('dragstart', (e) => {
      if (this.gesture) e.preventDefault();
    });
    this.layers.addEventListener('pointermove', (e) => {
      if (this.gesture) this.drawAnnotation(e);
      else this.root.classList.toggle('over-text', !this.interacting && !e.shiftKey && !!this.textAt(e.clientX, e.clientY, true));
    });
    this.layers.addEventListener('pointerleave', () => this.root.classList.remove('over-text'));
    this.layers.addEventListener('pointerup', (e) => {
      if (this.gesture?.id !== e.pointerId) return;
      this.drawAnnotation(e);
      this.endGesture();
    });
    this.layers.addEventListener('pointercancel', () => this.endGesture(true));
    this.layers.addEventListener('lostpointercapture', () => this.endGesture(true));
    window.addEventListener('blur', () => this.endGesture(true));
    window.addEventListener('resize', () => this.clearAnnotations());
    this.root.addEventListener('mousemove', () => this.pokeHud());
    window.addEventListener('keydown', (e) => this.onKey(e), true);
    document.addEventListener('fullscreenchange', () => {
      if (!document.fullscreenElement && this.isOpen && this.wantsFullscreen) this.close();
    });
  }

  private wantsFullscreen = false;
  private timing = false;
  private timerStart = 0;
  /** True right after open(): the first slide plays its entrance too */
  private fresh = false;
  private interacting = false;

  open(slides: HTMLElement[], settings: Settings, index: number, fullscreen = true): void {
    this.slides = slides;
    this.settings = settings;
    this.isOpen = true;
    this.root.hidden = false;
    this.root.dataset.appearance = settings.appearance;
    document.documentElement.classList.add('is-presenting');
    this.wantsFullscreen = fullscreen;
    this.fresh = true;
    if (fullscreen && !document.fullscreenElement) {
      this.root.requestFullscreen?.().catch(() => (this.wantsFullscreen = false));
    }
    this.go(index, true);
    this.pokeHud();
  }

  update(slides: HTMLElement[], settings: Settings): void {
    if (!this.isOpen) return;
    this.slides = slides;
    this.settings = settings;
    this.go(Math.min(this.index, slides.length - 1), true);
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.clearAnnotations();
    this.timing = false;
    this.root.hidden = true;
    this.interact(false);
    this.stopActive();
    this.layers.replaceChildren();
    document.documentElement.classList.remove('is-presenting');
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    this.onClose();
  }

  go(i: number, instant = false, silent = false): void {
    if (!this.slides.length) return;
    const next = Math.max(0, Math.min(this.slides.length - 1, i));
    const changed = next !== this.index;
    this.clearAnnotations();
    this.index = next;
    const slide = this.slides[next].cloneNode(true) as HTMLElement;
    const layer = document.createElement('div');
    layer.className = 'stage-layer';
    this.layers.appendChild(layer);
    mountContain(layer, slide, this.settings);
    // A timer restarts when its slide comes back; an edit while presenting keeps it running
    if (changed || !this.timing) this.timerStart = performance.now();
    this.timing = true;
    this.interact(false);
    this.stopActive();
    this.stopActive = activate(slide, {
      start: this.timerStart,
      // Count-ups play when a slide arrives, not when an edit re-renders it
      animate: changed || this.fresh,
      onDone: () => {
        if (this.isOpen && this.index === next) this.go(next + 1);
      },
      web: this.askWeb ? 'ask' : 'live',
    });
    this.fresh = false;
    const bg = getComputedStyle(slide).getPropertyValue('--bg');
    this.root.style.setProperty('--stage-bg', bg || '#000');
    const old = Array.from(this.layers.children).filter((c) => c !== layer) as HTMLElement[];
    if (instant || !changed) {
      old.forEach((o) => o.remove());
    } else {
      layer.classList.add('is-entering');
      requestAnimationFrame(() => layer.classList.remove('is-entering'));
      setTimeout(() => old.forEach((o) => o.remove()), 260);
    }
    this.counter.textContent = `${next + 1} / ${this.slides.length}`;
    if (changed && !silent) this.onChange(next);
  }

  /** Caret APIs snap to nearby text; require a glyph hit when choosing the tool. */
  private textAt(x: number, y: number, exact = false): Range | null {
    const position = document.caretPositionFromPoint?.(x, y);
    let caret: Range | null = null;
    if (position) {
      caret = document.createRange();
      caret.setStart(position.offsetNode, position.offset);
      caret.collapse(true);
    } else {
      caret = document.caretRangeFromPoint?.(x, y) ?? null;
    }
    const node = caret?.startContainer;
    const slide = this.layers.lastElementChild?.querySelector('.slide');
    if (!caret || !node || node.nodeType !== Node.TEXT_NODE || !slide?.contains(node)) return null;
    if (node.parentElement?.closest('a, button, input, textarea, select, [contenteditable], svg, .s-web')) return null;
    if (!exact) return caret;

    const text = node.textContent ?? '';
    // Either character beside the caret can contain the pointer (including RTL text).
    for (const offset of [caret.startOffset, caret.startOffset - 1]) {
      if (offset < 0 || offset >= text.length) continue;
      const glyph = document.createRange();
      glyph.setStart(node, offset);
      glyph.setEnd(node, offset + 1);
      if (Array.from(glyph.getClientRects()).some((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom)) return caret;
    }
    return null;
  }

  private drawAnnotation(e: PointerEvent): void {
    const g = this.gesture;
    if (!g || g.id !== e.pointerId) return;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    const length = Math.hypot(dx, dy);
    if (!g.mark && length < 8) return;
    if (!g.mark) {
      this.layers.setPointerCapture(e.pointerId);
      this.suppressClick = true;
      g.mark = document.createElementNS(SVG_NS, g.anchor ? 'g' : 'path');
      if (g.anchor) {
        g.mark.classList.add('stage-highlight');
        this.annotations.prepend(g.mark);
      } else this.annotations.appendChild(g.mark);
      this.root.classList.remove('over-text');
      this.root.classList.add(g.anchor ? 'is-highlighting' : 'is-drawing');
    }
    e.preventDefault();
    if (g.anchor) {
      const end = this.textAt(e.clientX, e.clientY);
      if (end) this.drawHighlight(g.mark, g.anchor, end);
      return;
    }
    const angle = Math.atan2(dy, dx);
    const head = Math.min(22, length * 0.4);
    const wing = (offset: number) => `${e.clientX - head * Math.cos(angle + offset)} ${e.clientY - head * Math.sin(angle + offset)}`;
    g.mark.setAttribute('d', `M${g.x} ${g.y} L${e.clientX} ${e.clientY} M${wing(-0.5)} L${e.clientX} ${e.clientY} L${wing(0.5)}`);
  }

  private drawHighlight(mark: SVGElement, anchor: Range, end: Range): void {
    const backwards = anchor.compareBoundaryPoints(Range.START_TO_START, end) > 0;
    const start = backwards ? end : anchor;
    const finish = backwards ? anchor : end;
    const selection = document.createRange();
    selection.setStart(start.startContainer, start.startOffset);
    selection.setEnd(finish.startContainer, finish.startOffset);
    const rects: SVGRectElement[] = [];
    // Measure text runs individually: a range spanning rich text can also return
    // element boxes, which would paint entire blocks or images between the words.
    const addText = (node: Node) => {
      if (!selection.intersectsNode(node) || !node.textContent?.trim()) return;
      const range = document.createRange();
      range.selectNodeContents(node);
      if (node === selection.startContainer) range.setStart(node, selection.startOffset);
      if (node === selection.endContainer) range.setEnd(node, selection.endOffset);
      for (const r of range.getClientRects()) {
        if (r.width < 1 || r.height < 1) continue;
        const rect = document.createElementNS(SVG_NS, 'rect');
        rect.setAttribute('x', String(r.x - 1));
        rect.setAttribute('y', String(r.y + r.height * 0.1));
        rect.setAttribute('width', String(r.width + 2));
        rect.setAttribute('height', String(r.height * 0.85));
        rect.setAttribute('rx', '3');
        rects.push(rect);
      }
    };
    const ancestor = selection.commonAncestorContainer;
    if (ancestor.nodeType === Node.TEXT_NODE) addText(ancestor);
    else {
      const walker = document.createTreeWalker(ancestor, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) addText(walker.currentNode);
    }
    mark.replaceChildren(...rects);
  }

  private endGesture(cancel = false): void {
    const g = this.gesture;
    this.gesture = null;
    if (cancel || (g?.anchor && !g.mark?.childElementCount)) g?.mark?.remove();
    if (g && this.layers.hasPointerCapture(g.id)) this.layers.releasePointerCapture(g.id);
    this.root.classList.remove('is-drawing', 'is-highlighting', 'over-text');
  }

  private clearAnnotations(): void {
    this.endGesture(true);
    this.annotations.replaceChildren();
  }

  /**
   * A live webview sits behind a shield, so clicks and keys move the slides.
   * I lifts it (and focuses the page); a click beside the page or Esc puts it back.
   * While the page has focus its keys go to the page, so Esc only works after a click outside.
   */
  private interact(on: boolean): void {
    const frame = this.layers.lastElementChild?.querySelector<HTMLIFrameElement>('.s-web.is-live .s-web-frame');
    on = on && !!frame;
    this.interacting = on;
    this.root.classList.toggle('is-interacting', on);
    if (on) frame!.focus();
    else if (document.activeElement instanceof HTMLIFrameElement) (document.activeElement as HTMLElement).blur();
  }

  private pokeHud(): void {
    this.root.classList.add('show-hud');
    clearTimeout(this.hudTimer);
    this.hudTimer = window.setTimeout(() => this.root.classList.remove('show-hud'), 1800);
  }

  private onKey(e: KeyboardEvent): void {
    if (!this.isOpen) return;
    const k = e.key;
    let handled = true;
    if (k === ' ') this.clearAnnotations();
    else if (['ArrowRight', 'ArrowDown', 'PageDown', 'Enter', 'n', 'j', 'l'].includes(k)) this.go(this.index + 1);
    else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace', 'p', 'k', 'h'].includes(k)) this.go(this.index - 1);
    else if (k === 'Home') this.go(0);
    else if (k === 'End') this.go(this.slides.length - 1);
    else if (k === 'Escape') {
      if (this.annotations.childElementCount) this.clearAnnotations();
      else if (this.interacting) this.interact(false);
      else this.close();
    } else if (k.toLowerCase() === 'c' && !e.metaKey && !e.ctrlKey) this.clearAnnotations();
    else if ((k === 'i' || k === 'I') && !e.metaKey && !e.ctrlKey) this.interact(!this.interacting);
    else if (k === 'f') {
      if (document.fullscreenElement) document.exitFullscreen();
      else this.root.requestFullscreen?.();
      this.wantsFullscreen = false;
    } else handled = false;
    if (handled) {
      e.preventDefault();
      e.stopPropagation();
    }
  }
}
