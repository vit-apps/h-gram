/** הסוחר הנודד: a word wheel. The trader spills letter tiles; the child builds the hidden words by tapping. */
import { chestWordStatus } from '../../core/puzzles/letter-chest';
import type { LetterChest } from '../../core/puzzles/letter-chest';
import { toRegularForm } from '../../core/hebrew';
import { G } from '../../i18n/he-game';
import { stoneButton } from '../components/button';
import { burstFrom, confettiRain, PARTICLE_PALETTES } from '../components/feedback';
import { h, prefersReducedMotion, pulse, sleep } from '../dom';
import { ChestModel } from '../event-model';
import type { EventResult } from '../event-model';
import type { SolveMode } from '../event-bridge';
import type { GameEnv } from './event-kit';

/** A word-sized chip flies from the build line into its slot. Resolves at once without animation support. */
function flyTo(host: HTMLElement, text: string, from: Element, to: Element): Promise<void> {
  if (prefersReducedMotion()) return Promise.resolve();
  const chip = h('div', { class: 'lc-fly', 'aria-hidden': 'true' }, text);
  host.appendChild(chip);
  if (typeof chip.animate !== 'function') { chip.remove(); return Promise.resolve(); }
  const hr = host.getBoundingClientRect();
  const a = from.getBoundingClientRect();
  const b = to.getBoundingClientRect();
  const ax = a.left - hr.left + a.width / 2;
  const ay = a.top - hr.top + a.height / 2;
  const bx = b.left - hr.left + b.width / 2;
  const by = b.top - hr.top + b.height / 2;
  chip.style.left = `${ax}px`;
  chip.style.top = `${ay}px`;
  const anim = chip.animate(
    [
      { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 },
      { transform: `translate(calc(-50% + ${(bx - ax) / 2}px), calc(-50% + ${(by - ay) / 2 - 24}px)) scale(1.25)`, opacity: 1, offset: 0.5 },
      { transform: `translate(calc(-50% + ${bx - ax}px), calc(-50% + ${by - ay}px)) scale(0.8)`, opacity: 0.9 },
    ],
    { duration: 480, easing: 'ease-in-out', fill: 'forwards' },
  );
  // never wait longer than the animation itself (a browser without Web Animations would hang here)
  return Promise.race([anim.finished.catch(() => undefined), sleep(560)]).then(() => { chip.remove(); });
}

