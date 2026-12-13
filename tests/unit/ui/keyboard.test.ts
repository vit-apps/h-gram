// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { KEYBOARD_ROWS, createHebrewKeyboard, keyboardSetDisabled, keyboardSetSubmit } from '../../../src/ui/components/keyboard';

function make() {
  const calls = { keys: [] as string[], back: 0, space: 0, submit: 0, sfx: 0 };
  const kb = createHebrewKeyboard({
    onKey: (ch) => calls.keys.push(ch),
    onBackspace: () => { calls.back += 1; },
    onSpace: () => { calls.space += 1; },
    onSubmit: () => { calls.submit += 1; },
    sfx: () => { calls.sfx += 1; },
  });
  document.body.appendChild(kb);
  return { kb, calls };
}

describe('hebrew keyboard (SI-1452)', () => {
  it('has the SI-1452 letter rows in typing order', () => {
    expect(KEYBOARD_ROWS.map((r) => r.join(''))).toEqual(['קראטוןםפ', 'שדגכעיחלךף', 'זסבהנמצתץ']);
  });

  it('renders the three letter rows dir=ltr, left to right as on the phone keyboard', () => {
    const { kb } = make();
    expect(kb.getAttribute('dir')).toBe('rtl');
    for (const n of [1, 2, 3]) {
      expect(kb.querySelector(`.kb-row-${n}`)?.getAttribute('dir')).toBe('ltr');
    }
    const rendered = [1, 2, 3].map((n) =>
      Array.from(kb.querySelectorAll(`.kb-row-${n} .kb-key`)).map((b) => b.getAttribute('data-key')).join(''));
    expect(rendered).toEqual(['קראטוןםפ', 'שדגכעיחלךף', 'זסבהנמצתץ']);
  });

  it('keeps the bottom row inheriting RTL: backspace first (rightmost), submit last (leftmost)', () => {
    const { kb } = make();
    const bottom = kb.querySelector('.kb-row-bottom') as HTMLElement;
    expect(bottom.hasAttribute('dir')).toBe(false);
    const ids = Array.from(bottom.querySelectorAll('.kb-key')).map((b) => b.getAttribute('data-testid'));
    expect(ids[0]).toBe('key-backspace');
    expect(ids[ids.length - 1]).toBe('key-submit');
  });

  it('covers all 27 Hebrew letters exactly once', () => {
    const all = KEYBOARD_ROWS.flat();
    expect(all).toHaveLength(27);
    expect(new Set(all).size).toBe(27);
    for (const ch of 'אבגדהוזחטיכלמנסעפצקרשתךםןףץ') expect(all).toContain(ch);
  });

  it('renders one key button per letter plus backspace, space and submit', () => {
    const { kb } = make();
    expect(kb.querySelectorAll('.kb-key')).toHaveLength(27 + 4);
    expect(kb.querySelector('[data-testid="key-׳"]')).not.toBeNull();
    expect(kb.querySelector('[data-testid="key-ש"]')).not.toBeNull();
    expect(kb.querySelector('[data-testid="key-backspace"]')).not.toBeNull();
    expect(kb.querySelector('[data-testid="key-space"]')).not.toBeNull();
    expect(kb.querySelector('[data-testid="key-submit"]')).not.toBeNull();
  });

  it('never contains a focusable text input', () => {
    const { kb } = make();
    expect(kb.querySelector('input, textarea, [contenteditable]')).toBeNull();
    kb.querySelectorAll('button').forEach((b) => expect(b.getAttribute('tabindex')).toBe('-1'));
  });

  it('calls the handlers and the tap sound', () => {
    const { kb, calls } = make();
    (kb.querySelector('[data-testid="key-ש"]') as HTMLElement).click();
    (kb.querySelector('[data-testid="key-ל"]') as HTMLElement).click();
    (kb.querySelector('[data-testid="key-backspace"]') as HTMLElement).click();
    (kb.querySelector('[data-testid="key-space"]') as HTMLElement).click();
    (kb.querySelector('[data-testid="key-submit"]') as HTMLElement).click();
    expect(calls.keys).toEqual(['ש', 'ל']);
    expect(calls.back).toBe(1);
    expect(calls.space).toBe(1);
    expect(calls.submit).toBe(1);
    expect(calls.sfx).toBe(5);
  });

  it('has a geresh key that types ׳ (for צ׳יפס, ג׳ירפה)', () => {
    const { kb, calls } = make();
    (kb.querySelector('[data-testid="key-׳"]') as HTMLElement).click();
    expect(calls.keys).toEqual(['׳']);
    const bare = createHebrewKeyboard({ onKey: vi.fn(), onBackspace: vi.fn(), onSubmit: vi.fn() });
    expect(bare.querySelector('[data-testid="key-׳"]')).not.toBeNull();
  });

  it('omits the space key when onSpace is not given', () => {
    const kb = createHebrewKeyboard({ onKey: vi.fn(), onBackspace: vi.fn(), onSubmit: vi.fn() });
    expect(kb.querySelector('[data-testid="key-space"]')).toBeNull();
  });

  it('has only Hebrew visible text and Hebrew aria labels', () => {
    const { kb } = make();
    expect(/[A-Za-z]/.test(kb.textContent ?? '')).toBe(false);
    kb.querySelectorAll('[aria-label]').forEach((el) => expect(/[A-Za-z]/.test(el.getAttribute('aria-label') ?? '')).toBe(false));
  });

  it('can disable submit and the whole keyboard', () => {
    const { kb } = make();
    keyboardSetSubmit(kb, false);
    expect((kb.querySelector('.kb-submit') as HTMLButtonElement).disabled).toBe(true);
    keyboardSetSubmit(kb, true);
    expect((kb.querySelector('.kb-submit') as HTMLButtonElement).disabled).toBe(false);
    keyboardSetDisabled(kb, true);
    kb.querySelectorAll('button').forEach((b) => expect((b as HTMLButtonElement).disabled).toBe(true));
  });
});

describe('keyboardSetKeyState (secret word)', () => {
  const key = (kb: HTMLElement, ch: string) => kb.querySelector(`[data-testid="key-${ch}"]`)!;

  it('colours a letter key green, yellow or grey and clears it with null', async () => {
    const { keyboardSetKeyState } = await import('../../../src/ui/components/keyboard');
    const { kb } = make();
    keyboardSetKeyState(kb, 'ש', 'hit');
    keyboardSetKeyState(kb, 'ל', 'near');
    keyboardSetKeyState(kb, 'ר', 'miss');
    expect(key(kb, 'ש').classList.contains('kb-hit')).toBe(true);
    expect(key(kb, 'ל').classList.contains('kb-near')).toBe(true);
    expect(key(kb, 'ר').classList.contains('kb-miss')).toBe(true);
    keyboardSetKeyState(kb, 'ש', 'near');
    expect(key(kb, 'ש').classList.contains('kb-hit')).toBe(false);
    expect(key(kb, 'ש').classList.contains('kb-near')).toBe(true);
    keyboardSetKeyState(kb, 'ש', null);
    expect(key(kb, 'ש').className).not.toMatch(/kb-(hit|near|miss)/);
  });

  it('a final letter colours its base key too', async () => {
    const { keyboardSetKeyState } = await import('../../../src/ui/components/keyboard');
    const { kb } = make();
    keyboardSetKeyState(kb, 'ם', 'hit');
    expect(key(kb, 'ם').classList.contains('kb-hit')).toBe(true);
    expect(key(kb, 'מ').classList.contains('kb-hit')).toBe(true);
  });
});
