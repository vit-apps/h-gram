/**
 * The six biome bosses: big, impressive and friendly. Big round eyes, warm
 * colours, gentle smiles; nothing scary for a seven-year-old.
 */
import type { BossKind } from '../app/contracts';
import { stampDigit } from './blocks';
import type { BoxPart, VoxelModel } from './types';
import { box, pair } from './boxes';

// ───────────── sand-worm (desert) ─────────────
const SW = { a: '#e3b765', b: '#d09f4f', c: '#f0ca80', d: '#a8782f', k: '#2b2433', e: '#ffffff', p: '#ff9a8a', m: '#c0544a', n: '#7a2e2a', f: '#f7e0a8' };

function wormSegment(i: number, w: number, y: number, z: number): BoxPart {
  return box(`segment-${i}`, [w, 8, w], [0, y, z], {
    pal: SW, base: 'aabc', weights: [5, 3, 2, 1], seed: 200 + i,
    front: (g) => {
      g.rect(0, 0, w, 1, 'd').rect(0, 7, w, 1, 'd');
      g.rect(2, 3, w - 4, 2, 'f');
    },
    side: (g) => g.rect(0, 0, w, 1, 'd').rect(0, 7, w, 1, 'd'),
    back: (g) => g.rect(0, 0, w, 1, 'd').rect(0, 7, w, 1, 'd'),
  });
}

const sandWorm: VoxelModel = {
  parts: [
    box('mound', [26, 3, 26], [0, 1.5, 0], { pal: SW, base: 'abcc', weights: [3, 3, 3, 2], seed: 210 }),
    wormSegment(1, 18, 7, 0),
    wormSegment(2, 17, 15, 1),
    wormSegment(3, 16, 23, 2.5),
    wormSegment(4, 15, 31, 4),
    box('head', [18, 14, 17], [0, 42, 5.5], {
      pal: SW, base: 'aabc', weights: [5, 3, 2, 1], seed: 215,
      front: (g) => {
        // huge friendly eyes
        g.rect(2, 3, 5, 5, 'e').rect(11, 3, 5, 5, 'e');
        g.rect(4, 4, 3, 4, 'k').rect(11, 4, 3, 4, 'k');
        g.px(4, 4, 'e').px(11, 4, 'e');
        g.rect(1, 2, 6, 1, 'd').rect(11, 2, 6, 1, 'd');
        // rosy cheeks and a wide soft smile
        g.rect(0, 9, 2, 2, 'p').rect(16, 9, 2, 2, 'p');
        g.rect(5, 10, 8, 2, 'n').rect(6, 12, 6, 1, 'm').px(4, 9, 'n').px(13, 9, 'n');
        g.rect(6, 10, 2, 1, 'e').rect(10, 10, 2, 1, 'e');
      },
      top: (g) => g.rect(6, 3, 6, 10, 'c'),
      back: (g) => g.rect(0, 0, 18, 1, 'd'),
    }),
    ...pair('frill', [3, 11, 9], [10.5, 43, 3], { pal: SW, base: 'cfa', weights: [4, 2, 3], seed: 216, side: (g) => g.rect(0, 0, 9, 1, 'd') }, 8),
    box('nubbin', [4, 3, 4], [0, 50.5, 3], { pal: SW, base: 'c', seed: 217 }),
  ],
};

// ───────────── treant (forest) ─────────────
const TR = {
  a: '#8a5d3a', b: '#7a5030', c: '#a47448', d: '#5e4023', g: '#4e9a35', h: '#3f8a2d', i: '#62b043', j: '#74c455',
  y: '#ffd23f', k: '#2b2433', e: '#ffffff', m: '#6bb04a', r: '#d9453b', s: '#b0372a', p: '#ff9a8a', n: '#3a2a1a',
};

const treant: VoxelModel = {
  parts: [
    ...pair('root', [7, 6, 8], [5.5, 3, 0], { pal: TR, base: 'abd', weights: [4, 3, 2], seed: 220 }, 12),
    box('trunk', [18, 20, 13], [0, 16, 0], {
      pal: TR, base: 'abcd', weights: [4, 4, 3, 1], seed: 221,
      front: (g) => {
        for (const x of [0, 5, 12, 17]) g.rect(x, 0, 1, 20, 'd');
        // big warm eyes under heavy brows
        g.rect(3, 4, 4, 2, 'd').rect(11, 4, 4, 2, 'd');
        g.rect(3, 6, 4, 4, 'e').rect(11, 6, 4, 4, 'e');
        g.rect(4, 7, 3, 3, 'y').rect(11, 7, 3, 3, 'y');
        g.rect(5, 8, 2, 2, 'k').rect(11, 8, 2, 2, 'k');
        g.px(4, 7, 'e').px(11, 7, 'e');
        g.rect(8, 9, 2, 3, 'c');
        g.rect(1, 11, 3, 2, 'p').rect(14, 11, 3, 2, 'p');
        // gentle smile
        g.rect(6, 14, 6, 1, 'n').px(5, 13, 'n').px(12, 13, 'n');
        // mossy beard
        g.rect(4, 16, 10, 4, 'm').rect(5, 19, 2, 1, 'g').rect(11, 19, 2, 1, 'g').rect(7, 17, 4, 2, 'i');
      },
      back: (g) => {
        for (const x of [2, 7, 12]) g.rect(x, 0, 1, 20, 'd');
      },
      side: (g) => {
        for (const x of [2, 6, 10]) g.rect(x, 0, 1, 20, 'd');
      },
    }),
    // branch arms with leafy hands
    ...pair('arm', [5, 15, 5], [12, 19, 0], { pal: TR, base: 'abc', weights: [4, 3, 2], seed: 222, front: (g) => g.rect(0, 0, 5, 1, 'd') }, -18),
    ...pair('hand', [8, 7, 8], [12.5, 29, 0], { pal: TR, base: 'ghij', weights: [4, 3, 3, 2], seed: 223 }),
    // crown of leaves with apples
    box('crown', [24, 9, 22], [0, 30.5, 0], {
      pal: TR, base: 'ghij', weights: [4, 3, 3, 2], seed: 224,
      front: (g) => {
        g.rect(3, 3, 2, 2, 'r').px(3, 3, 'p').rect(17, 5, 2, 2, 'r').px(17, 5, 'p').rect(10, 1, 2, 2, 'r');
        g.rect(0, 8, 24, 1, 'h');
      },
      side: (g) => g.rect(8, 3, 2, 2, 'r').rect(0, 8, 22, 1, 'h'),
    }),
    box('crown-top', [15, 7, 14], [0, 38.5, 0], {
      pal: TR, base: 'ijgh', weights: [3, 3, 3, 2], seed: 225,
      front: (g) => g.rect(11, 2, 2, 2, 'r').px(11, 2, 'p'),
    }),
  ],
};

// ───────────── yeti (mountains) ─────────────
const YT = {
  a: '#f2f6fa', b: '#dce6f0', c: '#ffffff', d: '#b0c4d8', f: '#9ec9e8', g: '#7fb4da', k: '#3a2a22', e: '#ffffff',
  m: '#7a4a5a', r: '#d9453b', s: '#b0372a', i: '#bfe6f5', p: '#ffb0b8', t: '#ffffff', u: '#ffe08a',
};

const yeti: VoxelModel = {
  parts: [
    ...pair('leg', [7, 8, 7], [4.5, 4, 0], { pal: YT, base: 'abd', weights: [4, 3, 1], seed: 230, front: (g) => g.rect(0, 6, 7, 2, 'd') }, 18),
    box('body', [18, 16, 11], [0, 16, 0], {
      pal: YT, base: 'aabc', weights: [5, 3, 2, 2], seed: 231,
      front: (g) => {
        g.rect(4, 4, 10, 11, 'c');
        for (const [x, y] of [[3, 3], [14, 5], [2, 11], [15, 12], [8, 15]] as const) g.px(x, y, 'd');
      },
      back: (g) => g.rect(0, 0, 18, 1, 'b'),
    }),
    // scarf
    box('scarf', [20, 4, 13], [0, 25, 0], {
      pal: YT, base: 'rrs', weights: [4, 3, 1], seed: 232,
      front: (g) => g.rect(0, 1, 20, 1, 's').rect(0, 3, 20, 1, 's'),
      side: (g) => g.rect(0, 1, 13, 1, 's'),
    }),
    box('scarf-tail', [4, 9, 1], [5, 20, 6], { pal: YT, base: 'r', seed: 233, front: (g) => g.rect(0, 2, 4, 1, 'e').rect(0, 6, 4, 1, 'e') }),
    ...pair('arm', [6, 16, 6], [12, 16, 0], { pal: YT, base: 'aabd', weights: [5, 3, 2, 1], seed: 234, front: (g) => g.rect(0, 13, 6, 3, 'f') }, -20),
    box('head', [14, 12, 12], [0, 33, 0], {
      pal: YT, base: 'aabc', weights: [5, 3, 2, 2], seed: 235,
      front: (g) => {
        // blue face patch
        g.rect(2, 2, 10, 9, 'f').rect(3, 1, 8, 1, 'f').rect(3, 11, 8, 1, 'f');
        g.rect(4, 3, 2, 1, 'g').rect(8, 3, 2, 1, 'g');
        // big round brown eyes
        g.rect(3, 4, 3, 3, 'e').rect(8, 4, 3, 3, 'e');
        g.rect(4, 5, 2, 2, 'k').rect(8, 5, 2, 2, 'k');
        g.px(4, 5, 'e').px(8, 5, 'e');
        g.rect(6, 6, 2, 1, 'g');
        g.rect(2, 7, 2, 1, 'p').rect(10, 7, 2, 1, 'p');
        // wide smile with two tiny teeth
        g.rect(4, 8, 6, 1, 'm').px(3, 7, 'm').px(10, 7, 'm').rect(5, 9, 4, 1, 'm');
        g.px(5, 9, 't').px(8, 9, 't');
      },
      top: (g) => g.rect(3, 3, 8, 6, 'c'),
    }),
    ...pair('horn', [3, 5, 3], [4.5, 41.5, 0], { pal: YT, base: 'ii', seed: 236, front: (g) => g.rect(1, 0, 1, 2, 'c') }),
    ...pair('ear', [2, 4, 4], [8, 34, 0], { pal: YT, base: 'bp', weights: [2, 1], seed: 237 }),
  ],
};

