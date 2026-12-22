/**
 * The player avatar: a classic boxy humanoid (head 8×8×8, body 8×12×4, arms
 * and legs 4×12×4), nine distinct skins. Each skin changes colours, hair,
 * clothing details and adds hats / backpacks / capes, so a child can tell
 * them apart at a glance.
 */
import type { MathSkinId, SkinId } from '../core/types';
import type { BoxPart, VoxelModel } from './types';
import type { Grid } from './kit';
import { box, pair, type FaceSpec } from './boxes';
import { stampDigit } from './blocks';

type Painter = (g: Grid, r: () => number) => void;

interface SkinDef {
  skin: string;
  skinDark: string;
  hair: string | null;      // null = no visible hair (hat / helmet covers it)
  eye: string;
  shirt: string;
  shirtDark: string;
  shirtLight: string;
  pants: string;
  pantsDark: string;
  shoes: string;
  sleeve: number;           // rows of sleeve on the arm (12 = full, 5 = short)
  /** Extra painters on the torso front and the head front (after the defaults). */
  chest?: Painter;
  back?: Painter;
  face?: Painter;
  /** Hair on the head: cover rows 0-1 fully and a fringe row 2. */
  hairStyle?: 'short' | 'long' | 'spiky';
  extras?: (def: SkinDef) => BoxPart[];
}

function pal(d: SkinDef): Record<string, string> {
  return {
    s: d.skin, t: d.skinDark, h: d.hair ?? d.skin, e: d.eye, w: '#ffffff', m: '#9a4a3a',
    a: d.shirt, b: d.shirtDark, c: d.shirtLight, p: d.pants, q: d.pantsDark, o: d.shoes, k: '#23232d',
    r: '#d9453b', y: '#ffd23f', g: '#f2c94c', u: '#3f6fb5', x: '#ff9a8a',
  };
}

function head(d: SkinDef): BoxPart {
  const spec: FaceSpec = {
    pal: pal(d), base: 's', seed: 301,
    front: (g, r) => {
      if (d.hair) {
        g.rect(0, 0, 8, 2, 'h');
        if (d.hairStyle === 'long') g.rect(0, 2, 1, 6, 'h').rect(7, 2, 1, 6, 'h').rect(0, 2, 3, 1, 'h').rect(5, 2, 3, 1, 'h');
        else if (d.hairStyle === 'spiky') g.rect(0, 2, 2, 1, 'h').rect(6, 2, 2, 1, 'h');
        else g.rect(0, 2, 2, 1, 'h').rect(6, 2, 2, 1, 'h').px(4, 2, 'h');
      }
      // eyes
      g.rect(1, 4, 2, 1, 'w').rect(5, 4, 2, 1, 'w');
      g.px(2, 4, 'e').px(5, 4, 'e');
      g.px(2, 3, 't').px(5, 3, 't').px(1, 3, 't').px(6, 3, 't');
      // nose, cheeks, smile
      g.px(3, 5, 't').px(4, 5, 't');
      g.px(1, 5, 'x').px(6, 5, 'x');
      g.rect(2, 6, 4, 1, 'm').px(2, 5, 'm').px(5, 5, 'm');
      g.rect(3, 7, 2, 1, 't');
      void r;
      d.face?.(g, r);
    },
    back: (g) => {
      if (d.hair) g.rect(0, 0, 8, 6, 'h').rect(0, 6, 8, 1, 'h');
    },
    top: (g) => {
      if (d.hair) g.rect(0, 0, 8, 8, 'h');
    },
    side: (g) => {
      if (d.hair) {
        g.rect(0, 0, 8, 3, 'h');
        if (d.hairStyle === 'long') g.rect(2, 3, 6, 5, 'h');
      }
      g.px(3, 4, 't').px(3, 5, 't');
    },
  };
  return box('head', [8, 8, 8], [0, 28, 0], spec);
}

