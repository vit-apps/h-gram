/**
 * A sleeping boss: the portrait dimmed (with the closed-eyes look when the art provides it) and three pixel "Z"
 * blocks floating up from its head, one after another. Used on the boss card while the boss is not yet awake.
 */
import type { BossKind } from '../../app/contracts';
import { bossPortraitSvg } from '../../art/ui';
import { BOSS_NAMES } from '../../i18n/he-game';
import { h, markup } from '../dom';

/** The Z, 5x5 blocks: top bar, a diagonal from the top right down to the bottom left, bottom bar. */
export const PIXEL_Z = ['11111', '00010', '00100', '01000', '11111'] as const;

/** Size of one block, in px, per Z: small, medium, big. */
const Z_BLOCK_PX = [4, 5, 6] as const;
/** The Zs start one after another. */
const Z_STAGGER_S = 0.7;

function pixelZ(blockPx: number, delayS: number): HTMLElement {
  const cells: HTMLElement[] = [];
  for (const row of PIXEL_Z) for (const c of row) cells.push(h('i', { class: c === '1' ? 'on' : '' }));
  const z = h('span', { class: 'pz', style: { '--pz': String(blockPx), animationDelay: `${delayS}s` } }, ...cells);
  return z;
}

/**
 * The art may offer a closed-eyes look (`{ asleep: true }`, block-artist); until it does, the call is the same as the
 * awake portrait and the dimming plus the Zs carry the sleep.
 */
type PortraitFn = (kind: BossKind, look?: { asleep?: boolean }) => string;

export function sleepingBoss(kind: BossKind): HTMLElement {
  const portrait = markup((bossPortraitSvg as PortraitFn)(kind, { asleep: true }), 'boss-art boss-asleep');
  portrait.setAttribute('role', 'img');
  portrait.setAttribute('aria-label', BOSS_NAMES[kind]);
  const zzz = h('div', { class: 'boss-zzz', 'aria-hidden': 'true' },
    Z_BLOCK_PX.map((px, i) => pixelZ(px, i * Z_STAGGER_S)));
  return h('div', { class: 'boss-sleeping', testid: 'boss-sleeping' }, portrait, zzz);
}
