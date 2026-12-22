/**
 * The experience line of a round summary: the level badge and a bar that fills while the child watches. When the
 * round gained a level, the bar fills to the top, the badge pops with the new level (and a fanfare), its own line
 * says it, and the bar fills again from the start. Nothing here shows a number to beat; the bar is a picture.
 */
import type { SfxName } from '../../core/types';
import { G } from '../../i18n/he-game';
import { MATH_FLOWS } from '../../i18n/math/flows';
import { h, pulse, sleep } from '../dom';
import { xpInfo } from '../format';

export interface XpStep {
  /** Where the bar ends this step, 0..100. */
  toPct: number;
  /** The step ends at the top of the bar: this is the level reached. */
  levelUp?: number;
}

export interface XpPlan {
  levelBefore: number;
  levelAfter: number;
  fromPct: number;
  steps: XpStep[];
}

const clampPct = (n: number): number => Math.max(0, Math.min(100, n));

/** What the bar does for a gain from `before` to `after` XP. A gain of zero or less is just the bar where it is. */
export function xpPlan(before: number, after: number): XpPlan {
  const b = Math.max(0, before);
  const a = Math.max(b, after);
  const from = xpInfo(b);
  const to = xpInfo(a);
  const steps: XpStep[] = [];
  for (let lvl = from.level + 1; lvl <= to.level; lvl += 1) steps.push({ toPct: 100, levelUp: lvl });
  steps.push({ toPct: clampPct(to.pct * 100) });
  return { levelBefore: from.level, levelAfter: to.level, fromPct: clampPct(from.pct * 100), steps };
}

/** Time to fill the whole bar, ms; a part of the bar takes a part of it (never less than 260). */
const FULL_FILL_MS = 900;
const POP_HOLD_MS = 500;
const START_DELAY_MS = 350;

export interface XpLine {
  el: HTMLElement;
  /** Run the animation (once; a second call returns the first). Resolves at the end. */
  play(): Promise<void>;
}

export function xpLine(opts: { before: number; after: number; sfx: (name: SfxName) => void; reduced?: boolean }): XpLine {
  const plan = xpPlan(opts.before, opts.after);
  const info = xpInfo(Math.max(opts.before, opts.after));
  const fill = h('i', { class: 'xp-fill', style: { width: `${plan.fromPct}%` } });
  const bar = h('div', {
    class: 'xp-bar', testid: 'xp-bar', role: 'progressbar', 'data-state': 'idle', 'data-pct': String(Math.round(plan.fromPct)),
    'aria-valuenow': String(Math.round(plan.fromPct)), 'aria-valuemin': '0', 'aria-valuemax': '100',
    'aria-label': MATH_FLOWS.mining.xpBarAria(info.into, info.span),
  }, fill);
  const badge = h('div', {
    class: 'level-badge', testid: 'level-badge', role: 'img', 'data-level': String(plan.levelBefore), 'aria-label': MATH_FLOWS.mining.levelAria(plan.levelBefore),
  }, String(plan.levelBefore));
  const lineHost = h('div', { class: 'level-up-host' });
  const el = h('div', { class: 'xp-line', testid: 'xp-line' }, h('div', { class: 'xp-row' }, badge, bar), lineHost);

  const setPct = (pct: number, ms: number): void => {
    fill.style.transition = ms > 0 ? `width ${ms}ms linear` : 'none';
    fill.style.width = `${pct}%`;
    bar.dataset.pct = String(Math.round(pct));
    bar.setAttribute('aria-valuenow', String(Math.round(pct)));
  };
  const pop = (level: number): void => {
    badge.dataset.level = String(level);
    badge.textContent = String(level);
    badge.setAttribute('aria-label', MATH_FLOWS.mining.levelAria(level));
    pulse(badge, 'is-popped', 700);
    let line = lineHost.querySelector<HTMLElement>('[data-testid="level-up-line"]');
    if (!line) {
      line = h('div', { class: 'level-up-line', testid: 'level-up-line', role: 'status' });
      lineHost.appendChild(line);
    }
    line.textContent = G.levelUp(level);
    opts.sfx('level-up');
  };

  let running: Promise<void> | null = null;
  async function run(): Promise<void> {
    if (opts.reduced) {
      for (const s of plan.steps) if (s.levelUp !== undefined) pop(s.levelUp);
      setPct(plan.steps.at(-1)!.toPct, 0);
      bar.dataset.state = 'done';
      return;
    }
    await sleep(START_DELAY_MS);
    bar.dataset.state = 'filling';
    let at = plan.fromPct;
    for (const step of plan.steps) {
      const ms = Math.max(260, Math.round(FULL_FILL_MS * (Math.abs(step.toPct - at) / 100)));
      setPct(step.toPct, ms);
      await sleep(ms);
      at = step.toPct;
      if (step.levelUp !== undefined) {
        pop(step.levelUp);
        await sleep(POP_HOLD_MS);
        // the next level starts with an empty bar
        setPct(0, 0);
        at = 0;
      }
    }
    bar.dataset.state = 'done';
  }
  return { el, play: () => (running ??= run()) };
}