function torso(d: SkinDef): BoxPart {
  return box('body', [8, 12, 4], [0, 18, 0], {
    pal: pal(d), base: 'a', seed: 302,
    front: (g, r) => {
      g.rect(0, 11, 8, 1, 'b');
      d.chest?.(g, r);
    },
    back: (g, r) => {
      g.rect(0, 11, 8, 1, 'b');
      d.back?.(g, r);
    },
    side: (g) => g.rect(0, 11, 4, 1, 'b'),
    top: (g) => g.rect(0, 0, 8, 4, 'c'),
  });
}

function arms(d: SkinDef): BoxPart[] {
  const sleeveRows = d.sleeve;
  const painter: Painter = (g) => {
    if (sleeveRows < 12) g.rect(0, sleeveRows, 4, 12 - sleeveRows, 's').rect(0, sleeveRows, 4, 1, 't');
    g.rect(0, 0, 4, 1, 'c');
    if (sleeveRows >= 12) g.rect(0, 10, 4, 2, 'q');
  };
  return pair('arm', [4, 12, 4], [6, 18, 0], { pal: pal(d), base: 'a', seed: 303, front: painter, back: painter, side: painter }, -28);
}

function legs(d: SkinDef): BoxPart[] {
  const painter: Painter = (g) => {
    g.rect(0, 10, 4, 2, 'o');
    g.rect(0, 9, 4, 1, 'q');
  };
  return pair('leg', [4, 12, 4], [2, 6, 0], { pal: pal(d), base: 'p', seed: 304, front: painter, back: painter, side: painter }, 28);
}

function build(d: SkinDef): VoxelModel {
  return {
    parts: [...legs(d), torso(d), ...arms(d), head(d), ...(d.extras ? d.extras(d) : [])],
  };
}

// ───────────── helper extras ─────────────

function solid(name: string, size: [number, number, number], pos: [number, number, number], c: string, extraPal: Record<string, string>, front?: Painter, side?: Painter, top?: Painter): BoxPart {
  return box(name, size, pos, { pal: { z: c, ...extraPal }, base: 'z', seed: 310 + Math.round(pos[1]), front, back: front, side, top });
}

