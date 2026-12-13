/** A block that cracks in three stages and breaks: the beat between a right answer and its drop. */
import type { AppCtx } from '../../app/contracts';
import type { BlockId } from '../../core/types';
import { itemName } from '../../i18n/he-game';
import { h, markup, sleep } from '../dom';
import { paletteForBlock } from '../format';
import { burstFrom, PARTICLE_PALETTES } from './feedback';
import { itemIcon } from './icons';

/** Pixel cracks on a 16×16 grid, three stages that add up. Pure shapes, no text. */
const CRACK_SVG =
  '<svg viewBox="0 0 16 16" shape-rendering="crispEdges" fill="none" stroke="rgba(10,6,2,.8)" stroke-width="1" stroke-linecap="square">' +
  '<path class="cr cr1" d="M8 0 L7 3 L9 5 L8 7"/>' +
  '<path class="cr cr2" d="M8 7 L5 9 L6 12 M9 5 L12 6 L13 9"/>' +
  '<path class="cr cr3" d="M5 9 L2 10 M6 12 L5 15 M13 9 L15 11 M8 7 L10 10 L9 13 L11 16"/>' +
  '</svg>';

export interface CrackingBlock {
  el: HTMLElement;
  /** Crack in stages, then burst. Resolves when the block is gone. */
  play(host: HTMLElement): Promise<void>;
}

export function crackingBlock(ctx: AppCtx, block: BlockId): CrackingBlock {
  const art = h('div', { class: 'crack-art' }, itemIcon(block, 'crack-ico'), markup(CRACK_SVG, 'crack-lines'));
  const el = h('div', { class: 'crack-block', testid: 'crack-block', 'data-block': block, 'aria-label': itemName(block), role: 'img' }, art);
  return {
    el,
    async play(host) {
      for (const stage of [1, 2, 3]) {
        el.dataset.stage = String(stage);
        ctx.audio.sfx('tap');
        el.classList.remove('crack-hit');
        void el.offsetWidth;
        el.classList.add('crack-hit');
        await sleep(stage === 3 ? 170 : 140);
      }
      el.classList.add('crack-gone');
      ctx.audio.sfx('break');
      const palette = PARTICLE_PALETTES[paletteForBlock(block)];
      void burstFrom(host, art, { count: 22, palette: [...palette, ...PARTICLE_PALETTES.stone], spread: 140 });
      await sleep(180);
    },
  };
}