// ───────────── stone-giant (caves) ─────────────
const SG = {
  a: '#9a9a96', b: '#8a8a86', c: '#aaaaa5', d: '#6f6f6b', m: '#5e9a46', n: '#4a7e38', y: '#ffcc4d', k: '#2b2b30',
  q: '#6fd3ff', r: '#b8ecff', w: '#ffffff', o: '#d9a441', e: '#ffffff', p: '#ffb0a0',
};

const stoneGiant: VoxelModel = {
  parts: [
    ...pair('leg', [8, 10, 8], [5, 5, 0], { pal: SG, base: 'abcd', weights: [4, 4, 3, 1], seed: 240, front: (g) => g.rect(0, 8, 8, 2, 'd') }, 15),
    box('body', [20, 14, 12], [0, 17, 0], {
      pal: SG, base: 'abcd', weights: [4, 4, 3, 1], seed: 241,
      front: (g) => {
        g.rect(0, 0, 5, 3, 'm').rect(0, 3, 2, 2, 'n').rect(14, 9, 6, 5, 'm').rect(17, 8, 3, 1, 'n');
        // glowing crystal in the chest
        g.rect(8, 4, 4, 6, 'q').rect(9, 3, 2, 1, 'q').rect(9, 10, 2, 1, 'q').rect(9, 5, 1, 3, 'r').px(9, 4, 'w');
        g.rect(7, 5, 1, 4, 'd').rect(12, 5, 1, 4, 'd');
      },
      top: (g) => g.rect(0, 0, 6, 4, 'm'),
    }),
    ...pair('shoulder', [8, 6, 9], [13, 27, 0], { pal: SG, base: 'abcd', weights: [4, 4, 3, 1], seed: 242, top: (g) => g.rect(0, 0, 4, 4, 'm') }),
    ...pair('arm', [6, 19, 7], [13, 15.5, 0], { pal: SG, base: 'abcd', weights: [4, 4, 3, 1], seed: 243, front: (g) => g.rect(0, 15, 6, 4, 'd') }, -15),
    box('head', [12, 10, 10], [0, 31, 0], {
      pal: SG, base: 'abcd', weights: [4, 4, 3, 1], seed: 244,
      front: (g) => {
        g.rect(1, 2, 4, 1, 'd').rect(7, 2, 4, 1, 'd');
        g.rect(1, 3, 4, 3, 'e').rect(7, 3, 4, 3, 'e');
        g.rect(2, 3, 3, 3, 'y').rect(8, 3, 3, 3, 'y');
        g.rect(3, 4, 2, 2, 'k').rect(8, 4, 2, 2, 'k');
        g.px(2, 3, 'e').px(8, 3, 'e');
        g.rect(5, 5, 2, 2, 'b');
        g.rect(2, 7, 1, 1, 'k').rect(9, 7, 1, 1, 'k').rect(3, 8, 6, 1, 'k');
        g.px(1, 6, 'p').px(10, 6, 'p');
      },
      top: (g) => g.rect(0, 0, 5, 4, 'm'),
    }),
    // crystal crown
    box('gem-l', [2, 6, 2], [-3.5, 39, 0], { pal: SG, base: 'q', seed: 245, front: (g) => g.rect(0, 0, 1, 3, 'r') }),
    box('gem-c', [3, 8, 3], [0, 40, 0], { pal: SG, base: 'q', seed: 246, front: (g) => g.rect(0, 0, 1, 4, 'r') }),
    box('gem-r', [2, 5, 2], [3.5, 38.5, 0], { pal: SG, base: 'q', seed: 247, front: (g) => g.rect(0, 0, 1, 2, 'r') }),
  ],
};

// ───────────── cave-dragon (caves, but with a smile) ─────────────
const CD = {
  a: '#7a62c8', b: '#6650b0', c: '#9078e0', d: '#4a3a8a', e: '#f2dca0', f: '#e0c070', g: '#ffffff', k: '#2b2433',
  h: '#f4e6c8', y: '#ffb347', w: '#a898f0', v: '#8472d8', p: '#ff9a8a', m: '#7a3f5a', n: '#4a2a4a',
};

const caveDragon: VoxelModel = {
  parts: [
    ...pair('leg-front', [5, 7, 5], [5.5, 3.5, 7], { pal: CD, base: 'abc', weights: [4, 3, 1], seed: 250, front: (g) => g.rect(0, 5, 5, 2, 'e') }, 20),
    ...pair('leg-back', [5, 7, 5], [5.5, 3.5, -7], { pal: CD, base: 'abc', weights: [4, 3, 1], seed: 251, front: (g) => g.rect(0, 5, 5, 2, 'e') }, -20),
    box('body', [14, 12, 24], [0, 12, 0], {
      pal: CD, base: 'aabc', weights: [5, 3, 2, 1], seed: 252,
      front: (g) => g.rect(3, 2, 8, 9, 'e'),
      top: (g) => {
        for (let z = 2; z < 24; z += 5) g.rect(5, z, 4, 2, 'c');
      },
    }),
    box('belly', [10, 2, 20], [0, 6.2, 0], { pal: CD, base: 'ef', weights: [3, 1], seed: 253 }),
    box('neck', [8, 9, 7], [0, 19, 11], { pal: CD, base: 'aab', weights: [4, 3, 1], seed: 254, front: (g) => g.rect(2, 0, 4, 9, 'e') }),
    box('head', [12, 10, 12], [0, 25, 14], {
      pal: CD, base: 'aabc', weights: [5, 3, 2, 1], seed: 255,
      front: (g) => {
        g.rect(1, 1, 4, 4, 'g').rect(7, 1, 4, 4, 'g');
        g.rect(2, 2, 3, 3, 'k').rect(7, 2, 3, 3, 'k');
        g.px(2, 2, 'g').px(7, 2, 'g');
        g.rect(0, 0, 5, 1, 'd').rect(7, 0, 5, 1, 'd');
        g.rect(5, 5, 2, 1, 'd').px(5, 6, 'n').px(6, 6, 'n');
        g.rect(0, 6, 2, 1, 'p').rect(10, 6, 2, 1, 'p');
        g.rect(3, 8, 6, 1, 'm').px(2, 7, 'm').px(9, 7, 'm');
        g.px(4, 9, 'g').px(7, 9, 'g');
      },
      top: (g) => g.rect(5, 0, 2, 12, 'c'),
    }),
    ...pair('horn', [2, 5, 2], [4, 32.5, 14], { pal: CD, base: 'h', seed: 256 }),
    // wings as broad flat panels with a bright membrane
    ...pair('wing', [1, 14, 18], [8.5, 21, -2], {
      pal: CD, base: 'wv', weights: [3, 1], seed: 257,
      side: (g) => {
        g.rect(0, 0, 18, 1, 'd');
        for (let x = 2; x < 18; x += 5) g.rect(x, 0, 1, 14, 'd');
        g.rect(0, 13, 18, 1, 'd');
      },
    }, 10),
    // tail curling away, flame tip
    box('tail-1', [9, 8, 9], [0, 10, -16.5], { pal: CD, base: 'aab', weights: [4, 3, 1], seed: 258 }),
    box('tail-2', [7, 6, 8], [0, 9, -23], { pal: CD, base: 'aab', weights: [4, 3, 1], seed: 259 }),
    box('tail-3', [5, 5, 7], [0, 8.5, -29], { pal: CD, base: 'aab', weights: [4, 3, 1], seed: 260 }),
    box('tail-tip', [4, 5, 3], [0, 9, -33.5], { pal: CD, base: 'y', seed: 261 }),
    box('spike-1', [2, 3, 2], [0, 18.5, 6], { pal: CD, base: 'y', seed: 262 }),
    box('spike-2', [2, 3, 2], [0, 18.5, 1], { pal: CD, base: 'y', seed: 263 }),
    box('spike-3', [2, 3, 2], [0, 18.5, -4], { pal: CD, base: 'y', seed: 264 }),
    box('spike-4', [2, 3, 2], [0, 15.5, -17], { pal: CD, base: 'y', seed: 265 }),
  ],
};

// ───────────── fire-king (fire) ─────────────
const FK = {
  a: '#ff8a3c', b: '#f07028', c: '#ffb15e', y: '#ffd23f', o: '#ff7a1c', r: '#d9453b', s: '#a8322e',
  p: '#7a2a2a', q: '#5a1f20', g: '#f2c94c', h: '#c99a1a', e: '#ffffff', k: '#2b2433', j: '#3fc46b', m: '#7a2a2a', x: '#ff9a8a',
};