const WORD_SKINS: Record<Exclude<SkinId, MathSkinId>, SkinDef> = {
  classic: {
    skin: '#d9a67a', skinDark: '#b88658', hair: '#3a2a22', eye: '#3a5a2a',
    shirt: '#f2b632', shirtDark: '#d0951c', shirtLight: '#ffd35e', pants: '#2f6f7a', pantsDark: '#245a63', shoes: '#4a3622',
    sleeve: 4,
    chest: (g) => g.rect(3, 0, 2, 1, 's').rect(2, 0, 1, 1, 't').rect(5, 0, 1, 1, 't'),
  },
  explorer: {
    skin: '#f2c9a0', skinDark: '#d1a67e', hair: '#c47a2c', eye: '#3a5a2a',
    shirt: '#c9a96a', shirtDark: '#a8884a', shirtLight: '#ddc487', pants: '#8a6a3a', pantsDark: '#6e522a', shoes: '#4a3622',
    sleeve: 12,
    chest: (g) => {
      g.rect(1, 3, 2, 2, 'b').rect(5, 3, 2, 2, 'b').rect(1, 3, 2, 1, 'c').rect(5, 3, 2, 1, 'c');
      g.rect(0, 0, 1, 11, 'q').rect(7, 0, 1, 11, 'q').rect(0, 7, 8, 1, 'q');
    },
    extras: () => [
      box('hat-brim', [12, 1, 12], [0, 32.5, 0], { pal: { a: '#c9a96a', b: '#a8884a' }, base: 'a', seed: 321 }),
      box('hat', [9, 4, 9], [0, 35, 0], {
        pal: { a: '#c9a96a', b: '#a8884a', k: '#5a3b22' }, base: 'a', seed: 322,
        front: (g) => g.rect(0, 3, 9, 1, 'k'), side: (g) => g.rect(0, 3, 9, 1, 'k'), back: (g) => g.rect(0, 3, 9, 1, 'k'),
      }),
      solid('pack', [7, 9, 3], [0, 19.5, -3.5], '#8a5a30', { b: '#6e4624', c: '#a8743f' }, (g) => g.rect(0, 0, 7, 2, 'c').rect(2, 4, 3, 2, 'b')),
    ],
  },
  knight: {
    skin: '#e8b890', skinDark: '#c99770', hair: null, eye: '#2a4a8a',
    shirt: '#b8bcc8', shirtDark: '#8e92a0', shirtLight: '#dfe2ea', pants: '#8a8e9a', pantsDark: '#6a6e7a', shoes: '#4a4a55',
    sleeve: 12,
    chest: (g) => {
      g.rect(3, 2, 2, 5, 'r').rect(2, 3, 4, 2, 'r');
      g.rect(0, 0, 8, 1, 'c').rect(0, 8, 8, 1, 'b');
    },
    extras: () => [
      box('helm', [9.4, 6, 9.4], [0, 29.6, 0], {
        pal: { a: '#b8bcc8', b: '#8e92a0', c: '#dfe2ea', k: '#23232d', r: '#d9453b' }, base: 'abc', weights: [4, 3, 1], seed: 331,
        front: (g) => {
          g.rect(0, 0, 9, 1, 'c').rect(0, 5, 9, 1, 'b');
          g.rect(1, 2, 7, 2, 'k').rect(4, 0, 1, 6, 'b');
        },
        top: (g) => g.rect(4, 0, 1, 9, 'r'),
      }),
      box('plume', [2, 5, 8], [0, 35.5, 0], { pal: { r: '#d9453b', s: '#a82f28' }, base: 'rrs', weights: [3, 3, 1], seed: 332 }),
    ],
  },
  'desert-runner': {
    skin: '#b97a4a', skinDark: '#96603a', hair: null, eye: '#2b2433',
    shirt: '#f0e6c8', shirtDark: '#d6c9a4', shirtLight: '#fbf5e2', pants: '#d8c08a', pantsDark: '#b49e6a', shoes: '#7a4a2a',
    sleeve: 12,
    chest: (g) => g.rect(0, 7, 8, 2, 'r').rect(3, 7, 2, 2, 'g'),
    extras: () => [
      box('wrap', [9, 4.4, 9], [0, 30, 0], {
        pal: { a: '#f4efe0', b: '#d9d0b8', r: '#c8412f', g: '#f2c94c' }, base: 'aab', weights: [5, 3, 1], seed: 341,
        front: (g) => g.rect(0, 3, 9, 1, 'r'), side: (g) => g.rect(0, 3, 9, 1, 'r'), back: (g) => g.rect(0, 3, 9, 1, 'r'),
      }),
      box('wrap-tail', [4, 8, 2], [0, 26, -4.8], { pal: { a: '#f4efe0', b: '#d9d0b8' }, base: 'ab', seed: 342 }, 8),
      box('goggles', [8.4, 2, 1], [0, 32.2, 4.4], {
        pal: { g: '#f2c94c', u: '#3f6fb5', k: '#2b2b35' }, base: 'k', seed: 343,
        front: (g) => g.rect(1, 0, 2, 2, 'u').rect(5, 0, 2, 2, 'u').rect(0, 0, 8, 1, 'g'),
      }),
    ],
  },
  'mountain-climber': {
    skin: '#f0c4a0', skinDark: '#cfa17c', hair: '#8a5a30', eye: '#2a4a8a',
    shirt: '#e8742e', shirtDark: '#c25a1c', shirtLight: '#f59a5a', pants: '#3a4a6a', pantsDark: '#2c3a54', shoes: '#5a3a22',
    sleeve: 12,
    chest: (g) => {
      g.rect(0, 0, 8, 2, 'r').rect(3, 2, 2, 9, 'c').rect(3, 3, 2, 1, 'b').rect(3, 6, 2, 1, 'b');
    },
    extras: () => [
      box('beanie', [9, 3.4, 9], [0, 30.7, 0], {
        pal: { u: '#3a6fd0', v: '#2c56a8', w: '#ffffff' }, base: 'uuv', weights: [4, 3, 1], seed: 351,
        front: (g) => g.rect(0, 2, 9, 1, 'w'), side: (g) => g.rect(0, 2, 9, 1, 'w'), back: (g) => g.rect(0, 2, 9, 1, 'w'),
      }),
      box('pom', [3, 3, 3], [0, 33.5, 0], { pal: { w: '#ffffff', d: '#dce6f0' }, base: 'wwd', weights: [4, 3, 1], seed: 352 }),
      box('scarf', [9, 2, 5], [0, 24.5, 0], { pal: { r: '#d9453b', s: '#b0372a' }, base: 'rrs', weights: [4, 3, 1], seed: 353 }),
    ],
  },
  miner: {
    skin: '#8a5a3a', skinDark: '#6c4228', hair: null, eye: '#2b2433',
    shirt: '#6a7a8a', shirtDark: '#54626f', shirtLight: '#8696a6', pants: '#3f4f6a', pantsDark: '#2f3c52', shoes: '#4a3622',
    sleeve: 5,
    chest: (g) => {
      g.rect(1, 0, 1, 12, 'q').rect(6, 0, 1, 12, 'q').rect(1, 6, 6, 4, 'q').rect(2, 7, 4, 2, 'p');
      g.px(1, 5, 'g').px(6, 5, 'g');
    },
    face: (g) => g.px(6, 6, 'q').px(1, 5, 'q'),
    extras: () => [
      box('helmet', [9, 3.4, 9], [0, 30.7, 0], {
        pal: { y: '#f2c230', z: '#d9a21e', l: '#fff3b0', k: '#23232d' }, base: 'yyz', weights: [4, 3, 1], seed: 361,
        side: (g) => g.rect(0, 2, 9, 1, 'z'), back: (g) => g.rect(0, 2, 9, 1, 'z'),
        front: (g) => g.rect(0, 2, 9, 1, 'z').rect(3, 0, 3, 3, 'k').rect(4, 1, 1, 1, 'l'),
      }),
      box('lamp', [3, 2, 1.4], [0, 31, 5.1], { pal: { l: '#fff3b0', k: '#23232d' }, base: 'l', seed: 362 }),
      box('helmet-top', [3, 1, 6], [0, 32.9, 0], { pal: { z: '#d9a21e' }, base: 'z', seed: 363 }),
    ],
  },
  'fire-hero': {
    skin: '#e8b890', skinDark: '#c99770', hair: '#ff9d1c', eye: '#8a2a1a',
    shirt: '#d9453b', shirtDark: '#b0332c', shirtLight: '#ee6a58', pants: '#8a2a2a', pantsDark: '#6a1f1f', shoes: '#2b2b35',
    sleeve: 12,
    hairStyle: 'spiky',
    chest: (g) => {
      // flame emblem
      g.rect(3, 2, 2, 7, 'y').rect(2, 4, 4, 3, 'y').rect(3, 1, 1, 1, 'y').rect(3, 4, 2, 2, 'g');
    },
    extras: () => [
      box('flame-1', [2, 3, 2], [-2.5, 33.5, 0], { pal: { o: '#ff9d1c', y: '#ffd23f' }, base: 'o', seed: 371, top: (g) => g.rect(0, 0, 2, 2, 'y') }),
      box('flame-2', [2, 4, 2], [0, 34, 0], { pal: { o: '#ff9d1c', y: '#ffd23f' }, base: 'y', seed: 372 }),
      box('flame-3', [2, 3, 2], [2.5, 33.5, 0], { pal: { o: '#ff9d1c', y: '#ffd23f' }, base: 'o', seed: 373, top: (g) => g.rect(0, 0, 2, 2, 'y') }),
      box('cape', [8, 11, 1], [0, 18.5, -2.8], { pal: { o: '#ff7a1c', y: '#ffb347' }, base: 'oy', weights: [3, 1], seed: 374 }, 6),
    ],
  },
  ninja: {
    skin: '#e8b890', skinDark: '#c99770', hair: '#23232d', eye: '#23232d',
    shirt: '#2b2b35', shirtDark: '#1c1c24', shirtLight: '#3c3c48', pants: '#2b2b35', pantsDark: '#1c1c24', shoes: '#1c1c24',
    sleeve: 12,
    chest: (g) => g.rect(0, 6, 8, 2, 'r').rect(3, 6, 2, 2, 'g'),
    face: (g) => {
      // mask: only a strip around the eyes stays skin
      g.rect(0, 2, 8, 1, 'h').rect(0, 5, 8, 3, 'h');
      g.rect(1, 3, 6, 2, 's');
      g.rect(1, 4, 2, 1, 'w').rect(5, 4, 2, 1, 'w').px(2, 4, 'e').px(5, 4, 'e');
      g.rect(2, 3, 1, 1, 'h').rect(5, 3, 1, 1, 'h');
      g.rect(2, 6, 4, 1, 'k');
    },
    extras: () => [
      box('band', [8.6, 2, 8.6], [0, 30.6, 0], { pal: { r: '#d9453b', s: '#b0372a', g: '#f2c94c' }, base: 'rrs', weights: [4, 3, 1], seed: 381, front: (g) => g.rect(3, 0, 2, 2, 'g') }),
      box('band-tail-1', [2, 2, 5], [-1.5, 30.6, -6.5], { pal: { r: '#d9453b' }, base: 'r', seed: 382 }, 10),
      box('band-tail-2', [2, 2, 4], [1.5, 28.8, -6], { pal: { r: '#b0372a' }, base: 'r', seed: 383 }, -10),
    ],
  },
  astronaut: {
    skin: '#e8b890', skinDark: '#c99770', hair: null, eye: '#2a2a3a',
    shirt: '#f4f4f8', shirtDark: '#cfd2dc', shirtLight: '#ffffff', pants: '#f4f4f8', pantsDark: '#cfd2dc', shoes: '#8a8e9a',
    sleeve: 12,
    chest: (g) => {
      g.rect(1, 2, 6, 4, 'b').rect(2, 3, 1, 1, 'r').rect(4, 3, 1, 1, 'y').rect(2, 4, 4, 1, 'u').rect(6, 3, 1, 1, 'e');
      g.rect(3, 8, 2, 1, 'u');
    },
    extras: () => [
      box('helmet', [10.4, 10.4, 10.4], [0, 28, 0], {
        pal: { a: '#f4f4f8', b: '#cfd2dc', g: '#e8b83a', d: '#b8861f', k: '#7a5614', l: '#fff3c0' }, base: 'aab', weights: [5, 3, 1], seed: 391,
        front: (g) => {
          g.rect(1, 2, 8, 6, 'b').rect(2, 2, 6, 6, 'g').rect(1, 3, 1, 4, 'g').rect(8, 3, 1, 4, 'g').rect(2, 8, 6, 1, 'g');
          // glassy highlights and a faint smiling face inside the visor
          g.rect(2, 2, 2, 1, 'l').px(2, 3, 'l');
          g.rect(3, 5, 1, 1, 'k').rect(6, 5, 1, 1, 'k').rect(4, 7, 2, 1, 'd').px(3, 6, 'd').px(6, 6, 'd');
        },
        side: (g) => g.rect(2, 3, 6, 4, 'b'),
      }),
      box('pack', [7, 10, 4], [0, 19.5, -4], { pal: { b: '#cfd2dc', g: '#8a8e9a', r: '#d9453b' }, base: 'b', seed: 392, back: (g) => g.rect(1, 2, 2, 5, 'g').rect(4, 2, 2, 5, 'g').rect(1, 8, 5, 1, 'r') }),
    ],
  },
};

