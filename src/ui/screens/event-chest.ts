/** The treasure chest that closes every event: a tap opens it and the rewards pop out. */
import type { Drop } from '../../core/economy';
import { chestSvg } from '../../art/ui';
import { G } from '../../i18n/he-game';
import { stoneButton } from '../components/button';
import { dropRow } from '../components/drops';
import { burstFrom, confettiRain, PARTICLE_PALETTES } from '../components/feedback';
import { h, markup, pulse } from '../dom';
import { mergeDrops } from '../format';
import type { GameEnv } from './event-kit';

export interface ChestReveal {
  drops: readonly Drop[];
  xp: number;
  /** Every word was found without help. */
  clean: boolean;
  /** An unsolved word will come back for practice. */
  anyMiss: boolean;
}

/** Resolves when the child leaves the chest screen. */
export function showEventChest(env: Pick<GameEnv, 'ctx' | 'host' | 'alive'>, reveal: ChestReveal): Promise<void> {
  const { ctx, host } = env;
  return new Promise<void>((resolve) => {
    const art = h('div', { class: 'chest-art is-closed', testid: 'event-chest-art' }, markup(chestSvg(false), 'chest-ico'));
    const openBtn = stoneButton({ label: G.events.reward.open, icon: '🗝️', variant: 'gold', big: true, testid: 'event-chest-open' });
    const body = h('div', { class: 'chest-body' }, openBtn);
    const wrap = h('div', { class: 'chest-screen', testid: 'event-chest' },
      h('h2', { class: 'chest-title pixel' }, G.events.reward.title), art, body);
    host.replaceChildren(wrap);
    host.classList.add('ev-reward');
    pulse(art, 'wiggle', 900);

    openBtn.addEventListener('click', () => {
      openBtn.disabled = true;
      ctx.audio.sfx('chest-open');
      art.classList.remove('is-closed');
      art.classList.add('is-open');
      art.replaceChildren(markup(chestSvg(true), 'chest-ico'));
      void burstFrom(wrap, art, { count: 28, palette: [...PARTICLE_PALETTES.gold, '#7fe05a', '#6ab4f0'], spread: 170 });
      confettiRain(wrap, 40);
      const merged = mergeDrops([...reveal.drops]);
      const done = stoneButton({ label: G.events.reward.toWorld, variant: 'green', big: true, testid: 'event-chest-done', onClick: () => resolve() });
      const notes: HTMLElement[] = [];
      if (reveal.xp > 0) notes.push(h('div', { class: 'chip', testid: 'event-chest-xp' }, G.events.reward.xp(reveal.xp)));
      if (reveal.clean && !reveal.anyMiss) notes.push(h('div', { class: 'chip chip-good', testid: 'event-chest-clean' }, G.events.reward.clean));
      if (reveal.anyMiss) notes.push(h('div', { class: 'chip', testid: 'event-chest-help' }, G.events.reward.withHelp));
      body.replaceChildren(
        h('div', { class: 'chest-opened pixel', testid: 'event-chest-opened' }, G.events.reward.opened),
        dropRow(merged),
        ...notes,
        done,
      );
    });
  });
}
