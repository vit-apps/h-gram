import type { BlockId } from '../core/types';
import { ART } from '../art/index';
import { rasterToSvg, stretchPattern } from '../art/kit';
import { stoneButtonBg } from '../art/ui';

let installed = false;

/** Publish the generated stone texture as a CSS variable (once). */
export function ensureTheme(): void {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  try {
    document.documentElement.style.setProperty('--stone-tex', stoneButtonBg());
  } catch (e) {
    console.error(e);
  }
}

/** CSS `url(...)` of one face of a block as a seamless 16×16 tile (use with `image-rendering: pixelated`). */
export function blockTileUrl(block: BlockId, face: 'top' | 'side' = 'top'): string {
  const svg = rasterToSvg(stretchPattern(ART.blocks[block][face], 16, 16));
  const enc = encodeURIComponent(svg).replace(/['()]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `url('data:image/svg+xml;charset=utf-8,${enc}')`;
}