const fireKing: VoxelModel = {
  parts: [
    ...pair('leg', [7, 10, 7], [4.5, 5, 0], { pal: FK, base: 'pq', weights: [3, 1], seed: 270, front: (g) => g.rect(0, 8, 7, 2, 'h') }, 15),
    box('body', [18, 16, 10], [0, 18, 0], {
      pal: FK, base: 'ppq', weights: [4, 3, 1], seed: 271,
      front: (g) => {
        g.rect(0, 12, 18, 2, 'g').rect(7, 11, 4, 4, 'h').rect(8, 12, 2, 2, 'y');
        // a sun-burst on the chest
        g.rect(8, 3, 2, 6, 'y').rect(6, 5, 6, 2, 'y').rect(7, 4, 4, 4, 'o').rect(8, 5, 2, 2, 'y');
        g.rect(0, 0, 3, 16, 'g').rect(15, 0, 3, 16, 'g');
        g.rect(1, 0, 1, 16, 'h').rect(16, 0, 1, 16, 'h');
      },
      back: (g) => g.rect(0, 12, 18, 2, 'g'),
    }),
    // cape
    box('cape', [16, 24, 2], [0, 18, -6], { pal: FK, base: 'rrs', weights: [4, 3, 1], seed: 272, back: (g) => g.rect(0, 22, 16, 2, 'g').rect(0, 0, 16, 2, 'g') }),
    box('mantle', [22, 4, 12], [0, 27, 0], { pal: FK, base: 'cyc', weights: [3, 2, 2], seed: 273, front: (g) => g.rect(0, 3, 22, 1, 'o'), side: (g) => g.rect(0, 3, 12, 1, 'o') }),
    ...pair('arm', [5, 15, 5], [11.5, 18.5, 0], { pal: FK, base: 'p', seed: 274, front: (g) => g.rect(0, 12, 5, 3, 'a'), side: (g) => g.rect(0, 12, 5, 3, 'a') }, -20),
    box('head', [11, 11, 10], [0, 35, 0], {
      pal: FK, base: 'aabc', weights: [5, 3, 2, 1], seed: 275,
      front: (g) => {
        g.rect(1, 2, 3, 1, 'q').rect(7, 2, 3, 1, 'q');
        g.rect(1, 3, 3, 3, 'e').rect(7, 3, 3, 3, 'e');
        g.rect(2, 4, 2, 2, 'k').rect(7, 4, 2, 2, 'k');
        g.px(2, 4, 'e').px(7, 4, 'e');
        g.rect(5, 5, 1, 2, 'b');
        g.rect(0, 6, 2, 1, 'x').rect(9, 6, 2, 1, 'x');
        g.rect(3, 8, 5, 1, 'q').px(2, 7, 'q').px(8, 7, 'q');
      },
    }),
    // flame beard and side flames
    box('beard', [9, 5, 3], [0, 30.5, 5.5], { pal: FK, base: 'yoyc', weights: [3, 3, 2, 1], seed: 276 }),
    ...pair('flame-side', [2, 9, 8], [6.5, 35, 0], { pal: FK, base: 'oyo', weights: [3, 2, 2], seed: 277 }),
    // crown
    box('crown', [13, 3, 12], [0, 41.5, 0], { pal: FK, base: 'gghg', weights: [4, 3, 1, 1], seed: 278, front: (g) => g.rect(5, 0, 3, 2, 'j') }),
    box('point-l', [2, 4, 2], [-5, 45, 0], { pal: FK, base: 'g', seed: 279 }),
    box('point-c', [2, 4, 2], [0, 45, 0], { pal: FK, base: 'g', seed: 280, front: (g) => g.rect(0, 0, 2, 1, 'j') }),
    box('point-r', [2, 4, 2], [5, 45, 0], { pal: FK, base: 'g', seed: 281 }),
    box('flame-top', [5, 5, 5], [0, 49.5, 0], { pal: FK, base: 'yoy', weights: [3, 2, 2], seed: 282 }),
  ],
};

// ───────────────────────── math island bosses ─────────────────────────
//
// Same rules as the word bosses: big, warm, friendly. Round eyes with white and a dark pupil,
// a smile, rosy cheeks. Every math boss is built from parts the world can knock off or fill
// one hit at a time (digit blocks, wagons, floors, water).

// ───────────── digit-golem (quarry) ─────────────
const DG = {
  a: '#d3bd94', b: '#c4ac80', c: '#e2cfa9', d: '#9a8458', e: '#5b4631', l: '#ead9b4',
  t: '#c8643a', u: '#a54f2c', k: '#2b2433', w: '#ffffff', y: '#ffd23f', p: '#ff9a8a', m: '#7a3b2c',
};

/** A numbered block of the golem: tan stone with a carved numeral on its front. */
function digitBlock(name: string, size: number, pos: [number, number, number], digit: number, seed: number): BoxPart {
  const scale = size >= 12 ? 2 : 1;
  const gx = Math.floor((size - 3 * scale) / 2);
  const gy = Math.floor((size - 5 * scale) / 2);
  return box(name, [size, size, size], pos, {
    pal: DG, base: 'aabc', weights: [5, 4, 2, 1], seed,
    front: (g) => {
      g.rect(0, 0, size, 1, 'c').rect(0, size - 1, size, 1, 'd');
      stampDigit(g, gx, gy, digit, scale, 'e', 'l');
    },
    back: (g) => g.rect(0, size - 1, size, 1, 'd'),
    side: (g) => g.rect(0, size - 1, size, 1, 'd'),
    top: (g) => g.rect(0, 0, size, 1, 'c'),
  });
}

const digitGolem: VoxelModel = {
  parts: [
    ...pair('leg', [8, 10, 8], [5, 5, 0], {
      pal: DG, base: 'aabd', weights: [5, 4, 2, 1], seed: 400,
      front: (g) => g.rect(0, 7, 8, 3, 't').rect(0, 7, 8, 1, 'u'),
      side: (g) => g.rect(0, 7, 8, 3, 't').rect(0, 7, 8, 1, 'u'),
      back: (g) => g.rect(0, 7, 8, 3, 't'),
    }, 20),
    box('body', [22, 14, 13], [0, 17, 0], {
      pal: DG, base: 'aabc', weights: [5, 4, 2, 1], seed: 401,
      front: (g) => {
        g.rect(0, 0, 22, 1, 'c').rect(0, 11, 22, 3, 't').rect(0, 11, 22, 1, 'u').rect(9, 11, 4, 3, 'y');
        // two big carved numerals on the belly
        stampDigit(g, 4, 1, 4, 2, 'e', 'l');
        stampDigit(g, 12, 1, 2, 2, 'e', 'l');
      },
      back: (g) => g.rect(0, 11, 22, 3, 't'),
      side: (g) => g.rect(0, 11, 13, 3, 't'),
      top: (g) => g.rect(0, 0, 22, 13, 'c'),
    }),
    ...pair('arm', [6, 14, 6], [15, 15, 0], {
      pal: DG, base: 'aabc', weights: [5, 4, 2, 1], seed: 402,
      front: (g) => g.rect(0, 10, 6, 4, 'b').rect(0, 13, 6, 1, 'd'),
      side: (g) => g.rect(0, 10, 6, 4, 'b').rect(0, 13, 6, 1, 'd'),
    }, -22),
    // numbered shoulder blocks, and a crown of three more (each hit knocks one out)
    digitBlock('digit-1', 8, [-14, 23, 0], 3, 403),
    digitBlock('digit-2', 8, [14, 23, 0], 7, 404),
    box('head', [14, 12, 12], [0, 30, 0], {
      pal: DG, base: 'aabc', weights: [5, 4, 2, 1], seed: 405,
      front: (g) => {
        g.rect(0, 0, 14, 1, 'c');
        // big friendly eyes under a soft brow
        g.rect(1, 2, 4, 1, 'd').rect(9, 2, 4, 1, 'd');
        g.rect(2, 3, 3, 3, 'w').rect(9, 3, 3, 3, 'w');
        g.rect(3, 4, 2, 2, 'k').rect(10, 4, 2, 2, 'k');
        g.px(3, 4, 'w').px(10, 4, 'w');
        // rosy cheeks and a wide smile
        g.rect(1, 7, 2, 2, 'p').rect(11, 7, 2, 2, 'p');
        g.rect(4, 8, 6, 1, 'm').px(3, 7, 'm').px(10, 7, 'm').rect(5, 9, 4, 1, 'm');
        g.rect(6, 6, 2, 1, 'b');
      },
      back: (g) => g.rect(0, 11, 14, 1, 'd'),
      top: (g) => g.rect(0, 0, 14, 12, 'c'),
    }),
    digitBlock('digit-3', 5, [-4.5, 38.5, 0], 5, 406),
    digitBlock('digit-4', 5, [0, 39, 0], 1, 407),
    digitBlock('digit-5', 5, [4.5, 38.5, 0], 9, 408),
  ],
};

// ───────────── borrow-crow (canyon) ─────────────
const CR = {
  a: '#3d4268', b: '#2f3454', c: '#586092', d: '#232844', k: '#2b2433', w: '#ffffff',
  y: '#f2b236', z: '#d9922a', p: '#ff9a8a', g: '#e8c46a', m: '#7a3b4a',
  s: '#d3bd94', e: '#5b4631', l: '#ead9b4', q: '#c4ac80',
};

