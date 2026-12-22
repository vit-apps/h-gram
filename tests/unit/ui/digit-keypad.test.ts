// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  KEYPAD_LAYOUT, createDigitKeypad, digitKeypadSetDisabled, digitKeypadSetOk,
} from '../../../src/ui/components/digit-keypad';
import { KEYPAD_KEYS, keypadTestid } from '../../../src/ui/screens/math/game-api';
import type { KeypadKey } from '../../../src/ui/screens/math/game-api';

const buttons = (el: HTMLElement) => Array.from(el.querySelectorAll<HTMLButtonElement>('button'));

describe('digit keypad', () => {
  it('has the twelve keys of the contract with the agreed test ids, each exactly once', () => {
    const kp = createDigitKeypad({ onKey: () => undefined });
    const ids = buttons(kp).map((b) => b.getAttribute('data-testid'));
    expect(ids).toHaveLength(12);
    expect(new Set(ids).size).toBe(12);
    expect([...ids].sort()).toEqual([...KEYPAD_KEYS.map(keypadTestid)].sort());
  });

  it('lays the keys out in two rows: 1–5 and back, 6–0 and ok', () => {
    expect(KEYPAD_LAYOUT).toEqual([
      ['1', '2', '3', '4', '5', 'back'],
      ['6', '7', '8', '9', '0', 'ok'],
    ]);
    const kp = createDigitKeypad({ onKey: () => undefined });
    const rows = Array.from(kp.querySelectorAll('.mkey-row'));
    expect(rows).toHaveLength(2);
    const order = rows.map((r) => Array.from(r.querySelectorAll('button')).map((b) => b.getAttribute('data-key')));
    expect(order).toEqual(KEYPAD_LAYOUT);
  });

  it('is a left-to-right group (digits read like a notebook), labelled in Hebrew', () => {
    const kp = createDigitKeypad({ onKey: () => undefined });
    expect(kp.getAttribute('dir')).toBe('ltr');
    expect(kp.getAttribute('role')).toBe('group');
    expect(kp.getAttribute('data-testid')).toBe('math-keypad');
    const label = kp.getAttribute('aria-label') ?? '';
    expect(label).toMatch(/[א-ת]/);
    expect(/[A-Za-z]/.test(label)).toBe(false);
  });

  it('never contains a focusable text input, and its buttons are out of the tab order', () => {
    const kp = createDigitKeypad({ onKey: () => undefined });
    expect(kp.querySelector('input, textarea, select, [contenteditable]')).toBeNull();
    for (const b of buttons(kp)) {
      expect(b.type).toBe('button');
      expect(b.getAttribute('tabindex')).toBe('-1');
    }
  });

  it('shows the digit, ⌫ and ✔ and carries no Latin letter anywhere (text or labels)', () => {
    const kp = createDigitKeypad({ onKey: () => undefined });
    const text = (k: KeypadKey) => kp.querySelector(`[data-key="${k}"]`)?.textContent;
    for (const d of ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'] as const) expect(text(d)).toBe(d);
    expect(text('back')).toBe('⌫');
    expect(text('ok')).toBe('✔');
    expect(/[A-Za-z]/.test(kp.textContent ?? '')).toBe(false);
    for (const el of Array.from(kp.querySelectorAll('[aria-label]'))) {
      expect(/[A-Za-z]/.test(el.getAttribute('aria-label') ?? '')).toBe(false);
    }
  });

  it('names the function keys in Hebrew for screen readers', () => {
    const kp = createDigitKeypad({ onKey: () => undefined });
    for (const k of ['back', 'ok'] as const) {
      const label = kp.querySelector(`[data-key="${k}"]`)?.getAttribute('aria-label') ?? '';
      expect(label).toMatch(/[א-ת]/);
    }
  });

  it.each(KEYPAD_KEYS)('tapping %s reports exactly that key once', (k) => {
    const onKey = vi.fn();
    const kp = createDigitKeypad({ onKey });
    kp.querySelector<HTMLButtonElement>(`[data-testid="${keypadTestid(k)}"]`)!.click();
    expect(onKey).toHaveBeenCalledTimes(1);
    expect(onKey).toHaveBeenCalledWith(k);
  });

  it('plays the tap sound on every key (before reporting it)', () => {
    const order: string[] = [];
    const kp = createDigitKeypad({ onKey: () => order.push('key'), sfx: () => order.push('sfx') });
    kp.querySelector<HTMLButtonElement>('[data-key="7"]')!.click();
    expect(order).toEqual(['sfx', 'key']);
  });

  it('works without a sound callback', () => {
    const onKey = vi.fn();
    const kp = createDigitKeypad({ onKey });
    expect(() => kp.querySelector<HTMLButtonElement>('[data-key="1"]')!.click()).not.toThrow();
    expect(onKey).toHaveBeenCalled();
  });

  it('never steals focus: pointerdown is default-prevented', () => {
    const kp = createDigitKeypad({ onKey: () => undefined });
    const ev = new Event('pointerdown', { cancelable: true, bubbles: true });
    kp.querySelector('[data-key="5"]')!.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
  });

  it('a typed sequence arrives in order', () => {
    const got: KeypadKey[] = [];
    const kp = createDigitKeypad({ onKey: (k) => got.push(k) });
    for (const k of ['1', '2', 'back', '3', 'ok'] as const) kp.querySelector<HTMLButtonElement>(`[data-key="${k}"]`)!.click();
    expect(got).toEqual(['1', '2', 'back', '3', 'ok']);
  });

  it('disabling the keypad disables every key and ignores taps; enabling brings it back', () => {
    const onKey = vi.fn();
    const kp = createDigitKeypad({ onKey });
    digitKeypadSetDisabled(kp, true);
    expect(buttons(kp).every((b) => b.disabled)).toBe(true);
    expect(kp.classList.contains('mkey-off')).toBe(true);
    kp.querySelector<HTMLButtonElement>('[data-key="3"]')!.click();
    expect(onKey).not.toHaveBeenCalled();
    digitKeypadSetDisabled(kp, false);
    expect(buttons(kp).every((b) => !b.disabled)).toBe(true);
    expect(kp.classList.contains('mkey-off')).toBe(false);
  });

  it('the ok key can be switched off and on alone', () => {
    const kp = createDigitKeypad({ onKey: () => undefined });
    const ok = kp.querySelector<HTMLButtonElement>('[data-key="ok"]')!;
    digitKeypadSetOk(kp, false);
    expect(ok.disabled).toBe(true);
    expect(ok.classList.contains('is-disabled')).toBe(true);
    expect(kp.querySelector<HTMLButtonElement>('[data-key="1"]')!.disabled).toBe(false);
    digitKeypadSetOk(kp, true);
    expect(ok.disabled).toBe(false);
    expect(ok.classList.contains('is-disabled')).toBe(false);
  });

  it('ok starts enabled (the games decide what an early ✔ means)', () => {
    const kp = createDigitKeypad({ onKey: () => undefined });
    expect(kp.querySelector<HTMLButtonElement>('[data-key="ok"]')!.disabled).toBe(false);
  });

  it('two keypads are independent', () => {
    const a = vi.fn();
    const b = vi.fn();
    const ka = createDigitKeypad({ onKey: a });
    const kb = createDigitKeypad({ onKey: b });
    ka.querySelector<HTMLButtonElement>('[data-key="1"]')!.click();
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).not.toHaveBeenCalled();
    expect(kb).not.toBe(ka);
  });
});

describe('keypad CSS', () => {
  const css = readFileSync(join(process.cwd(), 'src/ui/components/digit-keypad.css'), 'utf8');

  it('uses logical properties only (no left/right)', () => {
    const physical = css.match(/(^|[\s;{])(margin|padding|border)-(left|right)\b|(^|[\s;{])(left|right)\s*:|text-align\s*:\s*(left|right)|float\s*:\s*(left|right)/g);
    expect(physical).toBeNull();
  });

  it('keeps the tap targets at 48 px or more', () => {
    const m = /--mkey-h:\s*clamp\(\s*(\d+)px/.exec(css);
    expect(m).not.toBeNull();
    expect(Number(m![1])).toBeGreaterThanOrEqual(48);
    expect(css).toMatch(/min-inline-size:\s*48px/);
  });

  it('uses the clear font for digits at 28 px or more', () => {
    expect(css).toMatch(/font-family:\s*var\(--font-clear\)/);
    const size = /\.mkey-key\s*\{[^}]*font-size:\s*(\d+)px/.exec(css);
    expect(size).not.toBeNull();
    expect(Number(size![1])).toBeGreaterThanOrEqual(28);
  });
});