export function playLetterChest(env: GameEnv, puzzle: LetterChest): Promise<EventResult[]> {
  const { ctx, host } = env;
  return new Promise<EventResult[]>((resolve) => {
    const model = new ChestModel(
      puzzle.letters,
      puzzle.targets,
      (built, done) => chestWordStatus(puzzle, built, done),
    );
    let busy = false;
    /** The praise lives in the status line (never floats over the slots); one at a time, the last one stays. */
    let cheer = false;
    let cheerTimer: ReturnType<typeof setTimeout> | undefined;
    function showCheer(text: string, ms: number | null): void {
      if (cheerTimer) clearTimeout(cheerTimer);
      cheer = true;
      left.textContent = text;
      left.classList.add('is-cheer');
      pulse(left, 'bounce', 600);
      if (ms !== null) cheerTimer = setTimeout(() => { cheer = false; if (env.alive()) render(); }, ms);
    }

    // ── slots: one row per hidden word (boxes for the letters + the clue) ──
    const slotEls = puzzle.targets.map((t, i) => {
      const boxes = h('div', { class: 'lc-boxes', dir: 'rtl' },
        Array.from({ length: t.length }, () => h('span', { class: 'lc-box' }, h('span', { class: 'lc-box-glyph' }))));
      const row = h('div', { class: 'lc-slot', testid: `lc-slot-${i}`, role: 'group', 'aria-label': G.events.chest.slot(i + 1, t.length), 'data-length': t.length },
        boxes,
        h('span', { class: 'lc-clue' }, t.clue));
      return { row, boxes };
    });
    const slots = h('div', { class: 'lc-slots', testid: 'lc-slots' }, slotEls.map((s) => s.row));
    const left = h('div', { class: 'lc-left', testid: 'lc-left', role: 'status', 'aria-live': 'polite' });

    // ── the build line and the chest of tiles ──
    const buildLine = h('div', { class: 'lc-build', testid: 'lc-build', 'aria-label': G.events.chest.build, role: 'textbox', 'aria-readonly': 'true' });
    const tileEls = puzzle.letters.map((ch, i) =>
      h('button', {
        type: 'button', class: 'lc-tile', tabindex: '-1', testid: `lc-tile-${i}`, 'data-letter': ch, 'aria-label': ch,
        onclick: () => {
          if (busy) return;
          if (model.pressTile(i)) { ctx.audio.sfx('key'); render(); }
        },
      }, h('span', { class: 'lc-tile-glyph' }, ch)));
    const chest = h('div', { class: 'lc-chest', testid: 'lc-chest', role: 'group', 'aria-label': G.events.chest.lettersAria }, tileEls);

    const back = stoneButton({ icon: '⌫', aria: G.exercise.backspace, variant: 'red', testid: 'lc-back', onClick: () => { if (!busy && model.backspace()) { ctx.audio.sfx('key'); render(); } } });
    const submitBtn = stoneButton({ icon: '✔', aria: G.exercise.submit, variant: 'green', big: true, testid: 'lc-submit', onClick: () => { if (!busy) void submit(); } });
    // Help reveals a whole word (a miss), so it opens only after a real try or a while (review finding).
    let helpUnlocked = false;
    const unlockHelp = (): void => { if (!helpUnlocked) { helpUnlocked = true; render(); } };
    const helpTimer = setTimeout(() => { if (env.alive()) unlockHelp(); }, 25_000);
    void helpTimer;
    const helpBtn = stoneButton({ label: G.events.chest.help, icon: '💡', variant: 'gold', testid: 'lc-help', onClick: () => { if (!busy) doHelp(); } });
    const actions = h('div', { class: 'lc-actions' }, back, submitBtn, helpBtn);

    host.classList.add('ev-chest');
    host.append(slots, left, buildLine, chest, actions);

    function fillSlot(i: number, cls: 'is-found' | 'is-revealed'): void {
      const t = puzzle.targets[i]!;
      const { row, boxes } = slotEls[i]!;
      Array.from(t.answer).forEach((ch, k) => {
        const box = boxes.children[k] as HTMLElement | undefined;
        if (box) box.querySelector('.lc-box-glyph')!.textContent = ch;
      });
      row.classList.add(cls);
      row.dataset.state = cls === 'is-found' ? 'found' : 'revealed';
    }

    function render(): void {
      const built = model.displayBuilt();
      buildLine.replaceChildren(...Array.from(built).map((ch) => h('span', { class: 'lc-built-letter' }, ch)));
      buildLine.dataset.value = built;
      buildLine.classList.toggle('is-empty', built === '');
      tileEls.forEach((el, i) => {
        const used = model.isUsed(i);
        el.disabled = used;
        el.classList.toggle('is-used', used);
      });
      const open = puzzle.targets.length - model.foundCount();
      if (!cheer) {
        left.textContent = open > 0 ? G.events.chest.left(open) : G.events.chest.allFound;
        left.classList.toggle('is-cheer', false);
      }
      submitBtn.disabled = busy || built.length < 2;
      submitBtn.classList.toggle('is-disabled', submitBtn.disabled);
      helpBtn.disabled = busy || model.allDone() || !helpUnlocked;
    }

    async function submit(): Promise<void> {
      const fromEl = buildLine;
      const step = model.submit();
      if (step.kind === 'short') { pulse(buildLine, 'nudge', 350); return; }
      if (step.kind === 'not-target') {
        unlockHelp();
        ctx.audio.sfx('tap');
        pulse(buildLine, 'nudge', 450);
        ctx.toast(G.events.chest.notTarget);
        return;
      }
      if (step.kind === 'already') {
        ctx.toast(G.events.chest.alreadyFound);
        pulse(slotEls[step.index]!.row, 'nudge', 450);
        render();
        return;
      }
      // found: the word flies into its slot
      busy = true;
      ctx.audio.sfx('correct');
      const target = puzzle.targets[step.index]!;
      render();
      await flyTo(host, target.answer, fromEl, slotEls[step.index]!.row);
      if (!env.alive()) return;
      fillSlot(step.index, 'is-found');
      pulse(slotEls[step.index]!.row, 'bounce', 700);
      ctx.audio.sfx('pickup');
      void burstFrom(host, slotEls[step.index]!.row, { count: 14, palette: [...PARTICLE_PALETTES.gold, ...PARTICLE_PALETTES.grass] });
      busy = false;
      if (model.allDone()) { void finish(); return; }
      showCheer(G.events.chest.found, 1200);
      render();
    }

    function doHelp(): void {
      const i = model.help();
      if (i < 0) return;
      ctx.audio.sfx('unlock');
      model.clear();
      fillSlot(i, 'is-revealed');
      pulse(slotEls[i]!.row, 'bounce', 700);
      render();
      if (model.allDone()) void finish();
    }

    async function finish(): Promise<void> {
      busy = true;
      render();
      helpBtn.disabled = true;
      ctx.audio.sfx('victory');
      showCheer(G.events.chest.allFound, null);
      confettiRain(host, 36);
      await sleep(1300);
      if (env.alive()) resolve(model.results());
    }

    // ── test-hook driver ──
    env.register(async (mode: SolveMode) => {
      const wait = async () => { while (busy && env.alive() && !model.allDone()) await sleep(30); };
      let first = true;
      for (let i = 0; i < puzzle.targets.length && env.alive(); i += 1) {
        await wait();
        if (model.isDone(i) || model.allDone()) continue;
        if (mode === 'fail' || (mode === 'with-miss' && first)) {
          // help reveals the first open target, which is target i here
          doHelp();
        } else {
          model.clear();
          for (const ch of Array.from(puzzle.targets[i]!.answer)) {
            const reg = toRegularForm(ch);
            const id = puzzle.letters.findIndex((l, k) => l === reg && !model.isUsed(k));
            if (id >= 0) model.pressTile(id);
          }
          render();
          await submit();
        }
        first = false;
      }
    });

    render();
  });
}
