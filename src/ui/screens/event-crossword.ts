/** מפת אוצר: a Hebrew mini-crossword. Across reads right to left; the child types with the in-game keyboard. */
import { checkEntry } from '../../core/puzzles/crossword';
import { G } from '../../i18n/he-game';
import { stoneButton } from '../components/button';
import { burstFrom, confettiRain, pick, PARTICLE_PALETTES } from '../components/feedback';
import { createHebrewKeyboard, keyboardSetSubmit } from '../components/keyboard';
import { h, pulse, sleep } from '../dom';
import { CrosswordModel, entryCells } from '../event-model';
import type { CwEntry, EventResult } from '../event-model';
import type { SolveMode } from '../event-bridge';
import { clueSign } from './event-kit';
import type { GameEnv } from './event-kit';

const cellKey = (r: number, c: number): string => `${r},${c}`;

export function playCrossword(env: GameEnv, entries: CwEntry[]): Promise<EventResult[]> {
  const { ctx, host } = env;
  return new Promise<EventResult[]>((resolve) => {
    const model = new CrosswordModel(entries, (entry, typed) => checkEntry(entry, typed));
    let busy = false;

    // ── board (dir=rtl grid: column 1 is the rightmost, where an across word starts) ──
    const board = h('div', {
      class: 'cw-board', testid: 'cw-board', role: 'grid', 'aria-label': G.events.crossword.grid,
      style: { '--cols': model.width, '--rows': model.height },
    });
    const cellEls = new Map<string, HTMLButtonElement>();
    const startNumber = new Map<string, number>();
    entries.forEach((e, i) => { startNumber.set(cellKey(e.row, e.col), model.numbers[i]!); });
    for (let r = 0; r < model.height; r += 1) {
      for (let c = 0; c < model.width; c += 1) {
        if (!model.isCell(r, c)) continue;
        const num = startNumber.get(cellKey(r, c));
        const el = h('button', {
          type: 'button', class: 'cw-cell', tabindex: '-1', role: 'gridcell', testid: `cw-cell-${r}-${c}`,
          'data-row': r, 'data-col': c,
          style: { gridRow: String(r + 1), gridColumn: String(c + 1) },
          onclick: () => {
            if (busy) return;
            ctx.audio.sfx('key');
            endCheer();
            model.selectCell(r, c);
            render();
          },
        },
        num ? h('span', { class: 'cw-num', 'aria-hidden': 'true' }, String(num)) : null,
        h('span', { class: 'cw-letter' }));
        cellEls.set(cellKey(r, c), el);
        board.appendChild(el);
      }
    }

    // ── clue lists (tap a clue to select its word) ──
    const clueEls: HTMLButtonElement[] = [];
    const clueList = (dir: 'across' | 'down', title: string, testid: string): HTMLElement =>
      h('section', { class: 'cw-clues', testid },
        h('h3', { class: 'cw-clues-title' }, title),
        h('ul', { class: 'cw-clue-list' },
          entries.flatMap((e, i) => {
            if (e.dir !== dir) return [];
            const btn = h('button', {
              type: 'button', class: 'cw-clue', tabindex: '-1', testid: `cw-clue-${i}`,
              onclick: () => {
                if (busy) return;
                ctx.audio.sfx('key');
                endCheer();
                model.select(i);
                render();
              },
            }, G.events.crossword.clue(model.numbers[i]!, e.clue));
            clueEls[i] = btn;
            return [h('li', null, btn)];
          })));
    const lists = h('div', { class: 'cw-lists' },
      clueList('across', G.events.crossword.across, 'cw-clues-across'),
      clueList('down', G.events.crossword.down, 'cw-clues-down'));

    // ── the selected clue, right above the keyboard ──
    const signHost = h('div', { class: 'cw-sign-host', testid: 'cw-sign-host' });
    const revealBtn = stoneButton({
      label: G.events.crossword.reveal, variant: 'red', testid: 'cw-reveal',
      onClick: () => { if (!busy) doReveal(); },
    });
    revealBtn.classList.add('cw-reveal');
    revealBtn.hidden = true;

    const kb = createHebrewKeyboard({
      onKey: (ch) => { if (!busy) { endCheer(); typeLetter(ch); } },
      onBackspace: () => {
        if (busy) return;
        endCheer();
        if (model.backspace()) render();
      },
      onSubmit: () => { if (!busy) doCheck(); },
      sfx: () => ctx.audio.sfx('key'),
    });

    const scroller = h('div', { class: 'cw-scroll' }, h('div', { class: 'cw-board-wrap' }, board), lists);
    host.append(scroller, h('div', { class: 'cw-dock' }, signHost, revealBtn, kb));

    /** Fade the scroller's bottom edge only when more content waits below AND the fade would not touch the board. */
    function updateFade(): void {
      const more = scroller.scrollTop + scroller.clientHeight < scroller.scrollHeight - 2;
      const clear = board.getBoundingClientRect().bottom <= scroller.getBoundingClientRect().bottom - 22;
      scroller.classList.toggle('cw-fade', more && clear);
    }
    scroller.addEventListener('scroll', updateFade, { passive: true });
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(updateFade).observe(scroller);
    requestAnimationFrame(updateFade);
    host.classList.add('ev-crossword');

    /** Scroll only the board's own scroller (scrollIntoView would also shift the whole screen under the header). */
    function keepInView(el: HTMLElement | undefined): void {
      if (!el) return;
      // the whole board fits: never leave its top row half hidden under the instruction line
      if (board.offsetHeight <= scroller.clientHeight && board.getBoundingClientRect().top < scroller.getBoundingClientRect().top) { scroller.scrollTop = 0; return; }
      const sr = scroller.getBoundingClientRect();
      const er = el.getBoundingClientRect();
      // the margin keeps the active cell's focus ring and shadow (3px + 2px) fully inside the scroller
      if (er.top < sr.top + 6) scroller.scrollTop -= sr.top + 6 - er.top;
      else if (er.bottom > sr.bottom - 8) scroller.scrollTop += er.bottom - (sr.bottom - 8);
    }

    /**
     * One celebration at a time. A mid-game praise only takes the place of the sign's small tab, so the next
     * clue stays readable; it ends at the next tap of the child. The final one (all words found) takes the whole
     * sign, because no clue is left to read, and stays.
     */
    let cheering = false;
    let cheerText: string | null = null;
    let cheerTimer: ReturnType<typeof setTimeout> | undefined;
    function endCheer(): void {
      if (!cheering || busy) return;
      cheering = false;
      cheerText = null;
      if (cheerTimer) clearTimeout(cheerTimer);
      render();
    }
    function showCheer(text: string, ms: number | null, cls = ''): void {
      if (noteTimer) clearTimeout(noteTimer);
      if (cheerTimer) clearTimeout(cheerTimer);
      cheering = true;
      if (ms === null) {
        signHost.replaceChildren(h('div', { class: `hint-card ev-sign cw-cheer ${cls}`, testid: 'cw-cheer', role: 'status' }, text));
        return;
      }
      cheerText = text;
      cheerTimer = setTimeout(() => { cheering = false; cheerText = null; if (env.alive() && !busy) render(); }, ms);
      render();
    }

    // ── rendering ──
    function render(): void {
      const sel = model.selected;
      const inSel = new Set(entryCells(entries[sel]!).map((c) => cellKey(c.row, c.col)));
      const cur = model.cellsOf(sel)[model.cursor];
      for (const [k, el] of cellEls) {
        const [r, c] = k.split(',').map(Number) as [number, number];
        const state = model.cellState(r, c);
        const letter = model.letterAt(r, c);
        el.className = `cw-cell cw-${state}${inSel.has(k) ? ' cw-in-entry' : ''}${cur && cur.row === r && cur.col === c ? ' cw-cursor' : ''}`;
        el.querySelector('.cw-letter')!.textContent = letter;
        el.setAttribute('aria-label', letter ? `${G.events.crossword.cell(r + 1, c + 1)}: ${letter}` : G.events.crossword.cell(r + 1, c + 1));
        el.dataset.letter = letter;
        el.dataset.state = state;
      }
      clueEls.forEach((btn, i) => {
        btn.classList.toggle('is-selected', i === sel);
        btn.classList.toggle('is-done', model.isDone(i));
        btn.dataset.done = model.isDone(i) ? (model.isRevealed(i) ? 'revealed' : 'solved') : '0';
      });
      const e = entries[sel]!;
      const dirLabel = e.dir === 'across' ? G.events.crossword.across : G.events.crossword.down;
      const sign = clueSign(`${dirLabel} ${model.numbers[sel]}`, e.clue, 'cw-sign', G.events.crossword.letters(e.length));
      sign.dataset.entry = String(sel);
      if (cheerText !== null) {
        sign.classList.add('is-praising');
        sign.querySelector('.hint-tab')!.replaceChildren(h('span', { class: 'cw-praise', testid: 'cw-cheer', role: 'status' }, cheerText));
      }
      if (!busy || !cheering) signHost.replaceChildren(sign);
      revealBtn.hidden = !model.canReveal(sel);
      const complete = model.cellsOf(sel).every((c) => model.letterAt(c.row, c.col) !== '');
      keyboardSetSubmit(kb, !busy && !model.isDone(sel) && complete);
      keepInView(cellEls.get(cellKey(cur?.row ?? 0, cur?.col ?? 0)));
    }

    function typeLetter(ch: string): void {
      if (model.isDone(model.selected)) return;
      if (model.type(ch)) render();
    }

    function entryEls(i: number): HTMLElement[] {
      return model.cellsOf(i).map((c) => cellEls.get(cellKey(c.row, c.col))!).filter(Boolean);
    }

    function advance(): void {
      const next = model.nextOpen();
      if (next >= 0) model.select(next);
    }

    /** The "not exact yet" message replaces the clue sign for a moment: it never covers the grid and never stacks. */
    let noteTimer: ReturnType<typeof setTimeout> | undefined;
    function showWrongNote(): void {
      signHost.replaceChildren(h('div', { class: 'hint-card ev-sign cw-note', testid: 'cw-note', role: 'status' }, G.events.crossword.wrong));
      if (noteTimer) clearTimeout(noteTimer);
      noteTimer = setTimeout(() => { if (env.alive() && !busy) render(); }, 2600);
    }

    function doCheck(): void {
      endCheer();
      const i = model.selected;
      const verdict = model.checkSelected();
      if (verdict === 'incomplete') {
        pulse(board, 'nudge', 350);
        return;
      }
      if (verdict === 'wrong') {
        ctx.audio.sfx('wrong');
        render();
        entryEls(i).forEach((el) => pulse(el, 'shake', 520));
        showWrongNote();
        return;
      }
      ctx.audio.sfx('correct');
      render();
      const els = entryEls(i);
      els.forEach((el, k) => {
        el.style.animationDelay = `${k * 60}ms`;
        pulse(el, 'bounce', 700 + k * 60);
      });
      const first = els[0];
      if (first) void burstFrom(host, first, { count: 14, palette: [...PARTICLE_PALETTES.gold, ...PARTICLE_PALETTES.grass] });
      afterWord();
      if (!model.allDone()) showCheer(pick(G.exercise.praise), 1100);
    }

    function doReveal(): void {
      endCheer();
      const i = model.selected;
      if (!model.canReveal(i)) return;
      model.reveal(i);
      ctx.audio.sfx('unlock');
      render();
      afterWord();
    }

    function afterWord(): void {
      if (model.allDone()) {
        void finish();
        return;
      }
      advance();
      render();
    }

    async function finish(): Promise<void> {
      busy = true;
      render();
      kb.classList.add('kb-off');
      ctx.audio.sfx('victory');
      scroller.scrollTop = 0;
      showCheer(G.events.crossword.solved, null, 'cw-cheer-final');
      confettiRain(host, 36);
      await sleep(1300);
      if (env.alive()) resolve(model.results());
    }

    // ── test-hook driver: plays through the same functions as the taps ──
    env.register(async (mode: SolveMode) => {
      let firstOpen = true;
      for (let i = 0; i < entries.length && env.alive(); i += 1) {
        if (model.isDone(i) || busy) continue;
        model.select(i);
        render();
        if (mode === 'fail' || (mode === 'with-miss' && firstOpen)) {
          model.reveal(i);
          ctx.audio.sfx('unlock');
          render();
          afterWord();
        } else {
          for (const ch of Array.from(entries[i]!.answer)) typeLetter(ch);
          doCheck();
        }
        firstOpen = false;
        await sleep(0);
      }
    });

    render();
  });
}