const borrowCrow: VoxelModel = {
  parts: [
    ...pair('leg', [3, 9, 3], [3.5, 4.5, 0], {
      pal: CR, base: 'g', seed: 410,
      front: (g) => g.rect(0, 7, 3, 2, 'z'),
      side: (g) => g.rect(0, 7, 3, 2, 'z'),
    }, 18),
    box('body', [18, 16, 18], [0, 17, -1], {
      pal: CR, base: 'aabc', weights: [5, 4, 2, 1], seed: 411,
      front: (g) => {
        // a lighter feathery belly
        g.rect(4, 3, 10, 11, 'c').rect(5, 4, 8, 9, 'a');
        for (const [x, y] of [[6, 5], [9, 7], [7, 9], [11, 6], [10, 11], [6, 12]] as const) g.px(x, y, 'c');
      },
      back: (g) => g.rect(0, 0, 18, 1, 'b').rect(3, 4, 12, 1, 'b').rect(3, 8, 12, 1, 'b'),
      side: (g) => g.rect(0, 15, 18, 1, 'd'),
      top: (g) => g.rect(4, 2, 10, 14, 'c'),
    }),
    ...pair('wing', [4, 13, 15], [11, 17, -1], {
      pal: CR, base: 'aabc', weights: [5, 4, 3, 1], seed: 412,
      front: (g) => g.rect(0, 12, 4, 1, 'd'),
      side: (g) => {
        for (const y of [3, 6, 9, 12]) g.rect(0, y, 15, 1, 'b');
      },
      back: (g) => g.rect(0, 12, 4, 1, 'd'),
    }, 14),
    // tail feathers fanned out behind
    box('tail-1', [4, 3, 10], [-4.5, 15, -15], { pal: CR, base: 'abc', weights: [4, 3, 2], seed: 413, side: (g) => g.rect(0, 0, 10, 1, 'c') }, -8),
    box('tail-2', [4, 3, 11], [0, 16, -16], { pal: CR, base: 'abc', weights: [4, 3, 2], seed: 414, side: (g) => g.rect(0, 0, 11, 1, 'c') }),
    box('tail-3', [4, 3, 10], [4.5, 15, -15], { pal: CR, base: 'abc', weights: [4, 3, 2], seed: 415, side: (g) => g.rect(0, 0, 10, 1, 'c') }, 8),
    box('head', [14, 14, 14], [0, 32, 2], {
      pal: CR, base: 'aabc', weights: [5, 4, 2, 1], seed: 416,
      front: (g) => {
        // huge round eyes with big glints, soft cheeks and a gentle smile on both sides of the beak
        g.rect(1, 3, 5, 5, 'w').rect(8, 3, 5, 5, 'w');
        g.rect(2, 4, 3, 3, 'k').rect(9, 4, 3, 3, 'k');
        g.px(2, 4, 'w').px(9, 4, 'w');
        g.rect(0, 9, 2, 2, 'p').rect(12, 9, 2, 2, 'p');
        g.px(3, 11, 'm').px(4, 12, 'm').px(5, 12, 'm').px(10, 11, 'm').px(9, 12, 'm').px(8, 12, 'm');
      },
      top: (g) => g.rect(5, 3, 4, 8, 'c'),
      back: (g) => g.rect(0, 0, 14, 1, 'd'),
    }),
    box('crest', [4, 4, 6], [0, 41, 0], { pal: CR, base: 'bcb', weights: [3, 2, 1], seed: 417 }),
    box('beak', [5, 4, 8], [0, 31, 13], {
      pal: CR, base: 'y', seed: 418,
      front: (g) => g.rect(0, 3, 5, 1, 'z').px(1, 1, 'z').px(3, 1, 'z'),
      top: (g) => g.rect(1, 0, 3, 8, 'g'),
      side: (g) => g.rect(0, 3, 8, 1, 'z'),
    }),
    // the stolen digit, dangling from the beak
    box('digit-stolen', [6, 6, 6], [-9, 24.5, 13], {
      pal: CR, base: 'sssq', weights: [5, 3, 2, 1], seed: 419,
      front: (g) => stampDigit(g, 1, 0, 9, 1, 'e', 'l'),
      top: (g) => g.rect(2, 0, 2, 2, 'q'),
    }),
  ],
};

// ───────────── thunder-engine (valley) ─────────────
const TE = {
  a: '#3f7f9a', b: '#336b83', c: '#5a9bb5', d: '#27526a', r: '#d9453b', s: '#b0372a', y: '#f2c94c', z: '#c9a23a',
  k: '#2b2433', w: '#ffffff', p: '#ff9a8a', f: '#ffe9a0', g: '#6b6575', h: '#8e8898', m: '#7a3b4a', q: '#fff7e0', v: '#dce6f0',
  n: '#3a3340', e: '#d9d3dc',
};

function wheel(name: string, x: number, z: number, r: number): BoxPart {
  return box(name, [3, r * 2, r * 2], [x, r, z], {
    pal: TE, base: 'r', seed: 420 + Math.round(z),
    side: (g) => {
      // a red tyre, an iron ring and four spokes around a brass hub
      g.rect(0, 0, r * 2, r * 2, 'r').frame(1, 1, r * 2 - 2, r * 2 - 2, 's').rect(2, 2, r * 2 - 4, r * 2 - 4, 'h');
      g.rect(r - 1, 2, 2, r * 2 - 4, 'g').rect(2, r - 1, r * 2 - 4, 2, 'g').rect(r - 1, r - 1, 2, 2, 'y');
    },
    front: (g) => g.rect(0, 0, 3, r * 2, 's'),
  });
}

const thunderEngine: VoxelModel = {
  parts: [
    box('frame', [16, 3, 40], [0, 11.5, -6], { pal: TE, base: 'ngn', weights: [3, 3, 1], seed: 430 }),
    wheel('wheel-l1', -9.5, 7, 5),
    wheel('wheel-l2', -9.5, -2, 5),
    wheel('wheel-r1', 9.5, 7, 5),
    wheel('wheel-r2', 9.5, -2, 5),
    box('boiler', [14, 13, 18], [0, 19.5, 5], {
      pal: TE, base: 'aabc', weights: [5, 4, 2, 1], seed: 431,
      front: (g) => {
        // two big round headlights for eyes, rosy cheeks and a brass smile
        g.rect(1, 2, 5, 5, 'w').rect(8, 2, 5, 5, 'w');
        g.rect(2, 3, 3, 3, 'k').rect(9, 3, 3, 3, 'k');
        g.px(2, 3, 'w').px(9, 3, 'w');
        g.rect(0, 7, 2, 2, 'p').rect(12, 7, 2, 2, 'p');
        g.rect(4, 9, 6, 1, 'm').px(3, 8, 'm').px(10, 8, 'm');
        g.rect(2, 11, 10, 2, 'y').rect(2, 11, 10, 1, 'f');
      },
      top: (g) => {
        for (const y of [3, 9, 15]) g.rect(0, y, 14, 1, 'z');
      },
      side: (g) => {
        for (const x of [3, 9, 15]) g.rect(x, 0, 1, 13, 'z');
        g.rect(0, 11, 18, 2, 'd');
      },
      back: (g) => g.rect(0, 11, 14, 2, 'd'),
    }),
    box('cab', [16, 17, 10], [0, 21.5, -9], {
      pal: TE, base: 'aabc', weights: [5, 4, 2, 1], seed: 432,
      side: (g) => g.rect(2, 3, 6, 6, 'd').rect(3, 4, 4, 4, 'f').rect(4, 4, 1, 4, 'd').rect(0, 14, 10, 3, 'b'),
      back: (g) => g.rect(3, 3, 10, 6, 'd').rect(4, 4, 8, 4, 'f').rect(8, 4, 1, 4, 'd'),
      front: (g) => g.rect(0, 14, 16, 3, 'b'),
    }),
    box('cab-roof', [18, 2, 12], [0, 31.5, -9], { pal: TE, base: 'rs', weights: [4, 1], seed: 433, front: (g) => g.rect(0, 1, 18, 1, 's') }),
    box('chimney', [5, 9, 5], [0, 30.5, 10], {
      pal: TE, base: 'gng', weights: [3, 2, 1], seed: 434, front: (g) => g.rect(0, 0, 5, 1, 'h'),
    }),
    box('chimney-cap', [7, 2, 7], [0, 36, 10], { pal: TE, base: 'y', seed: 435, front: (g) => g.rect(0, 0, 7, 1, 'f'), top: (g) => g.rect(2, 2, 3, 3, 'z') }),
    box('steam', [7, 6, 7], [0, 41, 10], { pal: TE, base: 'qqv', weights: [4, 3, 2], seed: 436, front: (g) => g.rect(1, 2, 2, 2, 'e').rect(4, 3, 2, 2, 'v') }),
    box('steam-2', [4, 4, 4], [4.5, 47, 9], { pal: TE, base: 'qv', weights: [3, 2], seed: 437 }),
    box('cowcatcher', [14, 4, 5], [0, 6, 16.5], { pal: TE, base: 'rrs', weights: [4, 3, 1], seed: 438, front: (g) => g.rect(0, 1, 14, 1, 's').rect(0, 3, 14, 1, 's') }),
    // two wagons of gold and coal on couplers; each hit uncouples one
    box('coupler-1', [2, 2, 5], [0, 10.5, -17.5], { pal: TE, base: 'g', seed: 439 }),
    box('wagon-1', [14, 8, 12], [0, 8, -24], {
      pal: TE, base: 'ccab', weights: [4, 3, 2, 1], seed: 440,
      side: (g) => g.rect(0, 0, 12, 1, 'h').rect(0, 7, 12, 1, 'd').rect(5, 1, 2, 6, 'b'),
      front: (g) => g.rect(0, 0, 14, 1, 'h').rect(0, 7, 14, 1, 'd'),
    }),
    box('coal-1', [11, 3, 9], [0, 13.5, -24], { pal: { n: '#3a3340', g: '#6b6575', y: '#f6cf45', h: '#fff0a0' }, base: 'nnng', weights: [4, 3, 2, 1], seed: 441, top: (g) => g.px(2, 2, 'y').px(3, 2, 'h').px(7, 5, 'y').px(8, 5, 'h') }),
    box('coupler-2', [2, 2, 5], [0, 10.5, -31.5], { pal: TE, base: 'g', seed: 442 }),
    box('wagon-2', [14, 8, 12], [0, 8, -38], {
      pal: TE, base: 'ccab', weights: [4, 3, 2, 1], seed: 443,
      side: (g) => g.rect(0, 0, 12, 1, 'h').rect(0, 7, 12, 1, 'd').rect(5, 1, 2, 6, 'b'),
      front: (g) => g.rect(0, 0, 14, 1, 'h').rect(0, 7, 14, 1, 'd'),
    }),
    box('coal-2', [11, 3, 9], [0, 13.5, -38], { pal: { y: '#f6cf45', h: '#fff0a0', z: '#c99a1a' }, base: 'yyz', weights: [4, 3, 2], seed: 444, top: (g) => g.px(3, 3, 'h').px(7, 5, 'h').px(5, 1, 'h') }),
    ...[-24, -38].flatMap((z, i) => [
      box(`cart-wheel-${i + 1}l`, [2, 6, 6], [-7.5, 3, z], { pal: TE, base: 'g', seed: 445 + i, side: (g) => g.rect(1, 1, 4, 4, 'h').px(2, 2, 'y') }),
      box(`cart-wheel-${i + 1}r`, [2, 6, 6], [7.5, 3, z], { pal: TE, base: 'g', seed: 447 + i, side: (g) => g.rect(1, 1, 4, 4, 'h').px(2, 2, 'y') }),
    ]),
  ],
};

