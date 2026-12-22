/** A mob or boss portrait with optional health segments. Hit, stomp and poof animations. */
import type { BossKind, MobKind } from '../../app/contracts';
import { bossPortraitSvg, mobPortraitSvg } from '../../art/ui';
import { BOSS_NAMES, G, MOB_NAMES } from '../../i18n/he-game';
import { h, markup, pulse } from '../dom';
import { burstFrom } from './feedback';

export type FoeKind = { mob: MobKind } | { boss: BossKind };

export interface FoeView {
  el: HTMLElement;
  /** Show `left` of the boss's `max` segments (no animation). */
  setHealth(left: number): void;
  /** A correct answer lands: flash, shake, particles; the next health segment breaks (boss). */
  hit(host: HTMLElement): void;
  /** The child missed: the foe stamps and grows for a moment. */
  stomp(): void;
  /** The child missed and the foe is pleased: it bobs and wobbles for a moment (the math boss). */
  laugh(): void;
  /** The foe is beaten: puffs away in a cloud. */
  poof(host: HTMLElement): Promise<void>;
  /** Boss falls: long wobble, flash, crumble. Resolves when it is over. */
  defeat(host: HTMLElement): Promise<void>;
}

const CLOUD = ['#ffffff', '#e4e4e4', '#c9c9c9', '#f6eedc'];

export function createFoe(kind: FoeKind, opts: { size?: 'sm' | 'lg'; hp?: { left: number; max: number } } = {}): FoeView {
  const isBoss = 'boss' in kind;
  const svg = 'boss' in kind ? bossPortraitSvg(kind.boss) : mobPortraitSvg(kind.mob);
  const name = 'boss' in kind ? BOSS_NAMES[kind.boss] : MOB_NAMES[kind.mob];
  const art = markup(svg, 'foe-art');
  art.setAttribute('role', 'img');
  art.setAttribute('aria-label', name);
  const segs: HTMLElement[] = [];
  let bar: HTMLElement | null = null;
  let max = opts.hp?.max ?? 0;
  if (opts.hp) {
    bar = h('div', { class: 'foe-hp', testid: 'boss-hp', role: 'img' });
    for (let i = 0; i < max; i += 1) {
      const seg = h('i', { class: 'hp-seg' });
      segs.push(seg);
      bar.appendChild(seg);
    }
  }
  const setHealth = (left: number): void => {
    const n = Math.max(0, Math.min(max, left));
    bar?.setAttribute('data-left', String(n));
    bar?.setAttribute('aria-label', G.boss.healthAria(n, max));
    segs.forEach((seg, i) => seg.classList.toggle('hp-seg-off', i >= n));
  };
  if (opts.hp) setHealth(opts.hp.left);
  const el = h('div', { class: ['foe', isBoss ? 'foe-boss' : 'foe-mob', opts.size === 'lg' && 'foe-lg'], testid: isBoss ? 'foe-boss' : 'foe-mob' }, art, bar);

  return {
    el,
    setHealth,
    hit(host) {
      pulse(art, 'foe-hit', 520);
      void burstFrom(host, art, { count: 16, palette: ['#ff7a64', '#ffd24a', '#fff0a0', '#c4513b'], spread: 120 });
      if (bar) {
        const left = Number(bar.dataset.left ?? max) - 1;
        const seg = segs[Math.max(0, left)];
        if (seg) pulse(seg, 'hp-seg-break', 600);
        setHealth(left);
      }
    },
    stomp() {
      pulse(art, 'foe-stomp', 620);
    },
    laugh() {
      pulse(art, 'foe-laugh', 900);
    },
    async poof(host) {
      art.classList.add('foe-poof');
      await burstFrom(host, art, { count: 20, palette: CLOUD, spread: 110 });
    },
    async defeat(host) {
      art.classList.add('foe-defeat');
      el.classList.add('foe-falling');
      const rect = art;
      // three staggered blasts while it crumbles
      void burstFrom(host, rect, { count: 26, palette: CLOUD.concat(['#ffd24a', '#ff7a64']), spread: 170 });
      await new Promise((r) => setTimeout(r, 380));
      void burstFrom(host, rect, { count: 30, palette: ['#ffd24a', '#fff0a0', '#f4b400', '#ffffff'], spread: 220 });
      await new Promise((r) => setTimeout(r, 420));
      await burstFrom(host, rect, { count: 34, palette: ['#ffd24a', '#fff0a0', '#7fe05a', '#6ab4f0', '#ff7a64'], spread: 260 });
    },
  };
}
