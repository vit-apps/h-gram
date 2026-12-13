/**
 * In-game Hebrew keyboard (layout SI-1452, ADR-0010). The phone's own
 * keyboard never opens in exercises: it would autocorrect for the child.
 * Plain buttons only: no focusable text inputs anywhere.
 */
import { G } from '../../i18n/he-game';
import { h } from '../dom';

/** Rows listed left to right, as on the SI-1452 phone keyboard; the rows are rendered dir=ltr. */
export const KEYBOARD_ROWS: readonly (readonly string[])[] = [
  ['ק', 'ר', 'א', 'ט', 'ו', 'ן', 'ם', 'פ'],
  ['ש', 'ד', 'ג', 'כ', 'ע', 'י', 'ח', 'ל', 'ך', 'ף'],
  ['ז', 'ס', 'ב', 'ה', 'נ', 'מ', 'צ', 'ת', 'ץ'],
];

/** Geresh key (צ׳יפס, ג׳ירפה): lives on the bottom row next to space. */
export const GERESH = '׳';

export interface KeyboardOpts {
  onKey(ch: string): void;
  onBackspace(): void;
  onSpace?(): void;
  onSubmit(): void;
  /** Called on every key press for the tap sound. */
  sfx?: () => void;
}

export function createHebrewKeyboard(opts: KeyboardOpts): HTMLElement {
  const press = (fn: () => void) => (ev: Event) => {
    ev.preventDefault();
    opts.sfx?.();
    fn();
  };

  const letterRows = KEYBOARD_ROWS.map((row, r) =>
    h('div', { class: ['kb-row', `kb-row-${r + 1}`], dir: 'ltr' },
      row.map((ch) =>
        h('button', {
          type: 'button',
          class: 'kb-key',
          tabindex: '-1',
          testid: `key-${ch}`,
          'data-key': ch,
          'aria-label': ch,
          onclick: press(() => opts.onKey(ch)),
        }, h('span', { class: 'kb-glyph' }, ch)),
      ),
    ),
  );

  const bottom = h('div', { class: 'kb-row kb-row-bottom' },
    h('button', {
      type: 'button', class: 'kb-key kb-fn kb-back', tabindex: '-1', testid: 'key-backspace',
      'aria-label': G.exercise.backspace, onclick: press(() => opts.onBackspace()),
    }, h('span', { class: 'kb-glyph' }, '⌫')),
    h('button', {
      type: 'button', class: 'kb-key kb-geresh', tabindex: '-1', testid: `key-${GERESH}`, 'data-key': GERESH,
      'aria-label': G.exercise.geresh, onclick: press(() => opts.onKey(GERESH)),
    }, h('span', { class: 'kb-glyph' }, GERESH)),
    opts.onSpace
      ? h('button', {
          type: 'button', class: 'kb-key kb-space', tabindex: '-1', testid: 'key-space',
          'aria-label': G.exercise.space, onclick: press(() => opts.onSpace?.()),
        }, h('span', { class: 'kb-glyph' }, G.exercise.space))
      : h('span', { class: 'kb-gap' }),
    h('button', {
      type: 'button', class: 'kb-key kb-fn kb-submit', tabindex: '-1', testid: 'key-submit',
      'aria-label': G.exercise.submit, onclick: press(() => opts.onSubmit()),
    }, h('span', { class: 'kb-glyph' }, '✔')),
  );

  return h('div', {
    class: 'kb', dir: 'rtl', role: 'group', 'aria-label': G.exercise.keyboard, testid: 'keyboard',
    // never let a key press steal focus or select text
    onpointerdown: (ev: Event) => ev.preventDefault(),
  }, ...letterRows, bottom);
}

/** Enable/disable the ✔ key (e.g. until something is typed). */
export function keyboardSetSubmit(kb: HTMLElement, enabled: boolean): void {
  const btn = kb.querySelector<HTMLButtonElement>('.kb-submit');
  if (!btn) return;
  btn.disabled = !enabled;
  btn.classList.toggle('is-disabled', !enabled);
}

/** Disable the whole keyboard (after submitting). */
export function keyboardSetDisabled(kb: HTMLElement, disabled: boolean): void {
  kb.querySelectorAll<HTMLButtonElement>('button').forEach((b) => { b.disabled = disabled; });
  kb.classList.toggle('kb-off', disabled);
}

export type KeyState = 'hit' | 'near' | 'miss';

/** Final letter -> its regular (base) key. */
const FINAL_BASE: Readonly<Record<string, string>> = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };

/**
 * Colour a letter key after a guess (secret word): green / yellow / grey, or `null` to clear.
 * A final letter colours its base key too (the two keys are one letter to the child).
 */
export function keyboardSetKeyState(kb: HTMLElement, letter: string, state: KeyState | null): void {
  const keys = new Set<string>([letter]);
  const base = FINAL_BASE[letter];
  if (base) keys.add(base);
  for (const ch of keys) {
    const btn = kb.querySelector<HTMLElement>(`.kb-key[data-key="${ch}"]`);
    if (!btn) continue;
    for (const s of ['hit', 'near', 'miss'] as const) btn.classList.toggle(`kb-${s}`, s === state);
    if (state) btn.dataset.state = state;
    else delete btn.dataset.state;
  }
}