// ───────────── tower-warden (towers) ─────────────
const TW = {
  s: '#5d6e8c', t: '#52627f', u: '#6d7f9e', j: '#3a465c', b: '#8a5a2e', d: '#5e3a1c', a: '#a06b3a', m: '#aaa49a',
  r: '#b4513c', q: '#9fd8ff', Q: '#d9f1ff', y: '#ffe37a',
  k: '#2b2433', w: '#ffffff', f: '#e8b890', g: '#c99770', p: '#ff9a8a', n: '#7a3b2c',
  o: '#f08a24', O: '#d9701c', h: '#f4f4f0', i: '#f2c94c', v: '#4a5568', V: '#38414f',
};

function towerFloor(n: number, w: number, d: number, y: number): BoxPart {
  return box(`floor-${n}`, [w, 8, d], [0, y, 0], {
    pal: TW, base: 'sstu', weights: [5, 4, 2, 2], seed: 450 + n,
    front: (g) => {
      g.rect(0, 0, w, 1, 'u').rect(0, 7, w, 1, 'j');
      // courses of stone and a timber lintel
      g.rect(0, 3, w, 1, 'j').rect(Math.floor(w / 3), 0, 1, 3, 'j').rect(Math.floor((2 * w) / 3), 4, 1, 3, 'j');
      if (n === 1) {
        // door
        const x = Math.floor(w / 2) - 2;
        g.rect(x, 2, 4, 6, 'd').rect(x + 1, 3, 2, 5, 'b').px(x + 2, 5, 'i');
      } else {
        // window
        const x = Math.floor(w / 2) - 2;
        g.rect(x, 2, 4, 4, 'd').rect(x + 1, 3, 2, 2, 'q').px(x + 1, 3, 'Q');
      }
    },
    side: (g) => g.rect(0, 0, d, 1, 'u').rect(0, 7, d, 1, 'j').rect(0, 3, d, 1, 'j'),
    back: (g) => g.rect(0, 3, w, 1, 'j').rect(0, 7, w, 1, 'j'),
    top: (g) => g.rect(1, 1, w - 2, d - 2, 'u'),
  });
}

const towerWarden: VoxelModel = {
  parts: [
    towerFloor(1, 24, 18, 4),
    towerFloor(2, 22, 16, 12),
    towerFloor(3, 20, 14, 20),
    // scaffolding: the top is not finished yet
    box('scaffold-1', [2, 14, 2], [-9.5, 31, 8], { pal: TW, base: 'bba', weights: [3, 2, 1], seed: 453 }),
    box('scaffold-2', [2, 14, 2], [9.5, 31, 8], { pal: TW, base: 'bba', weights: [3, 2, 1], seed: 454 }),
    box('scaffold-3', [21, 2, 2], [0, 36, 8], { pal: TW, base: 'bba', weights: [3, 2, 1], seed: 455 }),
    ...pair('leg', [4, 5, 4], [2.5, 26.5, 0], { pal: TW, base: 'v', seed: 456, front: (g) => g.rect(0, 3, 4, 2, 'd') }, 12),
    box('body', [10, 8, 6], [0, 33, 0], {
      pal: TW, base: 'o', seed: 457,
      front: (g) => {
        // hi-vis builder's vest with two reflective stripes and a tool belt
        g.rect(0, 2, 10, 1, 'i').rect(0, 5, 10, 1, 'i').rect(4, 0, 2, 8, 'O');
        g.rect(0, 7, 10, 1, 'b').px(5, 7, 'i');
      },
      back: (g) => g.rect(0, 7, 10, 1, 'b'),
      side: (g) => g.rect(0, 7, 6, 1, 'b'),
    }),
    ...pair('arm', [3, 8, 3], [6.5, 33, 0], { pal: TW, base: 'o', seed: 458, front: (g) => g.rect(0, 5, 3, 3, 'f'), side: (g) => g.rect(0, 5, 3, 3, 'f') }, -26),
    box('head', [10, 8, 9], [0, 41, 0], {
      pal: TW, base: 'f', seed: 459,
      front: (g) => {
        g.rect(1, 2, 3, 3, 'w').rect(6, 2, 3, 3, 'w');
        g.rect(2, 3, 2, 2, 'k').rect(6, 3, 2, 2, 'k');
        g.px(2, 3, 'w').px(6, 3, 'w');
        g.rect(0, 5, 2, 1, 'p').rect(8, 5, 2, 1, 'p');
        // a smile under a big friendly moustache of mortar
        g.rect(3, 6, 4, 1, 'n').px(2, 5, 'n').px(7, 5, 'n');
      },
      side: (g) => g.px(4, 4, 'g'),
    }),
    box('hat', [12, 4, 12], [0, 47, 0], {
      pal: TW, base: 'hhi', weights: [5, 3, 1], seed: 460,
      front: (g) => g.rect(0, 0, 12, 1, 'i').rect(4, 1, 4, 3, 'i').rect(5, 2, 2, 1, 'w'),
      side: (g) => g.rect(0, 3, 12, 1, 'i'),
      top: (g) => g.rect(5, 0, 2, 12, 'i'),
    }),
    // a flag on a pole, planted at the back corner of the top floor
    box('flag-pole', [1, 20, 1], [-8, 34, -4], { pal: TW, base: 'b', seed: 461 }),
    box('flag', [7, 5, 1], [-11.5, 41.5, -4], { pal: TW, base: 'rrs', weights: [4, 2, 1], seed: 462, front: (g) => g.rect(0, 2, 7, 1, 'i') }, 6),
    // the builder's hammer, held out to the side
    box('hammer', [2, 7, 2], [8, 28, 3], { pal: TW, base: 'b', seed: 463 }, -26),
    box('hammer-head', [5, 3, 3], [8, 33, 3], { pal: TW, base: 'mmj', weights: [4, 2, 1], seed: 464 }, -26),
  ],
};

// ───────────── well-spirit (wells) ─────────────
const WS = {
  a: '#5fb7ee', b: '#4aa0dc', c: '#8ad2f7', d: '#2f7fc0', e: '#d6f3ff',
  k: '#2b2433', w: '#ffffff', p: '#ff9aa8', m: '#2b5f9a',
  s: '#a9b5b8', t: '#98a5a9', u: '#bcc7c9', j: '#7d888c', g: '#6fa05a', n: '#3d9be9', o: '#6cbcf5',
};

const wellSpirit: VoxelModel = {
  parts: [
    // the stone ring of the well, with a bit of moss
    box('rim-front', [26, 8, 4], [0, 4, 11], {
      pal: WS, base: 'sstu', weights: [4, 3, 2, 2], seed: 470,
      front: (g) => g.rect(0, 0, 26, 1, 'u').rect(0, 7, 26, 1, 'j').rect(8, 1, 1, 6, 'j').rect(17, 1, 1, 6, 'j').px(3, 6, 'g').px(4, 6, 'g').px(20, 5, 'g'),
      top: (g) => g.rect(0, 0, 26, 4, 'u'),
    }),
    box('rim-back', [26, 8, 4], [0, 4, -11], { pal: WS, base: 'sstu', weights: [4, 3, 2, 2], seed: 471, front: (g) => g.rect(0, 0, 26, 1, 'u'), top: (g) => g.rect(0, 0, 26, 4, 'u') }),
    box('rim-l', [4, 8, 18], [-11, 4, 0], { pal: WS, base: 'sstu', weights: [4, 3, 2, 2], seed: 472, side: (g) => g.rect(0, 0, 18, 1, 'u').rect(0, 7, 18, 1, 'j').rect(9, 1, 1, 6, 'j'), top: (g) => g.rect(0, 0, 4, 18, 'u') }),
    box('rim-r', [4, 8, 18], [11, 4, 0], { pal: WS, base: 'sstu', weights: [4, 3, 2, 2], seed: 473, side: (g) => g.rect(0, 0, 18, 1, 'u').rect(0, 7, 18, 1, 'j').rect(9, 1, 1, 6, 'j'), top: (g) => g.rect(0, 0, 4, 18, 'u') }),
    box('water', [18, 2, 18], [0, 7, 0], {
      pal: WS, base: 'nno', weights: [4, 3, 1], seed: 474,
      top: (g) => {
        // ripples
        g.rect(3, 4, 5, 1, 'o').rect(10, 8, 6, 1, 'o').rect(5, 12, 4, 1, 'o').rect(12, 3, 3, 1, 'o');
      },
    }),
    box('body', [12, 16, 10], [0, 16, 0], {
      pal: WS, base: 'aabc', weights: [5, 3, 2, 2], seed: 475,
      front: (g) => {
        // a lighter belly and gentle wave lines
        g.rect(3, 3, 6, 9, 'c');
        g.rect(0, 13, 12, 1, 'd').rect(2, 7, 3, 1, 'e').rect(7, 10, 3, 1, 'e').rect(1, 15, 10, 1, 'b');
      },
      side: (g) => g.rect(0, 13, 10, 1, 'd'),
    }),
    ...pair('arm', [3, 10, 3], [7.5, 19, 0], { pal: WS, base: 'abc', weights: [4, 3, 2], seed: 476, front: (g) => g.rect(0, 8, 3, 2, 'c'), side: (g) => g.rect(0, 8, 3, 2, 'c') }, -24),
    box('head', [12, 11, 11], [0, 29.5, 0], {
      pal: WS, base: 'aabc', weights: [5, 3, 2, 2], seed: 477,
      front: (g) => {
        g.rect(2, 3, 4, 4, 'w').rect(7, 3, 4, 4, 'w');
        g.rect(3, 4, 3, 3, 'k').rect(7, 4, 3, 3, 'k');
        g.px(3, 4, 'w').px(7, 4, 'w');
        g.rect(0, 7, 2, 2, 'p').rect(10, 7, 2, 2, 'p');
        g.rect(4, 8, 4, 1, 'm').px(3, 7, 'm').px(8, 7, 'm').rect(5, 9, 2, 1, 'm');
        g.rect(2, 1, 8, 1, 'c');
      },
      top: (g) => g.rect(4, 3, 4, 5, 'c'),
    }),
    box('drop-top', [4, 5, 4], [0, 37.5, 0], { pal: WS, base: 'ac', weights: [3, 2], seed: 478, front: (g) => g.rect(1, 1, 1, 2, 'e') }),
    box('drop-tip', [2, 3, 2], [0, 41.5, 0], { pal: WS, base: 'c', seed: 479 }),
    box('bubble-1', [3, 3, 3], [-12, 30, 5], { pal: WS, base: 'ee', seed: 480, front: (g) => g.px(0, 0, 'w').px(1, 1, 'c') }),
    box('bubble-2', [2, 2, 2], [13, 34, -2], { pal: WS, base: 'ee', seed: 481, front: (g) => g.px(0, 0, 'w') }),
    box('bubble-3', [2, 2, 2], [-10, 38, -4], { pal: WS, base: 'ec', seed: 482 }),
  ],
};

