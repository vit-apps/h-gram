/**
 * The six biome bosses: big, impressive and friendly. Big round eyes, warm
 * colours, gentle smiles; nothing scary for a seven-year-old.
 */
import type { BossKind } from '../app/contracts';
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

export const BOSSES: Record<BossKind, VoxelModel> = {
  'sand-worm': sandWorm,
  treant,
  yeti,
  'stone-giant': stoneGiant,
  'cave-dragon': caveDragon,
  'fire-king': fireKing,
};
