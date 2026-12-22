// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushToasts, holdToasts, releaseToasts, resetToastHolds, showToast } from '../../../src/ui/components/toast';

let root: HTMLElement;
beforeEach(() => {
  vi.useFakeTimers();
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  resetToastHolds();
  vi.useRealTimers();
  document.body.innerHTML = '';
});

const shown = (): string[] => [...root.querySelectorAll('[data-testid="toast"]')].map((t) => t.textContent ?? '');

describe('toast holds (a round summary has the screen to itself)', () => {
  it('a held toast does not show, and shows when the hold is released', () => {
    holdToasts();
    showToast(root, 'הישג חדש! סבב מושלם');
    expect(shown()).toEqual([]);
    releaseToasts();
    expect(shown()).toEqual(['הישג חדש! סבב מושלם']);
  });

  it('a toast that waited a long time is still shown on release (it is not stale: the child never saw it)', () => {
    holdToasts();
    showToast(root, 'עליתם לדרגה 2!');
    vi.advanceTimersByTime(60_000);
    releaseToasts();
    expect(shown()).toEqual(['עליתם לדרגה 2!']);
  });

  it('release can drop the toasts the summary already says (the level-up)', () => {
    holdToasts();
    showToast(root, 'עליתם לדרגה 2!');
    showToast(root, 'הישג חדש! סבב מושלם');
    releaseToasts({ drop: (t) => t.startsWith('עליתם לדרגה') });
    expect(shown()).toEqual(['הישג חדש! סבב מושלם']);
  });

  it('holds nest: only the last release shows the queue', () => {
    holdToasts();
    holdToasts();
    showToast(root, 'א');
    releaseToasts();
    expect(shown()).toEqual([]);
    releaseToasts();
    expect(shown()).toEqual(['א']);
  });

  it('an extra release never goes negative and later toasts show at once', () => {
    releaseToasts();
    showToast(root, 'ב');
    expect(shown()).toEqual(['ב']);
  });

  it('the same message never queues twice; the queue keeps the newest five, three show at a time', () => {
    holdToasts();
    for (const t of ['א', 'ב', 'ב', 'ג', 'ד', 'ה', 'ו']) showToast(root, t);
    releaseToasts();
    expect(shown()).toEqual(['ד', 'ה', 'ו']);
  });

  it('flushToasts still works without a hold (an exercise closed)', () => {
    const ex = document.createElement('div');
    ex.className = 'ex-overlay';
    root.appendChild(ex);
    showToast(root, 'ג');
    expect(shown()).toEqual([]);
    ex.remove();
    flushToasts(root);
    expect(shown()).toEqual(['ג']);
  });
});
