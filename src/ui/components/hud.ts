import type { SaveState } from '../../core/types';
import { G } from '../../i18n/he-game';
import { xpInfo } from '../format';
import { h } from '../dom';
import { createHearts } from './hearts';
import type { HeartsView } from './hearts';

export interface HudView {
  el: HTMLElement;
  hearts: HeartsView;
  update(state: SaveState): void;
}

/** Top-of-screen status: hearts, XP bar with level, streak chip. */
export function createHud(state: SaveState): HudView {
  const hearts = createHearts(state.hearts);
  const levelChip = h('span', { class: 'xp-level pixel', testid: 'hud-level' });
  const xpFill = h('i', { class: 'xp-fill' });
  const xpBar = h('div', { class: 'xp-bar', role: 'progressbar', testid: 'hud-xp' }, xpFill);
  const streak = h('span', { class: 'chip streak', testid: 'hud-streak' });
  const el = h('div', { class: 'hud' },
    hearts.el,
    h('div', { class: 'xp-row' }, levelChip, xpBar, streak),
  );
  const update = (s: SaveState) => {
    hearts.set(s.hearts);
    const x = xpInfo(s.xp);
    levelChip.textContent = String(x.level);
    levelChip.setAttribute('aria-label', G.hud.level(x.level));
    xpFill.style.width = `${Math.round(x.pct * 100)}%`;
    xpBar.setAttribute('aria-valuenow', String(Math.round(x.pct * 100)));
    const days = s.stats.streakDays;
    streak.hidden = days < 2;
    streak.textContent = days >= 2 ? `🔥 ${days}` : '';
    streak.setAttribute('aria-label', G.hud.streak(days));
  };
  update(state);
  return { el, hearts, update };
}
