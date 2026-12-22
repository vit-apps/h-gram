/**
 * The blocky in-game digit keypad: 0–9, ⌫ and ✔ (screens-dev U0, ADR-0049).
 * Plain buttons only, never a focusable input (the phone's own keyboard must not open).
 * Left to right, like numbers in a math notebook. Testids come from game-api.ts: 'mkey-0'..'mkey-9', 'mkey-back', 'mkey-ok'.
 */
import { G } from '../../i18n/he-game';
import { MATH_OVERLAY } from '../../i18n/math/overlay';
import { h } from '../dom';
import { keypadTestid } from '../screens/math/game-api';
import type { KeypadKey } from '../screens/math/game-api';
import './digit-keypad.css';

/** Two rows of six: the digits in reading order, the function keys at the end of each row. */
export const KEYPAD_LAYOUT: readonly (readonly KeypadKey[])[] = [
  ['1', '2', '3', '4', '5', 'back'],
  ['6', '7', '8', '9', '0', 'ok'],
];

const GLYPH: Partial<Record<KeypadKey, string>> = { back: '⌫', ok: '✔' };

export interface DigitKeypadOpts {
  onKey(k: KeypadKey): void;
  /** Called on every key press for the tap sound (before onKey). */
  sfx?: () => void;
}

export function createDigitKeypad(opts: DigitKeypadOpts): HTMLElement {
  const press = (k: KeypadKey) => (ev: Event) => {
    ev.preventDefault();
    opts.sfx?.();
    opts.onKey(k);
  };

  const key = (k: KeypadKey): HTMLButtonElement => {
    const isDigit = k !== 'back' && k !== 'ok';
    return h('button', {
      type: 'button',
      class: ['mkey-key', k === 'back' && 'mkey-back', k === 'ok' && 'mkey-ok'],
      tabindex: '-1',
      testid: keypadTestid(k),
      'data-key': k,
      // the pressed-key bubble shows digits only (a function key has no bubble text)
      'data-digit': isDigit ? k : undefined,
      'aria-label': k === 'back' ? G.exercise.backspace : k === 'ok' ? G.exercise.submit : k,
      onclick: press(k),
    }, h('span', { class: 'mkey-glyph' }, GLYPH[k] ?? k));
  };

  return h('div', {
    class: 'mkey', dir: 'ltr', role: 'group', 'aria-label': MATH_OVERLAY.keypad, testid: 'math-keypad',
    // never let a key press steal focus or select text
    onpointerdown: (ev: Event) => ev.preventDefault(),
  }, ...KEYPAD_LAYOUT.map((row) => h('div', { class: 'mkey-row' }, row.map(key))));
}

/** Enable/disable the whole keypad (after the exercise ended). */
export function digitKeypadSetDisabled(kp: HTMLElement, disabled: boolean): void {
  kp.querySelectorAll<HTMLButtonElement>('button').forEach((b) => { b.disabled = disabled; });
  kp.classList.toggle('mkey-off', disabled);
}

/** Enable/disable the ✔ key alone. */
export function digitKeypadSetOk(kp: HTMLElement, enabled: boolean): void {
  const btn = kp.querySelector<HTMLButtonElement>('.mkey-ok');
  if (!btn) return;
  btn.disabled = !enabled;
  btn.classList.toggle('is-disabled', !enabled);
}
