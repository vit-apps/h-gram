/**
 * The six night mobs and the village shopkeeper. Friendly-spooky: big shiny
 * eyes, soft colours, little smiles. All boxes, no text.
 */
import type { MobKind } from '../app/contracts';
import type { VoxelModel } from './types';
import { box, pair } from './boxes';

// ───────────── slime ─────────────
const SLIME = { a: '#7ed957', b: '#62c04a', c: '#a6ec7c', d: '#3e8e3a', e: '#ffffff', k: '#23303a', p: '#ff9aa8', m: '#2f6b30', s: '#4fae3f' };

const slime: VoxelModel = {
  parts: [
    box('body', [12, 10, 12], [0, 5, 0], {
      pal: SLIME, base: 'aabc', weights: [5, 3, 2, 2], seed: 101,
      front: (g) => {
        g.rect(0, 9, 12, 1, 'd');
        // big shiny eyes
        g.rect(2, 3, 3, 3, 'k').rect(7, 3, 3, 3, 'k');
        g.px(2, 3, 'e').px(3, 3, 'e').px(7, 3, 'e').px(8, 3, 'e').px(2, 4, 'e').px(7, 4, 'e');
        // rosy cheeks + smile
        g.rect(1, 6, 2, 1, 'p').rect(9, 6, 2, 1, 'p');
        g.px(4, 6, 'm').px(7, 6, 'm').rect(5, 7, 2, 1, 'm');
      },
      back: (g) => g.rect(0, 9, 12, 1, 'd'),
      side: (g) => g.rect(0, 9, 12, 1, 'd'),
      top: (g) => g.rect(5, 5, 2, 2, 'c'),
    }),
    // a baby slime riding on top
    box('baby', [5, 4, 5], [-3, 12, 0], {
      pal: SLIME, base: 'ac', weights: [2, 1], seed: 102,
      front: (g) => {
        g.rect(0, 3, 5, 1, 'd').rect(1, 1, 1, 1, 'k').rect(3, 1, 1, 1, 'k').px(2, 2, 'm');
      },
    }),
  ],
};

// ───────────── skeleton ─────────────
const BONE = { a: '#f1ead8', b: '#d9d0b8', c: '#fffdf4', d: '#a99f86', k: '#2b2b35', e: '#ffffff', p: '#ffb0b0', r: '#d9453b', q: '#a82f28' };

const skeleton: VoxelModel = {
  parts: [
    ...pair('leg', [2, 9, 2], [1.5, 4.5, 0], { pal: BONE, base: 'a', seed: 111, front: (g) => g.rect(0, 0, 2, 1, 'd'), side: (g) => g.rect(0, 8, 2, 1, 'd') }, 25),
    box('body', [6, 9, 3], [0, 13.5, 0], {
      pal: BONE, base: 'a', seed: 112,
      front: (g) => {
        g.rect(2, 0, 2, 9, 'b');
        for (const y of [1, 3, 5, 7]) g.rect(0, y, 6, 1, 'd').rect(2, y, 2, 1, 'c');
      },
      back: (g) => g.rect(2, 0, 2, 9, 'd'),
    }),
    ...pair('arm', [2, 9, 2], [4, 13.5, 0], { pal: BONE, base: 'a', seed: 113, front: (g) => g.rect(0, 8, 2, 1, 'd'), side: (g) => g.rect(0, 0, 2, 1, 'd') }, -20),
    box('head', [8, 8, 8], [0, 22, 0], {
      pal: BONE, base: 'aab', weights: [5, 3, 1], seed: 114,
      front: (g) => {
        g.rect(1, 2, 2, 3, 'k').rect(5, 2, 2, 3, 'k');
        g.px(1, 2, 'e').px(5, 2, 'e');
        g.px(3, 4, 'd').px(4, 4, 'd');
        g.rect(2, 6, 4, 1, 'e').px(3, 6, 'k').px(5, 6, 'k').rect(2, 7, 4, 1, 'd');
        g.px(1, 5, 'p').px(6, 5, 'p');
      },
      back: (g) => g.rect(2, 0, 4, 8, 'b'),
      top: (g) => g.rect(3, 0, 2, 8, 'b'),
    }),
    box('bow', [4, 2, 1], [0, 17.5, 1.8], { pal: BONE, base: 'r', seed: 115, front: (g) => g.rect(1, 0, 2, 2, 'q') }),
  ],
};

