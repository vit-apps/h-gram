/** Juice: DOM particles, shake, flashes. All optional-motion aware. */
import { h, prefersReducedMotion } from '../dom';

const STONE = ['#8b8b8b', '#6b6b6b', '#a5a5a5', '#555'];
const DIRT = ['#8a5a2b', '#6b4423', '#a9743b', '#5a3a1c'];
const GRASS = ['#5fae3a', '#4a9030', '#7ac94a', '#3d7a28'];
const GOLD = ['#ffd24a', '#f4b400', '#fff0a0', '#c98a00'];
export const PARTICLE_PALETTES = { stone: STONE, dirt: DIRT, grass: GRASS, gold: GOLD } as const;

/**
 * Block-break burst: little squares fly out of (x, y) in viewport px inside `host`.
 * Returns when the animation ends (resolves immediately with reduced motion).
 */
export function burstParticles(
  host: HTMLElement,
  x: number,
  y: number,
  opts: { count?: number; palette?: readonly string[]; spread?: number } = {},
): Promise<void> {
  if (prefersReducedMotion()) return Promise.resolve();
  const count = opts.count ?? 18;
  const palette = opts.palette ?? [...STONE, ...GRASS];
  const spread = opts.spread ?? 150;
  const layer = h('div', { class: 'particles', 'aria-hidden': 'true' });
  host.appendChild(layer);
  // Keep every particle (including its rotated corners) inside the host and the screen: nothing sticks out sideways.
  const hostRect = host.getBoundingClientRect();
  const vw = typeof window !== 'undefined' ? window.innerWidth : 0;
  const maxX = Math.min(hostRect.width || Infinity, vw > 0 ? vw - hostRect.left : Infinity);
  const clampDx = (px: number, dx: number, half: number): number => {
    if (!Number.isFinite(maxX)) return dx;
    const m = half * 1.5 + 2; // rotated square corner reach + border
    return Math.max(m - px, Math.min(maxX - m - px, dx));
  };
  const anims: Promise<unknown>[] = [];
  for (let i = 0; i < count; i += 1) {
    const size = 6 + Math.round(Math.random() * 8);
    const p = h('i', {
      class: 'particle',
      style: {
        width: `${size}px`, height: `${size}px`, left: `${x}px`, top: `${y}px`,
        background: palette[i % palette.length]!,
      },
    });
    layer.appendChild(p);
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.6;
    const dist = spread * (0.4 + Math.random() * 0.6);
    const dx = clampDx(x, Math.cos(angle) * dist, size / 2);
    const dy = Math.sin(angle) * dist - 40;
    if (typeof p.animate === 'function') {
      const a = p.animate(
        [
          { transform: 'translate(-50%,-50%) scale(1) rotate(0deg)', opacity: 1 },
          { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(.9) rotate(${Math.random() * 360}deg)`, opacity: 1, offset: 0.55 },
          { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy + 120}px)) scale(.3) rotate(${Math.random() * 540}deg)`, opacity: 0 },
        ],
        { duration: 650 + Math.random() * 250, easing: 'cubic-bezier(.2,.7,.4,1)', fill: 'forwards' },
      );
      anims.push(a.finished.catch(() => undefined));
    }
  }
  return Promise.all(anims).then(() => layer.remove());
}

/** Burst from the centre of an element. */
export function burstFrom(host: HTMLElement, from: Element, opts?: Parameters<typeof burstParticles>[3]): Promise<void> {
  const hostRect = host.getBoundingClientRect();
  const r = from.getBoundingClientRect();
  return burstParticles(host, r.left - hostRect.left + r.width / 2, r.top - hostRect.top + r.height / 2, opts);
}

/** Floating word ("מצוין!") that rises and fades. */
export function floatWord(host: HTMLElement, text: string, cls = ''): HTMLElement {
  const el = h('div', { class: ['float-word', cls], 'aria-hidden': 'true' }, text);
  host.appendChild(el);
  setTimeout(() => el.remove(), 1400);
  return el;
}

export function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]!;
}

const CONFETTI = ['#ffd24a', '#7fe05a', '#6ab4f0', '#ff7a64', '#f6eedc', '#c98cff'];

/** A short rain of colored paper squares from the top of `host`. */
export function confettiRain(host: HTMLElement, count = 40): void {
  if (prefersReducedMotion()) return;
  const layer = h('div', { class: 'confetti', 'aria-hidden': 'true' });
  host.appendChild(layer);
  for (let i = 0; i < count; i += 1) {
    const size = 7 + Math.round(Math.random() * 7);
    layer.appendChild(h('i', {
      class: 'confetto',
      style: {
        width: `${size}px`, height: `${Math.round(size * 1.4)}px`, background: CONFETTI[i % CONFETTI.length]!,
        insetInlineStart: `${Math.round(Math.random() * 100)}%`,
        animationDelay: `${Math.round(Math.random() * 900)}ms`,
        animationDuration: `${1800 + Math.round(Math.random() * 1400)}ms`,
        '--sway': `${Math.round((Math.random() - 0.5) * 120)}px`,
      },
    }));
  }
  setTimeout(() => layer.remove(), 4200);
}
