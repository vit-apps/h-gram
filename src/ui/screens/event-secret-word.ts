/** המנעול הסודי: a Wordle-style lock. Six tries, the clue from the start, tiles flip to green, yellow or grey. */
import { FINALS } from '../../core/hebrew';
import { guessVerdict, scoreGuess } from '../../core/puzzles/secret-word';
import type { SecretWord } from '../../core/puzzles/secret-word';
import { G } from '../../i18n/he-game';
import { stoneButton } from '../components/button';
import { confettiRain } from '../components/feedback';
import { createHebrewKeyboard, keyboardSetKeyState, keyboardSetSubmit } from '../components/keyboard';
import { h, pulse, sleep } from '../dom';
import { MAX_TRIES, SecretModel } from '../event-model';
import type { EventResult, Mark } from '../event-model';
import type { SolveMode } from '../event-bridge';
import { clueSign } from './event-kit';
import type { GameEnv } from './event-kit';

export type SecretPuzzle = Pick<SecretWord, 'itemId' | 'answer' | 'clue' | 'length'>;

const MARK_LABEL: Record<Mark, string> = { hit: G.events.secret.hit, near: G.events.secret.near, miss: G.events.secret.miss };
const FLIP_MS = 240;

export function playSecretWord(env: GameEnv, puzzle: SecretPuzzle): Promise<EventResult[]> {
  const { ctx, host } = env;
  return new Promise<EventResult[]>((resolve) => {
    const model = new SecretModel(
      puzzle.answer,
      (answer, guess) => scoreGuess(answer, guess) as Mark[],
      (answer, guess) => guessVerdict(answer, guess),
    );
    let busy = false;
    const n = model.length;

    const sign = puzzle.clue ? clueSign(G.exercise.clueTab, puzzle.clue, 'sw-clue') : null;
    const tries = h('div', { class: 'sw-tries', testid: 'sw-tries', role: 'status', 'aria-live': 'polite' });
    const rows: HTMLElement[][] = [];
    const board = h('div', { class: 'sw-board', testid: 'sw-board', role: 'grid', 'aria-label': G.events.secret.board, style: { '--n': n } },
      Array.from({ length: MAX_TRIES }, (_, r) => {
        const tiles = Array.from({ length: n }, (_, c) =>
          h('div', { class: 'sw-tile', role: 'gridcell', testid: `sw-tile-${r}-${c}`, 'aria-label': G.events.secret.empty }, h('span', { class: 'sw-glyph' })));
        rows.push(tiles);
        return h('div', { class: 'sw-row', role: 'row', testid: `sw-row-${r}`, 'aria-label': G.events.secret.row(r + 1) }, tiles);
      }));

    const kb = createHebrewKeyboard({
      onKey: (ch) => { if (!busy && model.type(ch)) renderCurrent(); },
      onBackspace: () => { if (!busy && model.backspace()) renderCurrent(); },
      onSubmit: () => { if (!busy) void submit(); },
      sfx: () => ctx.audio.sfx('key'),
    });
    const keyboardHost = h('div', { class: 'sw-dock' }, kb);

    host.classList.add('ev-secret');
    host.append(...(sign ? [sign] : []), tries, board, keyboardHost);

    function renderTries(): void {
      tries.textContent = model.status === 'playing' ? G.events.secret.triesLeft(model.triesLeft) : '';
      tries.dataset.left = String(model.triesLeft);
    }

    /** The row being typed. */
    function renderCurrent(): void {
      const r = model.rows.length;
      const row = rows[r];
      if (!row) return;
      const letters = model.currentLetters();
      row.forEach((tile, c) => {
        const ch = letters[c] ?? '';
        tile.querySelector('.sw-glyph')!.textContent = ch;
        tile.classList.toggle('is-filled', ch !== '');
        tile.setAttribute('aria-label', ch || G.events.secret.empty);
        tile.dataset.letter = ch;
      });
      keyboardSetSubmit(kb, !busy && model.status === 'playing' && letters.length === n);
    }

    function paintKeys(): void {
      for (const [letter, state] of model.keyStates()) {
        keyboardSetKeyState(kb, letter, state);
        const fin = FINALS[letter];
        if (fin) keyboardSetKeyState(kb, fin, state);
      }
    }

    /** Flip the just-scored row one tile at a time. */
    async function flipRow(r: number): Promise<void> {
      const row = rows[r]!;
      const { guess, marks } = model.rows[r]!;
      const letters = Array.from(guess);
      for (let c = 0; c < row.length; c += 1) {
        const tile = row[c]!;
        ctx.audio.sfx('tile-flip');
        tile.classList.add('is-flipping');
        await sleep(FLIP_MS / 2);
        if (!env.alive()) return;
        tile.classList.remove('is-filled');
        tile.classList.add(`is-${marks[c]}`);
        tile.dataset.state = marks[c];
        tile.dataset.letter = letters[c] ?? '';
        tile.setAttribute('aria-label', MARK_LABEL[marks[c]!]);
        await sleep(FLIP_MS / 2);
      }
    }

    async function submit(): Promise<void> {
      if (busy || model.status !== 'playing') return;
      const step = model.submit();
      if (step.kind === 'short') {
        pulse(rows[model.rows.length]?.[0]?.parentElement ?? board, 'nudge', 350);
        return;
      }
      if (step.kind === 'nudge-end' || step.kind === 'nudge-middle') {
        ctx.toast(step.kind === 'nudge-end' ? G.events.secret.finalAtEnd : G.events.secret.finalInMiddle);
        const row = rows[model.rows.length]?.[0]?.parentElement;
        if (row) pulse(row, 'shake', 520);
        return;
      }
      busy = true;
      keyboardSetSubmit(kb, false);
      await flipRow(model.rows.length - 1);
      if (!env.alive()) return;
      paintKeys();
      renderTries();
      if (step.kind === 'solved') {
        ctx.audio.sfx('unlock');
        ctx.audio.sfx('victory');
        const tilesRow = rows[model.rows.length - 1]!;
        tilesRow.forEach((t, i) => { t.style.animationDelay = `${i * 70}ms`; pulse(t, 'bounce', 800); });
        tries.textContent = G.events.secret.solved;
        tries.classList.add('is-cheer');
        pulse(tries, 'bounce', 600);
        confettiRain(host, 36);
        kb.classList.add('kb-off');
        await sleep(1400);
        if (env.alive()) resolve([{ itemId: puzzle.itemId, outcome: model.outcome() }]);
        return;
      }
      if (step.kind === 'lost') {
        ctx.audio.sfx('wrong');
        showAnswer();
        return;
      }
      ctx.audio.sfx('wrong');
      busy = false;
      renderCurrent();
    }

    /** Unsolved: show the word and let the child hear it. */
    function showAnswer(): void {
      const item = ctx.content.get(puzzle.itemId);
      const hear = ctx.tts.available()
        ? stoneButton({
          label: G.exercise.hear, aria: G.exercise.hearWord, icon: '🔊', testid: 'sw-hear',
          onClick: () => { void (item ? ctx.tts.sayItem(item) : ctx.tts.say(puzzle.answer)).catch(() => undefined); },
        })
        : null;
      const done = stoneButton({
        label: G.common.continue, variant: 'green', big: true, testid: 'sw-continue',
        onClick: () => resolve([{ itemId: puzzle.itemId, outcome: model.outcome() }]),
      });
      const panel = h('div', { class: 'sw-reveal', testid: 'sw-reveal' },
        h('div', { class: 'feedback-label' }, G.events.secret.unsolved),
        h('div', { class: 'sw-answer', testid: 'sw-answer', 'data-answer': puzzle.answer }, puzzle.answer),
        h('div', { class: 'feedback-actions' }, hear, done));
      keyboardHost.replaceChildren(panel);
      tries.textContent = '';
    }

    // ── test-hook driver: types and submits through the same functions as the keys ──
    env.register(async (mode: SolveMode) => {
      const typeWord = (word: string) => { for (const ch of Array.from(word)) if (model.type(ch)) renderCurrent(); };
      const wait = async () => { while (busy && env.alive() && model.status === 'playing') await sleep(30); };
      if (mode === 'clean') {
        typeWord(puzzle.answer);
        await submit();
        return;
      }
      // with-miss and fail both lose the one word (a miss)
      const wrong = 'א'.repeat(n);
      for (let i = 0; i < MAX_TRIES && env.alive() && model.status === 'playing'; i += 1) {
        await wait();
        typeWord(wrong);
        await submit();
      }
      await wait();
      for (let t = 0; t < 100 && env.alive() && model.status === 'lost'; t += 1) {
        const btn = host.querySelector<HTMLElement>('[data-testid="sw-continue"]');
        if (btn) { btn.click(); break; }
        await sleep(30);
      }
    });

    renderTries();
    renderCurrent();
  });
}