// ───────────── spider ─────────────
const SPIDER = { a: '#5b4a7a', b: '#4a3b66', c: '#7a68a0', d: '#35294d', o: '#ff9d4d', e: '#ffffff', k: '#1c1830', m: '#ff7fa0', l: '#8a78b4' };

function spiderLegs(side: 1 | -1): ReturnType<typeof box>[] {
  const out: ReturnType<typeof box>[] = [];
  const zs = [3, 0.5, -2, -4.5];
  zs.forEach((z, i) => {
    const sw = (i % 2 === 0 ? 1 : -1) * 18;
    const tag = side === 1 ? 'l' : 'r';
    out.push(box(`leg-${tag}${i}`, [6, 2, 2], [side * 6.5, 5, z], { pal: SPIDER, base: 'ab', seed: 120 + i, side: (g) => g.rect(0, 0, 2, 1, 'c') }, sw));
    out.push(box(`foot-${tag}${i}`, [2, 5, 2], [side * 9.5, 2.5, z], { pal: SPIDER, base: 'd', seed: 130 + i }, sw));
  });
  return out;
}

const spider: VoxelModel = {
  parts: [
    ...spiderLegs(1),
    ...spiderLegs(-1),
    box('abdomen', [9, 7, 9], [0, 6.5, -6.5], {
      pal: SPIDER, base: 'aabc', weights: [5, 3, 2, 1], seed: 141,
      top: (g) => {
        g.rect(2, 2, 2, 2, 'o').rect(5, 3, 2, 2, 'o').rect(3, 6, 2, 2, 'o');
      },
      back: (g) => g.rect(3, 2, 3, 3, 'o'),
    }),
    box('head', [7, 6, 6], [0, 6, 0], {
      pal: SPIDER, base: 'abc', weights: [5, 2, 2], seed: 142,
      front: (g) => {
        // two big friendly eyes + two small ones
        g.rect(1, 1, 2, 3, 'e').rect(4, 1, 2, 3, 'e');
        g.rect(2, 2, 1, 2, 'k').rect(4, 2, 1, 2, 'k');
        g.px(3, 0, 'l').px(4, 0, 'l');
        g.px(0, 3, 'k').px(6, 3, 'k');
        g.px(2, 5, 'm').px(3, 5, 'm').px(4, 5, 'm');
      },
    }),
  ],
};

// ───────────── zombie ─────────────
const ZOMBIE = {
  a: '#8fcf7a', b: '#7bbd68', c: '#a5e090', d: '#5e9a4f', h: '#4a7a3f', k: '#23303a', e: '#ffffff', m: '#2f4a2a', t: '#eee1b8',
  s: '#3fa7a0', u: '#35918b', v: '#53bdb5', j: '#4a5aa0', i: '#3b4a88', p: '#ffb0a0',
};

const zombie: VoxelModel = {
  parts: [
    ...pair('leg', [4, 12, 4], [2, 6, 0], { pal: ZOMBIE, base: 'jji', weights: [4, 4, 1], seed: 151, front: (g) => g.rect(0, 11, 4, 1, 'i') }, 25),
    box('body', [8, 12, 4], [0, 18, 0], {
      pal: ZOMBIE, base: 'ssu', weights: [5, 4, 1], seed: 152,
      front: (g) => {
        g.rect(1, 4, 3, 3, 'v');
        g.rect(2, 5, 1, 1, 'u');
        g.rect(0, 11, 8, 1, 'u');
        g.px(5, 8, 'u').px(6, 8, 'u').px(6, 9, 'u');
      },
    }),
    // arms stretched forward, like a sleepwalker
    ...pair('arm', [4, 4, 8], [6, 21, 4], { pal: ZOMBIE, base: 's', seed: 153, front: (g) => g.rect(0, 0, 4, 4, 'a'), side: (g) => g.rect(5, 0, 3, 4, 'a') }, -10),
    box('head', [8, 8, 8], [0, 28, 0], {
      pal: ZOMBIE, base: 'aab', weights: [5, 3, 2], seed: 154,
      front: (g) => {
        g.rect(1, 3, 2, 2, 'e').rect(5, 3, 2, 2, 'e');
        g.px(2, 4, 'k').px(6, 4, 'k');
        g.rect(1, 2, 2, 1, 'h').rect(5, 2, 2, 1, 'h');
        // bandage patch + goofy grin with a missing tooth
        g.rect(5, 5, 2, 1, 't').px(6, 5, 'd');
        g.rect(2, 6, 4, 1, 'm').px(3, 6, 'e').px(5, 6, 'e').px(2, 5, 'm').px(5, 5, 'm');
        g.px(0, 5, 'p').px(7, 6, 'p');
      },
      top: (g) => {
        g.rect(0, 0, 8, 3, 'h').px(2, 3, 'h').px(5, 3, 'h').px(3, 4, 'h');
      },
      back: (g) => g.rect(0, 0, 8, 3, 'h'),
    }),
  ],
};