// ───────────── mist-serpent (falls) ─────────────
const MS = {
  a: '#43c2d6', b: '#3d9ab4', c: '#8fdcea', d: '#2a7a96', e: '#e8f8fc', f: '#c9eef6',
  k: '#2b2433', w: '#ffffff', p: '#ff9aa8', m: '#2b5f7a',
  s: '#6f9fae', t: '#4a7384', u: '#86b4c2', j: '#355766', n: '#3d9be9', o: '#6cbcf5', x: '#9bd7ea', y: '#68b6d6', z: '#e2f5fa',
};

function serpentSegment(n: number, w: number, x: number, y: number, z: number): BoxPart {
  return box(`body-${n}`, [w, 8, w], [x, y, z], {
    pal: MS, base: 'aabc', weights: [5, 3, 2, 1], seed: 600 + n,
    front: (g) => {
      // a pale belly with soft bands, scale ticks on the sides
      g.rect(4, 0, w - 8, 8, 'e');
      for (const yy of [1, 3, 5, 7]) g.rect(4, yy, w - 8, 1, 'f');
      g.rect(1, 1, 1, 2, 'c').rect(w - 2, 5, 1, 2, 'c');
    },
    side: (g) => g.rect(0, 0, w, 1, 'd').rect(0, 7, w, 1, 'd').px(3, 3, 'c').px(7, 5, 'c'),
    back: (g) => g.rect(0, 0, w, 1, 'd').rect(0, 7, w, 1, 'd'),
    top: (g) => g.rect(3, 3, w - 6, w - 6, 'c'),
  });
}

const mistSerpent: VoxelModel = {
  parts: [
    // the waterfall behind it, and the pool it rises from
    box('cascade', [30, 48, 5], [0, 24, -15], {
      pal: MS, base: 'j', seed: 610,
      front: (g, r) => {
        g.speckle(r, 't', 70).speckle(r, 'm', 16);
        for (const x of [3, 13, 24]) g.rect(x, 0, 2, 48, 'y').rect(x + 1, 0, 1, 48, 'x');
        for (const [x, y] of [[4, 8], [14, 20], [25, 14], [3, 30], [24, 36], [14, 40]] as const) g.rect(x, y, 1, 3, 'z');
      },
      top: (g) => g.rect(0, 0, 28, 5, 'x'),
    }),
    box('pool', [34, 3, 28], [0, 1.5, 0], {
      pal: MS, base: 'nno', weights: [4, 3, 1], seed: 611,
      top: (g) => g.rect(3, 4, 5, 1, 'z').rect(18, 9, 6, 1, 'z').rect(8, 16, 4, 1, 'z').rect(22, 20, 4, 1, 'z').rect(12, 6, 3, 1, 'o'),
    }),
    serpentSegment(1, 14, 5, 7, 3),
    serpentSegment(2, 13, -4, 14.5, 2),
    serpentSegment(3, 12, 4, 22, 2),
    serpentSegment(4, 11, -2, 29.5, 2),
    box('tail-tip', [5, 5, 5], [-10, 4.5, 4], { pal: MS, base: 'aab', weights: [4, 3, 1], seed: 612, front: (g) => g.rect(1, 3, 3, 1, 'e') }),
    box('head', [14, 12, 12], [-1, 40, 2], {
      pal: MS, base: 'aabc', weights: [5, 3, 2, 1], seed: 613,
      front: (g) => {
        // big round eyes, soft cheeks, a wide gentle smile
        g.rect(1, 2, 5, 5, 'w').rect(8, 2, 5, 5, 'w');
        g.rect(2, 3, 3, 3, 'k').rect(9, 3, 3, 3, 'k');
        g.px(2, 3, 'w').px(9, 3, 'w');
        g.rect(1, 1, 5, 1, 'c').rect(8, 1, 5, 1, 'c');
        g.rect(0, 7, 2, 2, 'p').rect(12, 7, 2, 2, 'p');
        g.rect(4, 9, 6, 1, 'm').px(3, 8, 'm').px(10, 8, 'm');
        g.rect(5, 10, 4, 1, 'e').px(6, 7, 'd').px(7, 7, 'd');
      },
      top: (g) => g.rect(5, 2, 4, 9, 'c'),
      back: (g) => g.rect(0, 0, 14, 1, 'd'),
    }),
    ...pair('fin', [2, 6, 5], [8, 41, 1], { pal: MS, base: 'cef', weights: [3, 2, 2], seed: 614, side: (g) => g.rect(0, 0, 5, 1, 'd') }, 12),
    box('crest', [4, 5, 6], [-1, 48.5, 1], { pal: MS, base: 'cef', weights: [3, 2, 2], seed: 615 }),
    // drifting mist puffs
    box('mist-1', [7, 4, 6], [-15, 30, 5], { pal: MS, base: 'fez', weights: [3, 3, 1], seed: 616 }),
    box('mist-2', [6, 4, 6], [14, 42, -2], { pal: MS, base: 'fez', weights: [3, 3, 1], seed: 617 }),
    box('mist-3', [8, 4, 6], [13, 18, 9], { pal: MS, base: 'fez', weights: [3, 3, 1], seed: 618 }),
    box('bubble-1', [3, 3, 3], [-14, 8, 8], { pal: MS, base: 'zy', weights: [2, 1], seed: 619 }),
    box('bubble-2', [2, 2, 2], [-12, 13, 10], { pal: MS, base: 'z', seed: 620 }),
  ],
};

// ───────────── raging-bull (farm) ─────────────
const RB = {
  a: '#8a5a3a', b: '#74492c', c: '#a8744c', d: '#5c3a22', e: '#f2e6c8', f: '#e0d0a8',
  k: '#2b2433', w: '#ffffff', p: '#ff9aa8', m: '#7a3b3b', g: '#f2c94c', y: '#c9a23a',
  h: '#e8c860', n: '#c0a050', j: '#b98349', i: '#8a5c30', s: '#f4f6fa', q: '#d6a888',
};

const ragingBull: VoxelModel = {
  parts: [
    ...pair('leg-f', [5, 10, 5], [4.5, 5, 9], { pal: RB, base: 'aab', weights: [4, 3, 1], seed: 630, front: (g) => g.rect(0, 8, 5, 2, 'd'), side: (g) => g.rect(0, 8, 5, 2, 'd') }, 20),
    ...pair('leg-b', [5, 10, 5], [4.5, 5, -10], { pal: RB, base: 'aab', weights: [4, 3, 1], seed: 631, front: (g) => g.rect(0, 8, 5, 2, 'd'), side: (g) => g.rect(0, 8, 5, 2, 'd') }, -20),
    box('body', [17, 17, 28], [0, 18.5, -2], {
      pal: RB, base: 'aabc', weights: [5, 4, 2, 1], seed: 632,
      front: (g) => g.rect(3, 4, 11, 9, 'c'),
      side: (g) => {
        // cream patches, like a farm bull
        g.rect(4, 3, 7, 5, 'f').rect(6, 8, 6, 3, 'f').rect(18, 6, 5, 4, 'f');
      },
      top: (g) => g.rect(6, 4, 5, 8, 'c').rect(6, 16, 5, 6, 'f'),
    }),
    box('hump', [12, 5, 10], [0, 31.5, 6], { pal: RB, base: 'acc', weights: [3, 3, 1], seed: 633 }),
    box('tail', [2, 11, 2], [0, 19, -17], { pal: RB, base: 'b', seed: 634 }, 14),
    box('tail-tuft', [4, 4, 4], [0, 11, -17], { pal: RB, base: 'ddb', weights: [3, 2, 1], seed: 635 }, 14),
    box('head', [14, 13, 12], [0, 27, 17], {
      pal: RB, base: 'aabc', weights: [5, 4, 2, 1], seed: 636,
      front: (g) => {
        // a cream blaze down the forehead, huge friendly eyes, a pink muzzle with a wide smile
        g.rect(6, 0, 2, 5, 'e');
        g.rect(1, 3, 5, 5, 'w').rect(8, 3, 5, 5, 'w');
        g.rect(2, 4, 3, 3, 'k').rect(9, 4, 3, 3, 'k');
        g.px(2, 4, 'w').px(9, 4, 'w');
        g.rect(0, 8, 14, 5, 'q').rect(2, 8, 10, 1, 'e');
        g.rect(3, 9, 2, 1, 'd').rect(9, 9, 2, 1, 'd');
        g.rect(4, 11, 6, 1, 'm').px(3, 10, 'm').px(10, 10, 'm');
        g.rect(0, 7, 2, 1, 'p').rect(12, 7, 2, 1, 'p');
      },
      top: (g) => g.rect(5, 0, 4, 12, 'c'),
      back: (g) => g.rect(0, 0, 14, 1, 'd'),
    }),
    box('nose-ring', [4, 4, 2], [0, 22.5, 23.5], {
      pal: RB, base: 'g', seed: 637, front: (g) => g.rect(1, 1, 2, 2, 'q').px(0, 0, 'y'),
    }),
    ...pair('horn', [3, 3, 3], [8.5, 33, 15], { pal: RB, base: 'ef', weights: [3, 1], seed: 638 }),
    ...pair('horn-tip', [2, 3, 2], [10.5, 35.5, 15], { pal: RB, base: 'e', seed: 639 }),
    ...pair('ear', [4, 2, 3], [9.5, 29, 13], { pal: RB, base: 'ab', weights: [3, 1], seed: 640 }, 8),
    // a happy snort: two little puffs of steam
    box('puff-l', [3, 3, 3], [5.5, 21, 24.5], { pal: RB, base: 's', seed: 641 }),
    box('puff-r', [3, 3, 3], [-5.5, 21, 24.5], { pal: RB, base: 's', seed: 642 }),
    // the fence it just bumped: broken posts, a plank on the ground, a tuft of hay
    box('fence-post-l', [3, 18, 3], [-19, 9, 6], { pal: RB, base: 'jji', weights: [3, 2, 1], seed: 643, front: (g) => g.rect(0, 0, 3, 1, 'i') }),
    box('fence-rail', [3, 3, 14], [-19, 14, -1], { pal: RB, base: 'jji', weights: [3, 2, 1], seed: 644 }),
    box('fence-post-r', [3, 11, 3], [19, 5.5, -10], { pal: RB, base: 'jji', weights: [3, 2, 1], seed: 645, front: (g) => g.rect(0, 0, 3, 1, 'i') }),
    box('fence-plank', [11, 2, 3], [15, 1, 12], { pal: RB, base: 'jji', weights: [3, 2, 1], seed: 646 }),
    box('hay-tuft', [6, 4, 6], [-13, 2, 20], { pal: RB, base: 'hhn', weights: [3, 2, 1], seed: 647 }),
  ],
};

