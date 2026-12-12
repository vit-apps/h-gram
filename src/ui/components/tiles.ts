/** Letter cells, tile buttons and the editable text line used by exercises. */
import type { TextBuffer } from '../exercise-model';
import { G } from '../../i18n/he-game';
import { h } from '../dom';

/** A big letter tile (tray or answer line). */
export function tileButton(ch: string, id: number, onClick: () => void, extraCls = ''): HTMLButtonElement {
  return h('button', {
    type: 'button',
    class: ['tile', extraCls],
    tabindex: '-1',
    testid: `tile-${id}`,
    'data-letter': ch,
    'aria-label': ch,
    onclick: onClick,
  }, h('span', { class: 'tile-glyph' }, ch));
}

/** A static letter cell (word display). */
export function letterCell(ch: string, cls = ''): HTMLElement {
  return h('span', { class: ['cell', cls] }, h('span', { class: 'cell-glyph' }, ch));
}

/**
 * Word with one blank slot. `fill` is shown inside the blank when the child
 * has chosen an option. Cells in an RTL flex row, so display[0] is rightmost.
 */
export function wordWithBlank(display: readonly string[], blank: number, fill: string | null, onBlankTap?: () => void): HTMLElement {
  const row = h('div', { class: 'word-row', testid: 'word-display', 'aria-label': G.exercise.blank });
  display.forEach((ch, i) => {
    if (i !== blank) {
      row.appendChild(letterCell(ch));
      return;
    }
    row.appendChild(
      h('button', {
        type: 'button',
        class: ['cell', 'cell-blank', fill && 'cell-filled'],
        tabindex: '-1',
        testid: 'blank-slot',
        'aria-label': G.exercise.blank,
        onclick: () => onBlankTap?.(),
      }, h('span', { class: 'cell-glyph' }, fill ?? '')),
    );
  });
  return row;
}

export interface TextLine {
  el: HTMLElement;
  render(): void;
}

/**
 * Editable line backed by a TextBuffer. Tapping a letter puts the caret after
 * it, so the next backspace removes it (fix a letter in the middle of a word
 * without deleting everything after it). Not an <input>: the OS keyboard
 * can't open.
 */
export function createTextLine(buffer: TextBuffer, opts: { testid: string; onChange?: () => void; ariaLabel?: string }): TextLine {
  const el = h('div', {
    class: 'text-line',
    testid: opts.testid,
    role: 'textbox',
    'aria-readonly': 'true',
    'aria-label': opts.ariaLabel ?? G.exercise.answerLine,
  });
  const render = () => {
    el.replaceChildren();
    const letters = buffer.letters;
    el.dataset.value = buffer.value();
    el.classList.toggle('text-line-long', letters.length > 14);
    el.classList.toggle('text-line-xlong', letters.length > 26);
    const caret = h('span', { class: 'caret', 'aria-hidden': 'true' });
    const tap = (i: number) => () => { buffer.setCaret(i + 1); render(); opts.onChange?.(); };
    // Letters of one word stay together (nowrap group); lines break only at spaces.
    let group = h('span', { class: 'tword' });
    el.appendChild(group);
    letters.forEach((ch, i) => {
      if (i === buffer.caret) group.appendChild(caret);
      if (ch === ' ') {
        el.appendChild(h('span', { class: 'ch ch-space', onclick: tap(i) }));
        group = h('span', { class: 'tword' });
        el.appendChild(group);
      } else {
        group.appendChild(h('span', { class: 'ch', 'data-i': i, onclick: tap(i) }, ch));
      }
    });
    if (buffer.caret >= letters.length) group.appendChild(caret);
  };
  render();
  return { el, render };
}