// ───────────── ghost ─────────────
const GHOST = { a: '#f4f6ff', b: '#dfe4f5', c: '#ffffff', d: '#b8c0dc', k: '#2b2b45', e: '#ffffff', p: '#ffb3c8', o: '#4a3a6a' };

const ghost: VoxelModel = {
  parts: [
    box('body', [10, 12, 8], [0, 10, 0], {
      pal: GHOST, base: 'aaab', weights: [5, 4, 2, 2], seed: 161,
      front: (g) => {
        g.rect(2, 3, 2, 3, 'k').rect(6, 3, 2, 3, 'k');
        g.px(2, 3, 'e').px(6, 3, 'e');
        g.rect(1, 6, 2, 1, 'p').rect(7, 6, 2, 1, 'p');
        g.rect(4, 7, 2, 2, 'o').px(4, 7, 'k').px(5, 7, 'k');
      },
      top: (g) => g.rect(3, 3, 4, 2, 'c'),
    }, 0),
    box('tuft-l', [3, 4, 8], [-3.5, 2, 0], { pal: GHOST, base: 'ab', seed: 162 }),
    box('tuft-m', [4, 2, 8], [0, 3, 0], { pal: GHOST, base: 'ab', seed: 163 }),
    box('tuft-r', [3, 4, 8], [3.5, 2, 0], { pal: GHOST, base: 'ab', seed: 164 }),
    ...pair('arm', [2, 5, 3], [6, 11, 0], { pal: GHOST, base: 'ab', seed: 165 }, -35),
  ],
};
// ghosts float a little above the ground
for (const p of ghost.parts) p.pos = [p.pos[0], p.pos[1] + 2, p.pos[2]];

// ───────────── golem ─────────────
const GOLEM = {
  a: '#9a9a96', b: '#8a8a86', c: '#aaaaa5', d: '#6f6f6b', m: '#5e9a46', n: '#4a7e38', y: '#ffcc4d', k: '#2b2b30',
  f: '#ff7a98', g: '#3f8a2d', w: '#fff3b0',
};

const golem: VoxelModel = {
  parts: [
    ...pair('leg', [4, 6, 4], [3, 3, 0], { pal: GOLEM, base: 'abd', weights: [4, 3, 1], seed: 171 }, 20),
    box('body', [10, 9, 6], [0, 10.5, 0], {
      pal: GOLEM, base: 'abcd', weights: [4, 4, 3, 1], seed: 172,
      front: (g) => {
        g.rect(0, 0, 3, 2, 'm').rect(0, 2, 1, 2, 'n').rect(6, 6, 4, 3, 'm').rect(8, 5, 2, 1, 'n').px(7, 8, 'n');
        g.rect(4, 3, 2, 2, 'y').px(4, 3, 'w');
      },
      top: (g) => g.rect(0, 0, 4, 3, 'm'),
    }),
    ...pair('arm', [3, 12, 3], [6.5, 9.5, 0], {
      pal: GOLEM, base: 'abcd', weights: [4, 4, 3, 1], seed: 173,
      front: (g) => g.rect(0, 0, 3, 2, 'm').rect(0, 10, 3, 2, 'd'),
      side: (g) => g.rect(0, 0, 3, 2, 'm').rect(0, 10, 3, 2, 'd'),
    }, -15),
    box('head', [6, 6, 6], [0, 18, 0], {
      pal: GOLEM, base: 'abcd', weights: [4, 4, 3, 1], seed: 174,
      front: (g) => {
        g.rect(1, 2, 2, 2, 'y').rect(4, 2, 2, 2, 'y');
        g.px(2, 3, 'k').px(5, 3, 'k');
        g.rect(1, 1, 2, 1, 'd').rect(4, 1, 2, 1, 'd');
        g.px(2, 5, 'k').px(3, 5, 'k').px(4, 5, 'k').px(1, 4, 'k').px(5, 4, 'k');
        g.rect(1, 4, 1, 1, 'a');
      },
      top: (g) => g.rect(0, 0, 3, 2, 'm'),
    }),
    // a little flower growing on its head
    box('stem', [1, 3, 1], [-1.5, 22.5, 0], { pal: GOLEM, base: 'g', seed: 175 }),
    box('bloom', [3, 1, 3], [-1.5, 24.5, 0], { pal: GOLEM, base: 'f', seed: 176, top: (g) => g.px(1, 1, 'y'), front: (g) => g.px(1, 0, 'y') }),
  ],
};