// ───────────── web-weaver (temple) ─────────────
const WW = {
  a: '#6a5aa8', b: '#584a90', c: '#8a7acc', d: '#43376f', e: '#e8dcf6', f: '#c8b8e8',
  k: '#2b2433', w: '#ffffff', p: '#ff9aa8', m: '#7a3f5a', r: '#46d8e6', s: '#2a8fa0', t: '#bff7fb',
  q: '#ffb3d0', Q: '#e0709f', v: '#e8e8f4', x: '#c9c9dc',
};

function weaverLeg(side: 1 | -1, n: number, z: number): BoxPart[] {
  const tag = side > 0 ? 'l' : 'r';
  const swing = (n % 2 === 0 ? 8 : -8) * side;
  return [
    box(`leg-${tag}${n}-up`, [6, 2, 2], [side * 9, 14, z], { pal: WW, base: 'abc', weights: [4, 3, 1], seed: 650 + n, front: (g) => g.px(0, 0, 'c') }),
    box(`leg-${tag}${n}-down`, [2, 14, 2], [side * 12, 7, z], { pal: WW, base: 'bbd', weights: [4, 3, 1], seed: 654 + n, front: (g) => g.rect(0, 12, 2, 2, 'd') }, swing),
  ];
}

const webWeaver: VoxelModel = {
  parts: [
    box('abdomen', [18, 16, 16], [0, 22, -6], {
      pal: WW, base: 'aabc', weights: [5, 4, 2, 1], seed: 660,
      front: (g) => {
        // a glowing diamond mark and soft stripes
        g.rect(7, 1, 4, 9, 'r').rect(5, 3, 8, 5, 'r').rect(7, 3, 4, 5, 't').px(8, 5, 'w');
        g.rect(0, 14, 18, 1, 'd').rect(2, 1, 4, 1, 'c').rect(12, 1, 4, 1, 'c');
      },
      back: (g) => g.rect(6, 4, 6, 8, 'r'),
      side: (g) => g.rect(0, 14, 16, 1, 'd').rect(3, 4, 4, 1, 'c').rect(9, 8, 4, 1, 'c'),
      top: (g) => g.rect(7, 3, 4, 10, 'r').rect(5, 5, 8, 6, 'r'),
    }),
    box('head', [12, 11, 11], [0, 13, 6], {
      pal: WW, base: 'aabc', weights: [5, 3, 2, 1], seed: 661,
      front: (g) => {
        // two big round eyes and two small sparkling ones above, a pink blush and a smile
        g.rect(1, 3, 4, 4, 'w').rect(7, 3, 4, 4, 'w');
        g.rect(2, 4, 3, 3, 'k').rect(7, 4, 3, 3, 'k');
        g.px(2, 4, 'w').px(7, 4, 'w');
        g.rect(3, 1, 2, 1, 'w').rect(7, 1, 2, 1, 'w');
        g.rect(0, 7, 2, 2, 'p').rect(10, 7, 2, 2, 'p');
        g.rect(4, 8, 4, 1, 'm').px(3, 7, 'm').px(8, 7, 'm');
      },
      top: (g) => g.rect(4, 2, 4, 7, 'c'),
      back: (g) => g.rect(0, 0, 12, 1, 'd'),
    }),
    // a pink bow, because the weaver is a she
    box('bow-l', [4, 3, 2], [-4.5, 20, 8], { pal: WW, base: 'qqQ', weights: [3, 2, 1], seed: 662 }),
    box('bow-r', [4, 3, 2], [4.5, 20, 8], { pal: WW, base: 'qqQ', weights: [3, 2, 1], seed: 663 }),
    box('bow-knot', [2, 2, 2], [0, 20, 8], { pal: WW, base: 'Q', seed: 664 }),
    ...[1, -1].flatMap((side) => [9, 3, -3, -9].flatMap((z, i) => weaverLeg(side as 1 | -1, i + 1, z))),
    // cyan crystals grown on her back, hanging threads of silk
    box('crystal-1', [3, 7, 3], [-5, 33.5, -6], { pal: WW, base: 'rts', weights: [3, 2, 1], seed: 665, front: (g) => g.rect(0, 0, 1, 7, 't') }),
    box('crystal-2', [3, 5, 3], [5, 32.5, -8], { pal: WW, base: 'rts', weights: [3, 2, 1], seed: 666, front: (g) => g.rect(0, 0, 1, 5, 't') }),
    box('thread', [1, 14, 1], [0, 37, -6], { pal: WW, base: 'v', seed: 667 }),
    box('web-top', [14, 1, 14], [0, 44.5, -6], {
      pal: WW, base: 'v', seed: 668,
      top: (g) => {
        g.rect(0, 0, 14, 14, 'x').rect(6, 0, 2, 14, 'v').rect(0, 6, 14, 2, 'v');
        for (let i = 0; i < 14; i++) g.px(i, i, 'v').px(13 - i, i, 'v');
        g.frame(2, 2, 10, 10, 'v');
      },
    }),
    box('web-l', [1, 14, 10], [-19, 7, -4], {
      pal: WW, base: 'v', seed: 669,
      side: (g) => {
        g.rect(0, 0, 10, 14, 'x');
        for (let i = 0; i < 14; i++) g.px(Math.min(9, Math.floor(i * 0.7)), i, 'v');
        g.rect(0, 4, 10, 1, 'v').rect(0, 9, 10, 1, 'v').rect(4, 0, 1, 14, 'v');
      },
    }),
    box('web-r', [1, 14, 10], [19, 7, -4], {
      pal: WW, base: 'v', seed: 670,
      side: (g) => {
        g.rect(0, 0, 10, 14, 'x');
        for (let i = 0; i < 14; i++) g.px(Math.max(0, 9 - Math.floor(i * 0.7)), i, 'v');
        g.rect(0, 4, 10, 1, 'v').rect(0, 9, 10, 1, 'v').rect(4, 0, 1, 14, 'v');
      },
    }),
  ],
};

// ───────────── trickster-merchant (village) ─────────────
const TM = {
  a: '#7a3f9a', b: '#62307f', c: '#9a5cbb', d: '#46215c', g: '#f2c94c', y: '#c9a23a', G: '#ffe98a',
  f: '#e8b890', h: '#c99770', k: '#2b2433', w: '#ffffff', p: '#ff9aa8', z: '#5a3a22', m: '#7a3b3b',
  r: '#d9453b', R: '#b0372a', e: '#f6ecd0', W: '#d9ccaa',
  o: '#a8743f', i: '#8f5f31', j: '#5e3e22', s: '#c0c4d0', t: '#8e92a0', u: '#3fc4b0', l: '#2a8f80', n: '#4e9a35',
};

