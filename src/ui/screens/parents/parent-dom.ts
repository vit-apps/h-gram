/** Small DOM helpers private to the parents' area (so it doesn't depend on src/ui/dom.ts). */
import type { AppCtx, Screen, ScreenFactory } from '../../../app/contracts';
import { HE_PARENT } from '../../../i18n/he-parent';
import { showableRejected } from './list-logic';

type Child = Node | string | number | null | undefined | false | Child[];
type AttrValue = string | number | boolean | null | undefined | ((ev: Event) => void);
export type Attrs = Record<string, AttrValue>;

/** h('div', { class: 'x', onclick: fn, 'data-testid': 'y' }, 'text', childNode) */
export function h(tag: string, attrs?: Attrs | null, ...children: Child[]): HTMLElement {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') {
        el.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
      } else if (k === 'class') {
        el.className = String(v);
      } else if (k === 'value' && 'value' in el) {
        (el as HTMLInputElement).value = String(v);
      } else if (k === 'checked' && 'checked' in el) {
        (el as HTMLInputElement).checked = Boolean(v);
      } else {
        el.setAttribute(k, v === true ? '' : String(v));
      }
    }
  }
  append(el, children);
  return el;
}

function append(el: Element, children: Child[]): void {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else el.append(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }
}

const SVG_NS = 'http://www.w3.org/2000/svg';
/** SVG element helper. */
export function s(tag: string, attrs?: Record<string, string | number | undefined>, ...children: Child[]): SVGElement {
  const el = document.createElementNS(SVG_NS, tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) if (v !== undefined) el.setAttribute(k, String(v));
  append(el, children);
  return el;
}

export function clear(el: Element): void {
  while (el.firstChild) el.removeChild(el.firstChild);
}

/** Context handed to a parents' screen builder. */
export interface PCtx {
  el: HTMLElement;
  ctx: AppCtx;
  params: Record<string, string>;
  /** Registers a function to run on unmount. */
  onCleanup(fn: () => void): void;
}

/** Wraps a builder into a ScreenFactory: a full-screen `.pa` container, cleaned up on unmount. */
export function parentScreen(build: (p: PCtx) => void | Promise<void>): ScreenFactory {
  return (): Screen => {
    let el: HTMLElement | null = null;
    const cleanups: (() => void)[] = [];
    return {
      fullscreen: true,
      async mount(root, ctx, params) {
        el = h('div', { class: 'pa', dir: 'rtl', lang: 'he' });
        root.append(el);
        await build({ el, ctx, params, onCleanup: (fn) => cleanups.push(fn) });
      },
      unmount() {
        while (cleanups.length) {
          try { cleanups.pop()!(); } catch { /* ignore */ }
        }
        el?.remove();
        el = null;
      },
    };
  };
}

/** The shared top bar: back button + title. */
export function topBar(title: string, backLabel: string, onBack: () => void, testid = 'pa-back'): HTMLElement {
  return h('header', { class: 'pa-bar' },
    h('button', { class: 'pa-btn pa-btn-back', type: 'button', 'data-testid': testid, 'aria-label': backLabel, onclick: onBack },
      h('span', { class: 'pa-arrow', 'aria-hidden': 'true' }, '→'), h('span', null, backLabel)),
    h('h1', { class: 'pa-title' }, title),
  );
}

export function panel(...children: Child[]): HTMLElement {
  return h('section', { class: 'pa-panel' }, ...children);
}

export function notice(kind: 'info' | 'warn' | 'error' | 'ok', text: string, testid?: string): HTMLElement {
  return h('p', { class: `pa-notice pa-notice-${kind}`, role: kind === 'error' ? 'alert' : 'status', 'data-testid': testid }, text);
}

export interface ConfirmOptions {
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
}

/** An in-page modal (no window.confirm: it would show Latin browser chrome text). */
export function confirmDialog(host: HTMLElement, o: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    const done = (v: boolean) => { overlay.remove(); resolve(v); };
    const overlay = h('div', { class: 'pa-modal', role: 'dialog', 'aria-modal': 'true', 'data-testid': 'pa-confirm' },
      h('div', { class: 'pa-modal-card' },
        h('h2', { class: 'pa-h2' }, o.title),
        h('p', { class: 'pa-text' }, o.body),
        h('div', { class: 'pa-row pa-row-end' },
          h('button', { class: 'pa-btn', type: 'button', 'data-testid': 'pa-confirm-cancel', onclick: () => done(false) }, o.cancelLabel ?? HE_PARENT.common.cancel),
          h('button', { class: `pa-btn ${o.danger ? 'pa-btn-danger' : 'pa-btn-primary'}`, type: 'button', 'data-testid': 'pa-confirm-ok', onclick: () => done(true) }, o.confirmLabel),
        ),
      ),
    );
    host.append(overlay);
    (overlay.querySelector('[data-testid="pa-confirm-cancel"]') as HTMLElement | null)?.focus();
  });
}

/** Triggers a browser download of a blob. */
export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: fileName, style: 'display:none' });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Hebrew-friendly local date 'D.M.YYYY'. */
export function formatDate(ms: number): string {
  const d = new Date(ms);
  return `${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}`;
}

/** A Hebrew count of the lines that didn't make it; only Hebrew-only lines (e.g. abbreviations) are listed, never Latin. */
export function rejectedNotice(rejected: readonly string[], testid: string): HTMLElement {
  const fixable = showableRejected(rejected);
  return h('div', { class: 'pa-notice pa-notice-warn', 'data-testid': testid },
    h('strong', { 'data-testid': `${testid}-count` }, HE_PARENT.lists.rejectedCount(rejected.length)),
    fixable.length > 0 && h('p', { class: 'pa-hint' }, HE_PARENT.lists.rejectedFixable),
    fixable.length > 0 && h('ul', { class: 'pa-rejected' }, ...fixable.map((r) => h('li', null, r))));
}