export const MOBS: Record<MobKind, VoxelModel> = { slime, skeleton, spider, zombie, ghost, golem };

// ───────────── village shopkeeper ─────────────
const VIL = {
  a: '#e0b48a', b: '#cf9f74', c: '#eec9a4', d: '#9b6a45', k: '#2b2b35', e: '#ffffff', w: '#5c3a21',
  g: '#4f7f3a', h: '#3f6a2f', i: '#63963f', y: '#e8b83a', z: '#c99a2a', s: '#e8d27a', t: '#f4e6a0', r: '#d9453b', n: '#c89a68',
};

export const VILLAGER: VoxelModel = {
  parts: [
    ...pair('leg', [4, 6, 4], [2, 3, 0], { pal: VIL, base: 'h', seed: 181 }, 15),
    box('robe', [8, 12, 6], [0, 12, 0], {
      pal: VIL, base: 'ggi', weights: [5, 3, 1], seed: 182,
      front: (g) => {
        g.rect(0, 5, 8, 2, 'y').rect(3, 5, 2, 2, 'z');
        g.rect(0, 11, 8, 1, 'h');
      },
      back: (g) => g.rect(0, 5, 8, 2, 'y'),
    }),
    // folded arms across the front
    box('arms', [10, 4, 4], [0, 14, 3.5], {
      pal: VIL, base: 'g', seed: 183,
      front: (g) => g.rect(0, 0, 10, 1, 'i').rect(2, 2, 6, 2, 'a').rect(2, 2, 6, 1, 'c'),
      top: (g) => g.rect(0, 0, 10, 4, 'g'),
    }),
    box('head', [8, 10, 8], [0, 23, 0], {
      pal: VIL, base: 'aab', weights: [5, 3, 1], seed: 184,
      front: (g) => {
        // bushy single brow, kind eyes
        g.rect(1, 3, 6, 1, 'w');
        g.rect(1, 4, 2, 2, 'e').rect(5, 4, 2, 2, 'e');
        g.px(2, 5, 'k').px(5, 5, 'k');
        g.rect(2, 8, 4, 1, 'w');
        g.px(3, 7, 'd').px(4, 7, 'd');
      },
      top: (g) => g.rect(0, 0, 8, 8, 's'),
    }),
    box('nose', [2, 4, 2], [0, 22, 5], { pal: VIL, base: 'ab', seed: 185, front: (g) => g.rect(0, 3, 2, 1, 'd') }),
    // straw hat
    box('hat-brim', [12, 1, 12], [0, 28.5, 0], { pal: VIL, base: 'stn', weights: [4, 3, 1], seed: 186 }),
    box('hat-top', [8, 3, 8], [0, 30.5, 0], { pal: VIL, base: 'sst', weights: [4, 2, 2], seed: 187, front: (g) => g.rect(0, 2, 8, 1, 'r'), side: (g) => g.rect(0, 2, 8, 1, 'r'), back: (g) => g.rect(0, 2, 8, 1, 'r') }),
  ],
};