// ───────────── math island skins ─────────────
//
// One per math biome, so the reward for each boss looks like the place it came from:
// digit-miner (quarry), canyon-ranger (canyon), rail-rider (valley), tower-builder (towers),
// well-keeper (wells).

const MATH_SKIN_DEFS: Record<MathSkinId, SkinDef> = {
  'digit-miner': {
    skin: '#d9a67a', skinDark: '#b88658', hair: '#3a2a22', eye: '#3a5a2a',
    shirt: '#c9b58a', shirtDark: '#a8946a', shirtLight: '#ddcba4', pants: '#7a5a3a', pantsDark: '#5e4429', shoes: '#4a3622',
    sleeve: 5,
    chest: (g) => {
      // a numeral carved into the tunic, like a number stone
      stampDigit(g, 1, 1, 4, 2, 'q', 'c');
      g.rect(0, 9, 8, 1, 'b');
    },
    extras: () => [
      box('band', [9, 2.5, 9], [0, 30.8, 0], {
        pal: { t: '#c8643a', u: '#a54f2c', y: '#ffd23f' }, base: 'ttu', weights: [4, 3, 1], seed: 501,
        front: (g) => g.rect(3, 0, 3, 2, 'y'),
      }),
      box('digit-hat', [5, 5, 5], [0, 34.7, 0], {
        pal: { a: '#cdb890', b: '#c0aa80', c: '#dcc9a2', d: '#9c8660', e: '#5b4631', l: '#ead9b4' }, base: 'aabc', weights: [5, 4, 2, 1], seed: 502,
        front: (g) => stampDigit(g, 1, 0, 3, 1, 'e', 'l'),
        side: (g) => g.rect(0, 4, 5, 1, 'd'),
      }),
    ],
  },
  'canyon-ranger': {
    skin: '#e8b890', skinDark: '#c99770', hair: '#5a3a22', eye: '#3a5a2a',
    shirt: '#b5482c', shirtDark: '#933a22', shirtLight: '#cf6a46', pants: '#8a5a3a', pantsDark: '#6e4529', shoes: '#4a3622',
    sleeve: 12,
    chest: (g) => {
      // ochre braces and a rope loop on the belt
      g.rect(2, 0, 1, 11, 'y').rect(5, 0, 1, 11, 'y').rect(0, 8, 8, 1, 'q').px(3, 9, 'g').px(4, 9, 'g');
    },
    extras: () => [
      box('ranger-brim', [13, 1, 13], [0, 32.5, 0], { pal: { o: '#d79a3c', O: '#b97d28' }, base: 'oooO', weights: [4, 3, 2, 1], seed: 511 }),
      box('ranger-crown', [9, 3.5, 9], [0, 34.7, 0], {
        pal: { o: '#d79a3c', O: '#b97d28', r: '#b5482c' }, base: 'ooO', weights: [4, 3, 1], seed: 512,
        front: (g) => g.rect(0, 2, 9, 1, 'r'), side: (g) => g.rect(0, 2, 9, 1, 'r'), back: (g) => g.rect(0, 2, 9, 1, 'r'),
      }),
      box('bandana', [9, 2, 5], [0, 25, 0], { pal: { c: '#ebd3a0', d: '#d79a3c' }, base: 'ccd', weights: [4, 3, 1], seed: 513, front: (g) => g.px(4, 1, 'd') }),
    ],
  },
  'rail-rider': {
    skin: '#d9a67a', skinDark: '#b88658', hair: '#2a2420', eye: '#3a5a2a',
    shirt: '#3f6fb5', shirtDark: '#2f5594', shirtLight: '#5287cc', pants: '#2f3a5a', pantsDark: '#232c46', shoes: '#2b2b35',
    sleeve: 12,
    chest: (g) => {
      // pinstripes and a gold pocket watch
      for (const x of [1, 3, 5, 7]) g.rect(x, 0, 1, 11, 'c');
      g.rect(5, 5, 2, 2, 'g').px(5, 5, 'y');
    },
    extras: () => [
      box('cap', [9, 3, 9], [0, 33, 0], {
        pal: { n: '#2a3a6a', m: '#1f2c52', g: '#f2c94c' }, base: 'nnm', weights: [4, 3, 1], seed: 521,
        front: (g) => g.rect(3, 1, 3, 1, 'g'), side: (g) => g.rect(0, 2, 9, 1, 'm'),
      }),
      box('cap-brim', [9, 1, 3.5], [0, 31.7, 5.9], { pal: { m: '#1f2c52' }, base: 'm', seed: 522 }),
      box('lamp', [3, 2, 1.6], [0, 33.3, 4.9], { pal: { l: '#fff3b0', y: '#ffd23f' }, base: 'ly', weights: [2, 1], seed: 523 }),
    ],
  },
  'tower-builder': {
    skin: '#f2c9a0', skinDark: '#d1a67e', hair: null, eye: '#3a5a2a',
    shirt: '#f08a24', shirtDark: '#c9701a', shirtLight: '#ffa84a', pants: '#4a5568', pantsDark: '#38414f', shoes: '#4a3622',
    sleeve: 12,
    chest: (g) => {
      // hi-vis vest: reflective stripes and a centre zip
      g.rect(0, 3, 8, 1, 'y').rect(0, 6, 8, 1, 'y').rect(3, 0, 2, 11, 'b');
    },
    extras: () => [
      box('hardhat', [9, 4, 9], [0, 34, 0], {
        pal: { h: '#f4f4f0', i: '#f2c94c', d: '#cfd2dc' }, base: 'hhd', weights: [5, 3, 1], seed: 531,
        front: (g) => g.rect(3, 0, 3, 4, 'i'), top: (g) => g.rect(3, 0, 3, 9, 'i'),
      }),
      box('hardhat-brim', [9, 1, 3], [0, 32.4, 5.7], { pal: { h: '#e9e9e4' }, base: 'h', seed: 532 }),
      box('bricks', [7, 8, 4], [0, 19, -4], {
        pal: { r: '#b4513c', s: '#a14532', j: '#d6c9b2' }, base: 'r', seed: 533,
        back: (g) => g.rect(0, 2, 7, 1, 'j').rect(0, 5, 7, 1, 'j').rect(3, 0, 1, 2, 'j').rect(1, 3, 1, 2, 'j').rect(5, 3, 1, 2, 'j').rect(3, 6, 1, 2, 'j'),
      }),
    ],
  },
  'well-keeper': {
    skin: '#e8b890', skinDark: '#c99770', hair: '#6a4a2a', eye: '#3a5a2a',
    shirt: '#2f9e9b', shirtDark: '#238481', shirtLight: '#58c4c0', pants: '#245a63', pantsDark: '#1b464d', shoes: '#4a3622',
    sleeve: 12,
    hairStyle: 'long',
    chest: (g) => {
      // a drop of water on the tunic
      g.rect(3, 2, 2, 1, 'u').rect(2, 4, 4, 3, 'u').rect(3, 3, 2, 1, 'u').rect(3, 7, 2, 1, 'u').px(3, 5, 'w');
      g.rect(0, 9, 8, 1, 'b');
    },
    extras: () => [
      box('straw-brim', [13, 1, 13], [0, 32.5, 0], { pal: { e: '#e8d28f', f: '#cdb56f' }, base: 'eeef', weights: [4, 3, 2, 1], seed: 541 }),
      box('straw-crown', [8, 3, 8], [0, 34.5, 0], {
        pal: { e: '#e8d28f', f: '#cdb56f', t: '#2f9e9b' }, base: 'eef', weights: [4, 3, 1], seed: 542,
        front: (g) => g.rect(0, 2, 8, 1, 't'), side: (g) => g.rect(0, 2, 8, 1, 't'), back: (g) => g.rect(0, 2, 8, 1, 't'),
      }),
      box('bucket', [6, 6, 4], [0, 17.5, -4], {
        pal: { w: '#b98349', d: '#8a5c30', i: '#8e8898', u: '#3d9be9', o: '#6cbcf5' }, base: 'wwd', weights: [4, 3, 1], seed: 543,
        back: (g) => g.rect(0, 1, 6, 1, 'i').rect(0, 4, 6, 1, 'i'), top: (g) => g.rect(0, 0, 6, 4, 'u').rect(1, 1, 2, 1, 'o'),
      }),
    ],
  },
};

const SKINS: Record<SkinId, SkinDef> = { ...WORD_SKINS, ...MATH_SKIN_DEFS };

const cache = new Map<SkinId, VoxelModel>();

export function avatarModel(skin: SkinId): VoxelModel {
  let m = cache.get(skin);
  if (!m) {
    m = build(SKINS[skin] ?? SKINS.classic);
    cache.set(skin, m);
  }
  return m;
}

export const SKIN_IDS = Object.keys(SKINS) as SkinId[];
