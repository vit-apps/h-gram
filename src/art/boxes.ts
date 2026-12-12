/**
 * Helpers for building box-model parts (mobs, bosses, villager, avatar).
 *
 * Conventions (document for the world view):
 *  - y is up, the model origin is the centre of the feet, 1 unit = 1 texture pixel.
 *  - The model faces +Z: `faces.front` is the +Z face, `faces.back` the −Z face.
 *  - `front`/`back` patterns are size[0] × size[1]; `top` is size[0] × size[2];
 *    `all` is the side face (size[2] × size[1]) and is stretched
 *    (nearest-neighbour) onto the left, right and bottom faces.
 */
import type { BoxPart, Pattern } from './types';
import { Grid, paint, pick, rng } from './kit';

type Pal = Record<string, string>;
type Painter = (g: Grid, r: () => number) => void;

export interface FaceSpec {
  pal: Pal;
  /** Base noise chars for every face. A single char gives a flat colour. */
  base: string;
  weights?: number[];
  seed?: number;
  front?: Painter;
  back?: Painter;
  top?: Painter;
  side?: Painter;
  /** Different base noise just for the top face. */
  topBase?: string;
}

function face(w: number, h: number, spec: FaceSpec, base: string, extra: Painter | undefined, seedOff: number): Pattern {
  const r = rng((spec.seed ?? 1) * 131 + seedOff);
  return paint(w, h, spec.pal, (g) => {
    if (base.length === 1) g.rect(0, 0, w, h, base);
    else g.noise(r, base, spec.weights);
    extra?.(g, r);
  });
}

/** Build a part. `pos` is the box centre. */
export function box(name: string, size: [number, number, number], pos: [number, number, number], spec: FaceSpec, swing?: number): BoxPart {
  // face patterns are whole pixels even when a part is slightly oversized (e.g. 9.4)
  const [w, h, d] = size.map((v) => Math.max(1, Math.round(v))) as [number, number, number];
  const faces: BoxPart['faces'] = {
    all: face(d, h, spec, spec.base, spec.side, 1),
    front: face(w, h, spec, spec.base, spec.front, 2),
    back: face(w, h, spec, spec.base, spec.back, 3),
    top: face(w, d, spec, spec.topBase ?? spec.base, spec.top, 4),
  };
  const part: BoxPart = { name, size, pos, faces };
  if (swing !== undefined) part.swing = swing;
  return part;
}

/** Mirror helper: same spec on both sides of the x axis. */
export function pair(name: string, size: [number, number, number], pos: [number, number, number], spec: FaceSpec, swing?: number): BoxPart[] {
  const [x, y, z] = pos;
  const a = box(`${name}-l`, size, [x, y, z], spec, swing);
  const b = box(`${name}-r`, size, [-x, y, z], spec, swing === undefined ? undefined : -swing);
  return [a, b];
}

/** A little oval eye: dark block with a white glint. */
export function eye(g: Grid, x: number, y: number, w: number, h: number, dark: string, glint: string): void {
  g.rect(x, y, w, h, dark);
  g.px(x, y, glint);
}

export { pick };