const tricksterMerchant: VoxelModel = {
  parts: [
    // the market stall: a wooden counter with a striped awning valance and a rigged scale
    box('stall', [32, 12, 10], [0, 6, 10], {
      pal: TM, base: 'ooi', weights: [4, 3, 1], seed: 680,
      front: (g) => {
        g.rect(0, 0, 32, 1, 'j').rect(0, 11, 32, 1, 'j');
        for (const x of [5, 11, 17, 23, 29]) g.rect(x, 1, 1, 10, 'j');
        for (const [x, c] of [[3, 'r'], [9, 'n'], [15, 'g'], [21, 'r'], [27, 'n']] as const) g.rect(x - 1, 4, 3, 3, c).px(x - 1, 4, 'w');
      },
      top: (g) => g.rect(0, 0, 32, 1, 'j').rect(0, 9, 32, 1, 'j'),
    }),
    box('stall-trim', [32, 3, 1], [0, 12.5, 15.5], {
      pal: TM, base: 'r', seed: 681,
      front: (g) => {
        for (let x = 0; x < 32; x += 4) g.rect(x + 2, 0, 2, 3, 'e').px(x + 2, 2, 'W').px(x + 3, 2, 'W');
        g.rect(0, 0, 32, 1, 'R');
      },
    }),
    // the scale: its beam tips left and the left pan hangs low, so the trick shows
    box('scale-post', [2, 9, 2], [-10, 16.5, 10], { pal: TM, base: 'jj', seed: 682 }),
    box('beam-l', [7, 2, 2], [-13.5, 21.2, 10], { pal: TM, base: 'gy', weights: [3, 1], seed: 683 }),
    box('beam-r', [7, 2, 2], [-6.5, 22.8, 10], { pal: TM, base: 'gy', weights: [3, 1], seed: 684 }),
    box('chain-l', [1, 4, 1], [-16.5, 19, 10], { pal: TM, base: 't', seed: 685 }),
    box('chain-r', [1, 3, 1], [-3.5, 20.8, 10], { pal: TM, base: 't', seed: 686 }),
    box('pan-l', [5, 1, 5], [-16.5, 16.5, 10], { pal: TM, base: 'sst', weights: [3, 2, 1], seed: 687 }),
    box('pan-r', [5, 1, 5], [-3.5, 18.8, 10], { pal: TM, base: 'sst', weights: [3, 2, 1], seed: 688 }),
    box('body', [14, 16, 9], [0, 19, -2], {
      pal: TM, base: 'aabc', weights: [5, 3, 2, 1], seed: 689,
      front: (g) => {
        // a gold-buttoned waistcoat over the purple robe
        g.rect(4, 0, 6, 16, 'c').rect(6, 0, 2, 16, 'b');
        for (const y of [3, 7, 11]) g.px(6, y, 'g').px(7, y, 'g');
        g.rect(0, 13, 14, 1, 'y').rect(0, 14, 14, 2, 'd');
      },
      back: (g) => g.rect(0, 13, 14, 1, 'y'),
      side: (g) => g.rect(0, 13, 9, 1, 'y'),
    }),
    ...pair('arm', [3, 10, 3], [8.5, 20, -2], { pal: TM, base: 'aab', weights: [4, 3, 1], seed: 690, front: (g) => g.rect(0, 8, 3, 2, 'f'), side: (g) => g.rect(0, 8, 3, 2, 'f') }, -18),
    box('head', [11, 10, 10], [0, 32, -2], {
      pal: TM, base: 'f', seed: 691,
      front: (g) => {
        // one big open eye, one wink, a curly moustache over a cheeky smile
        g.rect(1, 2, 4, 4, 'w').rect(2, 3, 2, 2, 'k').px(2, 3, 'w');
        g.rect(6, 4, 4, 1, 'k').px(6, 3, 'k').px(9, 3, 'k');
        g.rect(0, 5, 1, 2, 'p').rect(10, 5, 1, 2, 'p');
        g.rect(1, 6, 9, 2, 'z').px(0, 7, 'z').px(10, 7, 'z').px(1, 8, 'z').px(9, 8, 'z');
        g.rect(4, 8, 3, 1, 'm');
      },
      side: (g) => g.px(4, 4, 'h'),
    }),
    box('hat-brim', [16, 2, 16], [0, 37.5, -2], { pal: TM, base: 'aab', weights: [4, 3, 1], seed: 692, top: (g) => g.rect(3, 3, 10, 10, 'c') }),
    box('hat', [10, 8, 10], [0, 42, -2], {
      pal: TM, base: 'aac', weights: [4, 3, 1], seed: 693,
      front: (g) => g.rect(0, 5, 10, 2, 'y').rect(4, 2, 2, 2, 'g').px(4, 2, 'G'),
      side: (g) => g.rect(0, 5, 10, 2, 'y'),
      back: (g) => g.rect(0, 5, 10, 2, 'y'),
    }),
    box('feather', [2, 8, 2], [4, 48, -2], { pal: TM, base: 'ulu', weights: [3, 1, 2], seed: 694 }, 8),
    box('coin-bag', [6, 7, 6], [12, 15.5, 9], {
      pal: TM, base: 'ooi', weights: [4, 2, 1], seed: 695,
      front: (g) => g.rect(0, 1, 6, 1, 'j').rect(2, 3, 2, 2, 'g').px(2, 3, 'G'),
    }),
    box('coins-1', [4, 4, 4], [5, 14, 10], { pal: TM, base: 'gyg', weights: [3, 1, 2], seed: 696, front: (g) => g.rect(0, 1, 4, 1, 'y').rect(0, 3, 4, 1, 'y') }),
    box('coins-2', [4, 2, 4], [9.5, 13, 12], { pal: TM, base: 'gyg', weights: [3, 1, 2], seed: 697, front: (g) => g.rect(0, 1, 4, 1, 'y') }),
  ],
};

// ───────────── ink-dragon (the citadel scroll) ─────────────
const ID = {
  a: '#3a4a9a', b: '#2f3b7a', c: '#5266b8', d: '#252f66', u: '#6a8ad8',
  e: '#f2e2b0', f: '#e0c880', q: '#c9ab68', h: '#e8f0ff', v: '#9fd0ff',
  k: '#2b2433', w: '#ffffff', p: '#ff9aa8', m: '#7a3f5a', y: '#f2c94c', z: '#d9a21e',
};

const inkDragon: VoxelModel = {
  parts: [
    // it curls up on a scroll, with the paper rolled up at both ends
    box('scroll-base', [26, 5, 20], [0, 2.5, 0], {
      pal: ID, base: 'eeef', weights: [4, 3, 2, 1], seed: 700,
      top: (g) => {
        for (const y of [4, 8, 12, 16]) for (let x = 2; x < 24; x += 3) g.px(x, y, 'a').px(x + 1, y + (x % 2), 'c');
      },
      front: (g) => g.rect(0, 4, 26, 1, 'q'),
    }),
    ...pair('roll', [5, 6, 20], [14, 3, 0], {
      pal: ID, base: 'ef', weights: [3, 1], seed: 701,
      side: (g) => g.rect(0, 0, 20, 1, 'q').rect(0, 5, 20, 1, 'q'),
      front: (g) => g.frame(0, 0, 5, 6, 'q').rect(2, 2, 1, 2, 'q'),
    }),
    ...pair('leg', [5, 6, 5], [4.5, 8, 2], { pal: ID, base: 'aab', weights: [4, 3, 1], seed: 702, front: (g) => g.rect(0, 4, 5, 2, 'e') }, 14),
    box('body', [14, 14, 11], [0, 18, 0], {
      pal: ID, base: 'aabc', weights: [5, 3, 2, 1], seed: 703,
      front: (g) => {
        // a parchment belly and a few splashes of ink
        g.rect(3, 2, 8, 11, 'e').rect(3, 2, 8, 1, 'f');
        for (const y of [4, 7, 10]) g.rect(3, y, 8, 1, 'f');
        g.px(1, 3, 'u').px(12, 8, 'u').px(2, 11, 'c');
      },
      back: (g) => g.rect(2, 3, 3, 3, 'c').rect(9, 8, 3, 2, 'c'),
      top: (g) => g.rect(4, 3, 6, 5, 'c'),
    }),
    ...pair('arm', [3, 9, 3], [8.5, 19, 4], { pal: ID, base: 'aab', weights: [4, 3, 1], seed: 704, front: (g) => g.rect(0, 7, 3, 2, 'e') }, -22),
    box('head', [14, 12, 12], [0, 31, 2], {
      pal: ID, base: 'aacu', weights: [5, 3, 2, 1], seed: 705,
      front: (g) => {
        // a lighter face with a parchment muzzle, huge eyes and a wide smile
        g.rect(1, 2, 5, 5, 'w').rect(8, 2, 5, 5, 'w');
        g.rect(2, 3, 3, 3, 'k').rect(9, 3, 3, 3, 'k');
        g.px(2, 3, 'w').px(9, 3, 'w');
        g.rect(0, 7, 2, 2, 'p').rect(12, 7, 2, 2, 'p');
        g.rect(3, 8, 8, 4, 'e').rect(4, 8, 6, 1, 'f');
        g.px(6, 8, 'd').px(7, 8, 'd');
        g.rect(4, 10, 6, 1, 'm').px(3, 9, 'm').px(10, 9, 'm');
      },
      top: (g) => g.rect(5, 2, 4, 9, 'u'),
      back: (g) => g.rect(0, 0, 14, 1, 'd'),
    }),
    // two quill feathers for horns
    ...pair('horn', [2, 8, 2], [4, 41, 2], { pal: ID, base: 'hhv', weights: [3, 2, 1], seed: 706, front: (g) => g.rect(0, 6, 2, 2, 'e') }, 6),
    ...pair('wing', [2, 16, 12], [10, 21, -6], {
      pal: ID, base: 'eeef', weights: [4, 3, 2, 1], seed: 707,
      side: (g) => {
        g.rect(0, 0, 12, 1, 'a').rect(0, 15, 12, 1, 'a');
        for (const x of [3, 7, 11]) g.rect(x, 1, 1, 14, 'q');
      },
    }, 10),
    box('tail-1', [8, 7, 8], [0, 9.5, -9], { pal: ID, base: 'aab', weights: [4, 3, 1], seed: 708, side: (g) => g.rect(0, 5, 8, 2, 'e') }),
    box('tail-2', [6, 6, 7], [0, 10.5, -15.5], { pal: ID, base: 'aab', weights: [4, 3, 1], seed: 709 }),
    box('tail-3', [4, 5, 6], [0, 12.5, -21], { pal: ID, base: 'aab', weights: [4, 3, 1], seed: 710 }),
    // the tail ends in a quill nib that leaves a drop of ink
    box('tail-quill', [3, 9, 1.5], [0, 20, -22], { pal: ID, base: 'hvv', weights: [3, 2, 1], seed: 711, front: (g) => g.rect(1, 6, 1, 3, 'z') }, 8),
    box('ink-drop-1', [3, 4, 3], [-16, 30, 8], { pal: ID, base: 'ac', weights: [3, 1], seed: 712, front: (g) => g.px(0, 0, 'u') }),
    box('ink-drop-2', [3, 4, 3], [17, 38, 4], { pal: ID, base: 'ac', weights: [3, 1], seed: 713, front: (g) => g.px(0, 0, 'u') }),
  ],
};

export const BOSSES: Record<BossKind, VoxelModel> = {
  'sand-worm': sandWorm,
  treant,
  yeti,
  'stone-giant': stoneGiant,
  'cave-dragon': caveDragon,
  'fire-king': fireKing,
  'digit-golem': digitGolem,
  'borrow-crow': borrowCrow,
  'thunder-engine': thunderEngine,
  'tower-warden': towerWarden,
  'well-spirit': wellSpirit,
  'mist-serpent': mistSerpent,
  'raging-bull': ragingBull,
  'web-weaver': webWeaver,
  'trickster-merchant': tricksterMerchant,
  'ink-dragon': inkDragon,
};
