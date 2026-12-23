/**
 * 16×16 block textures. Every pattern is generated deterministically (seeded
 * noise + hand-placed features) so the world looks identical on every phone.
 * Warm, limited palettes; ore speckles; no text.
 */
import type { BlockId, MathBlockId } from '../core/types';
import type { BlockArt, Pattern } from './types';
import { Grid, pick, rng } from './kit';

type Pal = Record<string, string>;

const S = 16;

/** One texture from a seed, a palette and a draw function. */
function tex(seed: number, pal: Pal, draw: (g: Grid, r: () => number) => void, fill = '.'): Pattern {
  const g = new Grid(S, S, fill);
  draw(g, rng(seed));
  return g.pattern(pal);
}

/** All six faces identical. */
function same(p: Pattern, extra: Partial<BlockArt> = {}): BlockArt {
  return { top: p, side: p, bottom: p, ...extra };
}

// ───────────────────────── basic materials ─────────────────────────

const STONE_PAL: Pal = { a: '#8e8c88', b: '#7f7d79', c: '#9d9b96', d: '#6d6b68' };
function stoneGrid(g: Grid, r: () => number): void {
  g.noise(r, 'abcd', [5, 4, 3, 1]);
  // a few small cracks / dark flecks
  for (let i = 0; i < 5; i++) {
    const x = 1 + Math.floor(r() * 13);
    const y = 1 + Math.floor(r() * 14);
    g.px(x, y, 'd').px(x + 1, y, 'd');
  }
}
const stone = tex(11, STONE_PAL, stoneGrid);

const DIRT_PAL: Pal = { a: '#8a5d3a', b: '#7a5030', c: '#946741', d: '#6a4528', p: '#b08a62' };
function dirtGrid(g: Grid, r: () => number): void {
  g.noise(r, 'abcd', [5, 4, 3, 2]);
  g.speckle(r, 'p', 6);
  g.speckle(r, 'd', 5);
}
const dirt = tex(12, DIRT_PAL, dirtGrid);

const GRASS_PAL: Pal = { ...DIRT_PAL, g: '#68b53b', h: '#7ccb4a', i: '#559e2f', j: '#468a28' };
const grassTop = tex(13, GRASS_PAL, (g, r) => {
  g.noise(r, 'ghi', [4, 3, 3]);
  g.speckle(r, 'j', 8);
  g.speckle(r, 'h', 5);
});
const grassSide = tex(14, GRASS_PAL, (g, r) => {
  dirtGrid(g, r);
  for (let x = 0; x < S; x++) {
    const depth = 3 + (r() < 0.5 ? 1 : 0) + (r() < 0.2 ? 1 : 0);
    for (let y = 0; y < depth; y++) g.px(x, y, pick(r, 'ghi', [4, 3, 3]));
    g.px(x, depth - 1, r() < 0.6 ? 'j' : 'i');
    if (r() < 0.25) g.px(x, depth, 'i');
  }
});

const WOOD_PAL: Pal = { a: '#b98349', b: '#a87340', c: '#c99559', d: '#8a5c30', k: '#5e4023', e: '#ddb274' };
const woodTop = tex(15, WOOD_PAL, (g) => {
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
      const ring = Math.floor(d);
      let c: string;
      if (d >= 6.5) c = 'k';
      else if (d < 1.5) c = 'd';
      else c = ring % 2 === 0 ? 'a' : 'e';
      g.px(x, y, c);
    }
  }
  g.px(7, 7, 'k').px(8, 8, 'd');
  // faint radial cracks
  g.px(3, 7, 'b').px(12, 8, 'b').px(8, 3, 'b').px(7, 12, 'b');
});
const woodSide = tex(16, WOOD_PAL, (g, r) => {
  for (let x = 0; x < S; x++) {
    const col = x % 5 === 0 ? 'k' : x % 5 === 3 ? 'd' : pick(r, 'abc', [3, 3, 2]);
    for (let y = 0; y < S; y++) g.px(x, y, r() < 0.12 ? pick(r, 'abdc') : col);
  }
  // knots
  g.px(9, 4, 'k').px(10, 4, 'k').px(9, 5, 'd').px(10, 5, 'k');
  g.px(3, 11, 'd').px(3, 12, 'k');
});

const PLANK_PAL: Pal = { a: '#c8955a', b: '#bb8650', c: '#d3a269', d: '#a8733f', s: '#7d5530', g: '#b07a45', n: '#5e4023' };
const planks = tex(17, PLANK_PAL, (g, r) => {
  const seams = [11, 4, 13, 7];
  for (let b = 0; b < 4; b++) {
    const base = 'abca'[b]!;
    for (let y = b * 4; y < b * 4 + 4; y++) for (let x = 0; x < S; x++) g.px(x, y, r() < 0.15 ? 'g' : base);
    // grain dashes
    for (let k = 0; k < 2; k++) {
      const gx = Math.floor(r() * 11);
      g.rect(gx, b * 4 + 1 + Math.floor(r() * 2), 3, 1, 'd');
    }
    g.rect(0, b * 4 + 3, S, 1, 's');
    const sx = seams[b]!;
    g.rect(sx, b * 4, 1, 3, 's');
    g.px(sx - 2, b * 4 + 1, 'n').px(sx + 2, b * 4 + 1, 'n');
  }
});

const LEAF_PAL: Pal = { a: '#4e9a35', b: '#3f8a2d', c: '#62b043', d: '#2f6f24', e: '#74c455' };
function leaves(seed: number, light: boolean): Pattern {
  return tex(seed, LEAF_PAL, (g, r) => {
    g.noise(r, light ? 'acbe' : 'abcd', [4, 3, 3, 2]);
    // transparent gaps, in small clusters so the canopy looks fluffy
    for (let i = 0; i < 9; i++) {
      const x = Math.floor(r() * S);
      const y = Math.floor(r() * S);
      g.px(x, y, '.');
      if (r() < 0.45) g.px(x + 1, y, '.');
    }
    // dark pixels under gaps give depth
    for (let y = 1; y < S; y++) for (let x = 0; x < S; x++) if (g.get(x, y - 1) === '.' && g.get(x, y) !== '.' && r() < 0.8) g.px(x, y, 'd');
  });
}
const leafSide = leaves(18, false);
const leafTop = leaves(19, true);

const SAND_PAL: Pal = { a: '#e8d28f', b: '#dcc57e', c: '#f0dda0', d: '#cdb56f', e: '#bda35e' };
const sand = tex(20, SAND_PAL, (g, r) => {
  g.noise(r, 'abcd', [4, 4, 3, 2]);
  g.speckle(r, 'e', 7);
});

const SANDSTONE_PAL: Pal = { ...SAND_PAL, l: '#f2e2aa', m: '#d6bd78', n: '#b9a05a' };
const sandstoneSide = tex(21, SANDSTONE_PAL, (g, r) => {
  for (let y = 0; y < S; y++) {
    const band = y % 6;
    for (let x = 0; x < S; x++) {
      let c = pick(r, 'aab', [3, 2, 1]);
      if (band === 0) c = pick(r, 'lca', [2, 2, 1]);
      if (band === 5) c = pick(r, 'mdn', [3, 3, 1]);
      g.px(x, y, c);
    }
  }
});
const sandstoneTop = tex(22, SANDSTONE_PAL, (g, r) => {
  g.noise(r, 'abcl', [4, 3, 2, 2]);
  g.frame(0, 0, S, S, 'm');
});

const CACTUS_PAL: Pal = { a: '#4f8f3a', b: '#437d31', c: '#62a64a', d: '#356a28', s: '#f1e3a3' };
const cactusSide = tex(23, CACTUS_PAL, (g, r) => {
  for (let x = 0; x < S; x++) {
    const col = x === 0 || x === 15 ? 'd' : x % 4 === 2 ? 'b' : x % 4 === 0 ? 'c' : 'a';
    for (let y = 0; y < S; y++) g.px(x, y, col);
  }
  for (let y = 2; y < S; y += 5) {
    g.px(2, y, 's').px(6, y + 2, 's').px(10, y, 's').px(14, y + 2, 's');
  }
  g.speckle(r, 'd', 5);
});
const cactusTop = tex(24, CACTUS_PAL, (g, r) => {
  g.noise(r, 'aac', [4, 3, 2]);
  g.frame(0, 0, S, S, 'd').frame(1, 1, 14, 14, 'b');
  g.rect(6, 6, 4, 4, 'c').px(7, 7, 's').px(8, 8, 's');
});

const SNOW_PAL: Pal = { a: '#f4f8fb', b: '#e9f0f6', c: '#dbe7f0', d: '#ffffff', e: '#c8d9e8' };
const snow = tex(25, SNOW_PAL, (g, r) => {
  g.noise(r, 'abdc', [4, 3, 3, 1]);
  g.speckle(r, 'e', 4);
});

const ICE_PAL: Pal = { a: '#bfe6f5', b: '#a9d9ee', c: '#d6f1fb', d: '#8fc9e2', w: '#f4fcff' };
const ice = tex(26, ICE_PAL, (g, r) => {
  g.noise(r, 'abc', [4, 4, 3]);
  for (let i = 0; i < S; i++) {
    for (let y = 0; y < S; y++) {
      const x = i;
      const diag = (x + y) % 11;
      if (diag === 3 && r() < 0.8) g.px(x, y, 'w');
      if (diag === 4 && r() < 0.5) g.px(x, y, 'c');
      if ((x - y + 16) % 13 === 5 && r() < 0.5) g.px(x, y, 'd');
    }
  }
});

const GLASS_PAL: Pal = { e: '#e2f5fa', f: '#9ed3e6', g: '#ffffff' };
const glass = tex(27, GLASS_PAL, (g) => {
  g.frame(0, 0, S, S, 'e');
  g.px(1, 1, 'f').px(14, 1, 'f').px(1, 14, 'f').px(14, 14, 'f');
  g.rect(3, 3, 1, 1, 'g').rect(4, 4, 1, 1, 'g').rect(5, 5, 1, 1, 'g');
  g.rect(3, 6, 1, 1, 'g').rect(4, 7, 1, 1, 'g');
  g.rect(11, 11, 1, 1, 'g').rect(12, 12, 1, 1, 'g');
});

const BRICK_PAL: Pal = { r: '#b4513c', s: '#a14532', t: '#c8654b', m: '#d6c9b2', d: '#7f3526' };
const brick = tex(28, BRICK_PAL, (g, r) => {
  g.rect(0, 0, S, S, 'm');
  for (let row = 0; row < 4; row++) {
    const y = row * 4;
    const off = row % 2 === 0 ? 0 : 4;
    for (let bx = -8; bx < S; bx += 8) {
      const x0 = bx + off;
      for (let y2 = y; y2 < y + 3; y2++) {
        for (let x = x0 + 1; x < x0 + 8; x++) {
          if (x < 0 || x >= S) continue;
          g.px(x, y2, y2 === y ? 't' : y2 === y + 2 ? 's' : pick(r, 'rrs', [3, 3, 1]));
        }
      }
    }
    // mortar wraps horizontally at row end (4th px row stays mortar)
  }
  g.speckle(r, 'd', 4, (c) => c === 's' || c === 'r');
});

// ───────────────────────── ores ─────────────────────────

const CLUSTERS: Array<[number, number, string[]]> = [
  [1, 1, ['ooo', 'ooo', '.o.']],
  [9, 0, ['.ooo', 'oooo', 'ooo.']],
  [4, 6, ['oooo', 'oooo', '.oo.']],
  [11, 7, ['ooo', 'ooo', '.oo']],
  [1, 10, ['ooo.', 'oooo', '.ooo']],
  [8, 12, ['ooo', '.oo']],
];

/** Ore host rock: deeper than plain stone so the big bright clusters pop (also at night) and read as "something here". */
const ORE_ROCK: Pal = { a: '#6e6c69', b: '#615f5c', c: '#797773', d: '#4c4a45' };

/** Hand-placed glint pixels, each sits on a cluster pixel (see CLUSTERS). */
const GLINTS: Array<[number, number]> = [[2, 2], [10, 1], [12, 1], [5, 7], [6, 8], [12, 8], [2, 11], [9, 12]];

export interface OreColors {
  main: string;
  hi: string;
  lo: string;
  /** Glint colour: bright, ore-tinted, never the glow-stone yellow-white. */
  spark: string;
}

function stampClusters(g: Grid): void {
  for (const [cx, cy, art] of CLUSTERS) {
    art.forEach((line, j) => {
      [...line].forEach((ch, i) => {
        if (ch !== 'o') return;
        const upLeft = art[j - 1]?.[i] === 'o' || line[i - 1] === 'o';
        const downRight = art[j + 1]?.[i] === 'o' || line[i + 1] === 'o';
        g.px(cx + i, cy + j, !upLeft ? 'h' : !downRight ? 'l' : 'o');
      });
    });
  }
  for (const [x, y] of GLINTS) g.px(x, y, 'w');
}

function orePal(c: OreColors): Pal {
  return { ...ORE_ROCK, o: c.main, h: c.hi, l: c.lo, w: c.spark };
}

function ore(seed: number, c: OreColors): Pattern {
  return tex(seed, orePal(c), (g, r) => {
    stoneGrid(g, r);
    stampClusters(g);
  });
}

/**
 * The glowing part of an ore, alone on a transparent tile: the cluster and glint
 * pixels exactly as they sit in the ore texture. Use it as an additive/emissive
 * decal (night glow, pulse) so only the ore shines and the rock stays dark.
 */
function oreMask(c: OreColors): Pattern {
  return tex(0, orePal(c), (g) => stampClusters(g));
}

const ORE_COLORS = {
  'coal-ore': { main: '#2b2b2e', hi: '#5a5a60', lo: '#18181a', spark: '#c9c9f2' },
  'iron-ore': { main: '#d9a97c', hi: '#f1cfa8', lo: '#a8774f', spark: '#fff1e0' },
  'gold-ore': { main: '#f6d24a', hi: '#fff0a0', lo: '#c99a1a', spark: '#ffffff' },
  'diamond-ore': { main: '#4fdcd6', hi: '#c8fffb', lo: '#259ab8', spark: '#ffffff' },
} satisfies Record<string, OreColors>;

export type OreBlockId = keyof typeof ORE_COLORS;

export const ORE_BLOCKS: OreBlockId[] = ['coal-ore', 'iron-ore', 'gold-ore', 'diamond-ore'];

/** Emissive mask per ore block (see oreMask): 16×16, transparent except the glowing pixels. */
export const ORE_GLOW: Record<OreBlockId, Pattern> = {
  'coal-ore': oreMask(ORE_COLORS['coal-ore']),
  'iron-ore': oreMask(ORE_COLORS['iron-ore']),
  'gold-ore': oreMask(ORE_COLORS['gold-ore']),
  'diamond-ore': oreMask(ORE_COLORS['diamond-ore']),
};

/** Halo tint per ore (CSS colour) for sparkle particles and the pulsing decal. */
export const ORE_TINT: Record<OreBlockId, string> = {
  'coal-ore': '#b9b9ff',
  'iron-ore': '#ffd7b0',
  'gold-ore': '#ffe066',
  'diamond-ore': '#7ffcf4',
};

// ───────────────────────── metal / gem blocks ─────────────────────────

function treasure(seed: number, base: string, light: string, dark: string, deep: string, shine: string, gem: boolean): Pattern {
  const pal: Pal = { a: base, l: light, d: dark, e: deep, w: shine };
  return tex(seed, pal, (g, r) => {
    g.rect(0, 0, S, S, 'a');
    g.noise(r, 'aaal', [6, 6, 2, 0]);
    g.rect(1, 1, 14, 14, 'a');
    for (let y = 1; y < 15; y++) for (let x = 1; x < 15; x++) if (r() < 0.2) g.px(x, y, 'l');
    // bevel
    g.frame(0, 0, S, S, 'e');
    g.rect(1, 1, 14, 1, 'l').rect(1, 1, 1, 14, 'l');
    g.rect(2, 14, 13, 1, 'd').rect(14, 2, 1, 13, 'd');
    if (gem) {
      for (let y = 0; y < S; y++) {
        for (let x = 0; x < S; x++) {
          const d = Math.abs(x - 7.5) + Math.abs(y - 7.5);
          if (d < 6) g.px(x, y, d < 2 ? 'w' : x + y < 15 ? 'l' : 'd');
          if (d >= 5.5 && d < 6) g.px(x, y, 'e');
        }
      }
      g.px(6, 6, 'w').px(7, 5, 'w');
    } else {
      // rivets and a diagonal shine
      for (const [x, y] of [[3, 3], [12, 3], [3, 12], [12, 12]] as const) g.px(x, y, 'e');
      for (let i = 0; i < 6; i++) g.px(4 + i, 9 - i, 'w').px(5 + i, 9 - i, 'l');
    }
  });
}

// ───────────────────────── fire & glow ─────────────────────────

const lavaRock = tex(41, { a: '#3b2622', b: '#2e1d1a', c: '#4b312b', o: '#ff7a1c', y: '#ffc83d' }, (g, r) => {
  g.noise(r, 'abc', [4, 3, 3]);
  const starts: Array<[number, number]> = [[3, 0], [10, 0], [0, 7], [12, 15], [15, 9]];
  for (const [sx, sy] of starts) {
    let x = sx;
    let y = sy;
    for (let i = 0; i < 12; i++) {
      g.px(x, y, r() < 0.4 ? 'y' : 'o');
      if (r() < 0.35) g.px(x + 1, y, 'o');
      const m = r();
      if (sy === 7 && sx === 0) {
        x += 1;
        y += m < 0.4 ? -1 : m < 0.7 ? 0 : 1;
      } else {
        y += sy === 15 ? -1 : 1;
        x += m < 0.33 ? -1 : m < 0.66 ? 0 : 1;
      }
      if (x < 0 || x > 15 || y < 0 || y > 15) break;
    }
  }
});

const glowStone = tex(42, { a: '#f5c04a', b: '#e0a233', c: '#ffe08a', w: '#fff6c8', d: '#c47f22' }, (g, r) => {
  const seeds: Array<[number, number, string]> = [];
  for (let i = 0; i < 8; i++) seeds.push([Math.floor(r() * S), Math.floor(r() * S), 'abca'[i % 4]!]);
  const owner = (x: number, y: number): number => {
    let best = 0;
    let bd = 1e9;
    seeds.forEach(([sx, sy], idx) => {
      for (const ox of [-S, 0, S]) {
        for (const oy of [-S, 0, S]) {
          const d = (x - sx - ox) ** 2 + (y - sy - oy) ** 2;
          if (d < bd) {
            bd = d;
            best = idx;
          }
        }
      }
    });
    return best;
  };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) g.px(x, y, seeds[owner(x, y)]![2]);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      if (owner(x, y) !== owner(Math.min(S - 1, x + 1), y) || owner(x, y) !== owner(x, Math.min(S - 1, y + 1))) {
        if (r() < 0.7) g.px(x, y, 'd');
      }
    }
  }
  g.speckle(r, 'w', 7);
});

// ───────────────────────── wool ─────────────────────────

function wool(seed: number, a: string, b: string, c: string): Pattern {
  return tex(seed, { a, b, c }, (g, r) => {
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const v = ((x + (y % 4 < 2 ? 0 : 2)) % 4) < 2;
        g.px(x, y, r() < 0.12 ? 'c' : v ? 'a' : 'b');
      }
    }
  });
}

// ───────────────────────── plants & lights (cross blocks) ─────────────────────────

const flowerPat = tex(51, { s: '#3f8a2d', l: '#62b043', p: '#e8456b', q: '#ff7a98', y: '#ffd23f', w: '#ffffff' }, (g) => {
  g.stamp(4, 1, ['...pp...', '.ppqqpp.', 'ppqyyqpp', 'ppqyyqpp', '.ppqqpp.', '...pp...']);
  g.rect(7, 7, 2, 9, 's');
  g.px(7, 9, 'l').px(7, 11, 'l');
  g.stamp(4, 10, ['ll', '.l'], {}).px(5, 11, 's');
  g.stamp(9, 12, ['.ll', 'll.'], {});
  g.px(6, 3, 'w');
});

const torchPat = tex(52, { b: '#8a5d3a', d: '#6b4a2c', k: '#3a2c22', y: '#ffd23f', o: '#ff8a1f', w: '#fff3b0' }, (g) => {
  g.rect(7, 7, 2, 9, 'b');
  g.rect(8, 7, 1, 9, 'd');
  g.rect(7, 6, 2, 1, 'k');
  g.stamp(5, 0, ['..yy..', '.yooy.', '.yoyy.', '.ywwy.', '..yy..'].map((l) => l), {});
  g.px(7, 1, 'o').px(8, 1, 'o');
  g.rect(7, 2, 2, 3, 'o');
  g.rect(7, 3, 2, 2, 'y').px(7, 3, 'w');
  g.px(7, 5, 'y').px(8, 5, 'o');
});

// ───────────────────────── furniture ─────────────────────────

const DOOR_PAL: Pal = { a: '#a8733f', b: '#98653a', c: '#bb8650', d: '#6b4a2c', e: '#7d5530', g: '#f2c94c', w: '#bfe6f5' };
const doorSide = tex(61, DOOR_PAL, (g, r) => {
  g.noise(r, 'abc', [4, 3, 2]);
  g.frame(0, 0, S, S, 'd');
  g.frame(2, 2, 12, 5, 'e').frame(2, 9, 12, 5, 'e');
  g.rect(3, 3, 10, 3, 'w'); // window panes
  g.rect(7, 3, 2, 3, 'e');
  g.rect(3, 10, 10, 3, 'c');
  g.px(12, 8, 'g').px(12, 7, 'g').px(11, 8, 'g');
});
const doorEdge = tex(62, DOOR_PAL, (g, r) => {
  g.noise(r, 'abc', [4, 3, 2]);
  g.frame(0, 0, S, S, 'd');
});

const BED_PAL: Pal = { r: '#c8412f', s: '#b0372a', t: '#de5a45', w: '#f4efe4', x: '#d8d0bf', a: '#a8733f', d: '#6b4a2c', c: '#c8955a' };
const bedTop = tex(63, BED_PAL, (g, r) => {
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) g.px(x, y, ((x >> 2) + (y >> 2)) % 2 ? 'r' : 's');
  g.rect(1, 1, 14, 5, 'w').rect(1, 5, 14, 1, 'x').frame(1, 1, 14, 5, 'x');
  g.rect(2, 2, 12, 2, 'w');
  g.rect(0, 7, S, 1, 't');
  g.speckle(r, 't', 6, (c) => c === 'r');
});
const bedSide = tex(64, BED_PAL, (g, r) => {
  g.noise(r, 'rrst', [5, 3, 2]);
  g.rect(0, 0, S, 1, 't');
  g.rect(0, 9, S, 1, 's');
  g.rect(0, 10, S, 6, 'a');
  g.rect(0, 10, S, 1, 'c');
  g.rect(0, 15, S, 1, 'd');
  g.rect(0, 10, 2, 6, 'd').rect(14, 10, 2, 6, 'd');
});

const CHEST_PAL: Pal = { a: '#b07a45', b: '#9e6a38', c: '#c28a52', d: '#6b4a2c', k: '#4a3822', g: '#f2c94c', m: '#8a8d96' };
const chestTop = tex(65, CHEST_PAL, (g, r) => {
  g.noise(r, 'abc', [4, 3, 2]);
  g.frame(0, 0, S, S, 'k');
  g.rect(1, 1, 14, 1, 'c').rect(1, 1, 1, 14, 'c');
  g.rect(6, 0, 4, S, 'd').rect(7, 0, 2, S, 'm');
});
const chestSide = tex(66, CHEST_PAL, (g, r) => {
  g.noise(r, 'abc', [4, 3, 2]);
  g.frame(0, 0, S, S, 'k');
  g.rect(1, 1, 14, 1, 'c');
  g.rect(0, 6, S, 2, 'k');
  g.rect(1, 8, 14, 1, 'b');
  g.rect(6, 5, 4, 5, 'm').rect(7, 6, 2, 3, 'g').px(8, 7, 'k');
  g.rect(2, 0, 2, S, 'd');
  g.rect(12, 0, 2, S, 'd');
  g.rect(2, 6, 2, 2, 'k').rect(12, 6, 2, 2, 'k');
});

const LANTERN_PAL: Pal = { k: '#3a3a3f', m: '#55555c', y: '#ffd45a', w: '#fff3b0', o: '#f2a33a' };
const lanternSide = tex(67, LANTERN_PAL, (g) => {
  g.rect(0, 0, S, 16, 'o');
  g.rect(2, 2, 12, 12, 'y');
  g.rect(5, 4, 6, 8, 'w');
  g.rect(0, 0, S, 3, 'k').rect(0, 13, S, 3, 'k');
  g.rect(1, 1, 14, 1, 'm').rect(1, 14, 14, 1, 'm');
  g.rect(0, 3, 2, 10, 'k').rect(14, 3, 2, 10, 'k');
  g.rect(7, 3, 2, 10, 'o');
});
const lanternTop = tex(68, LANTERN_PAL, (g) => {
  g.rect(0, 0, S, S, 'k').frame(1, 1, 14, 14, 'm');
  g.rect(5, 5, 6, 6, 'o').rect(6, 6, 4, 4, 'y').rect(7, 7, 2, 2, 'w');
});

const FENCE_PAL: Pal = { a: '#b98349', b: '#a87340', c: '#c99559', d: '#8a5c30' };
const fenceSide = tex(69, FENCE_PAL, (g, r) => {
  for (const x0 of [2, 10]) {
    g.rect(x0, 0, 4, S, 'a').rect(x0, 0, 1, S, 'c').rect(x0 + 3, 0, 1, S, 'd');
    g.speckle(r, 'b', 0);
  }
  g.rect(6, 3, 4, 3, 'b').rect(6, 3, 4, 1, 'c').rect(6, 5, 4, 1, 'd');
  g.rect(6, 10, 4, 3, 'b').rect(6, 10, 4, 1, 'c').rect(6, 12, 4, 1, 'd');
  g.rect(0, 0, 0, 0, 'a');
  // posts' caps
  g.rect(2, 0, 4, 1, 'c').rect(10, 0, 4, 1, 'c');
});
const fenceTop = tex(70, FENCE_PAL, (g) => {
  g.rect(2, 2, 4, 4, 'c').rect(10, 2, 4, 4, 'c').rect(2, 10, 4, 4, 'c').rect(10, 10, 4, 4, 'c');
  g.rect(3, 3, 2, 2, 'a').rect(11, 3, 2, 2, 'a').rect(3, 11, 2, 2, 'a').rect(11, 11, 2, 2, 'a');
});

const SHELF_PAL: Pal = { ...PLANK_PAL, R: '#c8412f', B: '#3f6fb5', G: '#4e9a35', Y: '#e8b83a', P: '#8a4fb0', O: '#e0762e', k: '#3a2c22' };
const bookshelfSide = tex(71, SHELF_PAL, (g, r) => {
  g.rect(0, 0, S, S, 'a');
  g.noise(r, 'abca', [3, 3, 2, 2]);
  for (const [y0, y1] of [[2, 7], [9, 14]] as const) {
    g.rect(1, y0, 14, y1 - y0, 'k');
    let x = 1;
    while (x < 15) {
      const w = r() < 0.3 ? 3 : 2;
      const col = pick(r, 'RBGYPO');
      const top = y0 + (r() < 0.4 ? 1 : 0);
      g.rect(x, top, Math.min(w, 15 - x), y1 - top, col);
      g.px(x, top, 'k');
      if (w > 2 && x + 1 < 15) g.px(x + 1, top + 1, 'a');
      x += w;
    }
  }
  g.rect(0, 0, S, 2, 'd').rect(0, 7, S, 2, 'd').rect(0, 14, S, 2, 'd');
  g.rect(0, 0, S, 1, 'a').rect(0, 7, S, 1, 'a').rect(0, 14, S, 1, 'a');
});

const CRAFT_PAL: Pal = { a: '#c8955a', b: '#bb8650', c: '#d3a269', d: '#a8733f', s: '#7d5530', k: '#5e4023', m: '#9a9ca5', r: '#c8412f', u: '#3f6fb5' };
const craftTop = tex(72, CRAFT_PAL, (g, r) => {
  g.noise(r, 'abc', [4, 3, 3]);
  g.frame(0, 0, S, S, 'k');
  g.frame(1, 1, 14, 14, 'd');
  g.rect(5, 2, 1, 12, 's').rect(10, 2, 1, 12, 's').rect(2, 5, 12, 1, 's').rect(2, 10, 12, 1, 's');
  g.rect(2, 2, 3, 3, 'c').rect(11, 11, 3, 3, 'c');
  g.px(3, 3, 'm').px(12, 3, 'r').px(3, 12, 'u');
});
const craftSide = tex(73, CRAFT_PAL, (g, r) => {
  g.noise(r, 'abc', [4, 3, 3]);
  g.rect(0, 0, S, 2, 'd').rect(0, 0, S, 1, 'k');
  g.rect(0, 14, S, 2, 'd').rect(0, 15, S, 1, 'k');
  // saw and hammer silhouettes on the wall
  g.rect(2, 4, 5, 2, 'm').px(2, 6, 'm').px(4, 6, 'm').px(6, 6, 'm').rect(7, 3, 2, 3, 'k');
  g.rect(10, 4, 4, 3, 'm').rect(11, 7, 2, 5, 'k');
  g.rect(3, 9, 4, 3, 'r').rect(9, 9, 3, 3, 'u');
  g.rect(0, 2, 1, 12, 'd').rect(15, 2, 1, 12, 'd');
});

// ───────────────────────── the library ─────────────────────────

function grassBlock(): BlockArt {
  return { top: grassTop, side: grassSide, bottom: dirt };
}

const WORD_BLOCK_ART: Record<Exclude<BlockId, MathBlockId>, BlockArt> = {
  grass: grassBlock(),
  dirt: same(dirt),
  stone: same(stone),
  wood: { top: woodTop, side: woodSide, bottom: woodTop },
  planks: same(planks),
  leaves: { top: leafTop, side: leafSide, bottom: leafSide, transparent: true },
  sand: same(sand),
  sandstone: { top: sandstoneTop, side: sandstoneSide, bottom: sandstoneTop },
  cactus: { top: cactusTop, side: cactusSide, bottom: cactusTop },
  snow: same(snow),
  ice: same(ice),
  glass: same(glass, { transparent: true }),
  brick: same(brick),
  'coal-ore': same(ore(31, ORE_COLORS['coal-ore'])),
  'iron-ore': same(ore(32, ORE_COLORS['iron-ore'])),
  'gold-ore': same(ore(33, ORE_COLORS['gold-ore'])),
  'diamond-ore': same(ore(34, ORE_COLORS['diamond-ore'])),
  'iron-block': same(treasure(35, '#d6d8dd', '#f0f1f4', '#a9acb4', '#7e818b', '#ffffff', false)),
  'gold-block': same(treasure(36, '#f6cf45', '#ffe98a', '#d19c1e', '#a8741a', '#fffbd0', false)),
  'diamond-block': same(treasure(37, '#52d8d4', '#9ff5f0', '#2aa3bc', '#1c7a96', '#ffffff', true)),
  'emerald-block': same(treasure(38, '#3fc46b', '#8be8a6', '#238a4c', '#176b3a', '#e8fff0', true)),
  'lava-rock': same(lavaRock, { emissive: true }),
  'glow-stone': same(glowStone, { emissive: true }),
  'wool-red': same(wool(43, '#c8412f', '#d9553f', '#a6322a')),
  'wool-blue': same(wool(44, '#3f6fb5', '#5287cc', '#2f5594')),
  'wool-yellow': same(wool(45, '#f0c53a', '#f8d95e', '#d3a21f')),
  'wool-white': same(wool(46, '#f0ebe0', '#fbf8f0', '#d9d2c2')),
  flower: same(flowerPat, { transparent: true, cross: true }),
  torch: same(torchPat, { transparent: true, cross: true, emissive: true }),
  door: { top: doorEdge, side: doorSide, bottom: doorEdge },
  bed: { top: bedTop, side: bedSide, bottom: planks },
  chest: { top: chestTop, side: chestSide, bottom: planks },
  lantern: { top: lanternTop, side: lanternSide, bottom: lanternTop, emissive: true },
  fence: { top: fenceTop, side: fenceSide, bottom: fenceTop, transparent: true },
  bookshelf: { top: planks, side: bookshelfSide, bottom: planks },
  'crafting-table': { top: craftTop, side: craftSide, bottom: planks },
};

// ───────────────────────── math island ─────────────────────────

/** The 3×5 numerals of the number stones, '#' = engraved. Shared by blocks, bosses, skins and the UI stones. */
export const DIGIT_FONT: Record<number, string[]> = {
  0: ['###', '#.#', '#.#', '#.#', '###'],
  1: ['.#.', '##.', '.#.', '.#.', '###'],
  2: ['###', '..#', '###', '#..', '###'],
  3: ['###', '..#', '###', '..#', '###'],
  4: ['#.#', '#.#', '###', '..#', '..#'],
  5: ['###', '#..', '###', '..#', '###'],
  6: ['###', '#..', '###', '#.#', '###'],
  7: ['###', '..#', '..#', '.#.', '.#.'],
  8: ['###', '#.#', '###', '#.#', '###'],
  9: ['###', '#.#', '###', '..#', '###'],
};

/**
 * Carve a numeral into a grid: `ch` is the engraved colour, `lip` (optional) the light edge
 * that makes it look cut into the stone (one pixel down-right of the groove).
 */
export function stampDigit(g: Grid, x: number, y: number, d: number, scale: number, ch: string, lip?: string): void {
  const glyph = DIGIT_FONT[d];
  if (!glyph) return;
  const on = (i: number, j: number): boolean => glyph[Math.floor(j / scale)]?.[Math.floor(i / scale)] === '#';
  const w = 3 * scale;
  const h = 5 * scale;
  if (lip) {
    for (let j = 0; j < h + 1; j++) {
      for (let i = 0; i < w + 1; i++) {
        if (!on(i, j) && on(i - 1, j - 1) && g.get(x + i, y + j) !== ch) g.px(x + i, y + j, lip);
      }
    }
  }
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (on(i, j)) g.px(x + i, y + j, ch);
}

/** Number stone: warm sandstone-grey with a bevel and a carved numeral. */
export const NUMBER_STONE_COLORS = {
  a: '#cdb890', b: '#c0aa80', c: '#dcc9a2', d: '#9c8660', engrave: '#5b4631', lip: '#ead9b4',
} as const;
const STONE_NUM_PAL: Pal = {
  a: NUMBER_STONE_COLORS.a, b: NUMBER_STONE_COLORS.b, c: NUMBER_STONE_COLORS.c, d: NUMBER_STONE_COLORS.d,
  e: NUMBER_STONE_COLORS.engrave, l: NUMBER_STONE_COLORS.lip,
};
/** Where (and how big) the numeral sits on the 16×16 stone. */
export const NUMBER_STONE_GLYPH = { x: 5, y: 3, scale: 2 } as const;

function bevel(g: Grid, light: string, dark: string): void {
  g.rect(0, 0, S, 1, light).rect(0, 0, 1, S, light).rect(0, S - 1, S, 1, dark).rect(S - 1, 0, 1, S, dark);
  g.px(0, S - 1, dark).px(S - 1, 0, light);
}

/** One number stone (digit 0–9). Anything else gives a blank stone. */
export function numberStonePattern(d: number | null): Pattern {
  return tex(60, STONE_NUM_PAL, (g, r) => {
    g.noise(r, 'aabc', [5, 4, 2, 1]);
    g.speckle(r, 'd', 5);
    bevel(g, 'c', 'd');
    if (d !== null && Number.isInteger(d) && d >= 0 && d <= 9) stampDigit(g, NUMBER_STONE_GLYPH.x, NUMBER_STONE_GLYPH.y, d, NUMBER_STONE_GLYPH.scale, 'e', 'l');
  });
}

const numberStoneTop = tex(61, STONE_NUM_PAL, (g, r) => {
  g.noise(r, 'aabc', [5, 4, 2, 1]);
  g.speckle(r, 'd', 4);
  bevel(g, 'c', 'd');
  for (const [x, y] of [[2, 2], [13, 2], [2, 13], [13, 13]] as const) g.px(x, y, 'd').px(x + (x < 8 ? 1 : -1), y, 'c');
});
const numberStoneBottom = tex(62, STONE_NUM_PAL, (g, r) => {
  g.noise(r, 'abbd', [3, 4, 3, 1]);
  bevel(g, 'b', 'd');
});

const TERRA_PAL: Pal = { a: '#d4683f', b: '#c45a33', c: '#e17d52', d: '#a44a28', g: '#8f3f22', p: '#b24e2b' };
/** Glazed tiles: four 8×8 tiles with a light top-left and a dark bottom-right edge, joints between. */
function terraTiles(g: Grid, r: () => number, motif: boolean): void {
  g.noise(r, 'aabc', [6, 4, 2, 0]);
  g.speckle(r, 'p', 6);
  for (const ty of [0, 8]) {
    for (const tx of [0, 8]) {
      g.rect(tx, ty, 7, 1, 'c').rect(tx, ty, 1, 7, 'c');
      g.rect(tx + 1, ty + 6, 6, 1, 'd').rect(tx + 6, ty + 1, 1, 6, 'd');
      if (motif) g.px(tx + 3, ty + 3, 'c').px(tx + 4, ty + 3, 'c').px(tx + 3, ty + 4, 'c').px(tx + 4, ty + 4, 'd');
    }
  }
  g.rect(7, 0, 1, S, 'g').rect(15, 0, 1, S, 'g').rect(0, 7, S, 1, 'g').rect(0, 15, S, 1, 'g');
}
const terracottaTop = tex(63, TERRA_PAL, (g, r) => terraTiles(g, r, true));
const terracottaSide = tex(64, TERRA_PAL, (g, r) => {
  terraTiles(g, r, false);
  // a roof-tile scallop along the bottom of each tile row
  for (const y of [5, 13]) for (let x = 1; x < S; x += 4) g.px(x, y, 'g').px(x + 1, y + 1, 'g');
});
const terracottaBottom = tex(65, TERRA_PAL, (g, r) => {
  g.noise(r, 'abpd', [4, 4, 3, 2]);
  g.frame(0, 0, S, S, 'g');
});

const RAIL_PAL: Pal = {
  a: '#6f6c68', b: '#605d5a', c: '#7e7b76', d: '#4f4d4a',
  s: '#8a5a2e', t: '#744a25', u: '#a06b3a', k: '#4a2f17',
  r: '#d5d9e0', e: '#9aa0ac',
};
const railTop = tex(66, RAIL_PAL, (g, r) => {
  g.noise(r, 'abcd', [4, 4, 3, 2]);
  // sleepers across the track, two rows thick, every four rows
  for (let y = 1; y < S; y += 4) {
    for (let x = 1; x < 15; x++) g.px(x, y, pick(r, 'su', [3, 2])).px(x, y + 1, pick(r, 'ts', [3, 2]));
    g.px(1, y, 'k').px(14, y + 1, 'k').px(7, y + 1, 'k');
  }
  // two unbroken steel rails, each a light edge and a darker body
  for (const x of [3, 11]) g.rect(x, 0, 1, S, 'r').rect(x + 1, 0, 1, S, 'e');
});
const railSide = tex(67, RAIL_PAL, (g, r) => {
  g.noise(r, 'abcd', [4, 4, 3, 2]);
  // the sleeper's end under the rail bed, then loose gravel
  g.rect(0, 0, S, 3, 's');
  for (let x = 0; x < S; x++) g.px(x, 0, pick(r, 'ut', [3, 2])).px(x, 2, pick(r, 'tk', [3, 1]));
  g.rect(0, 3, S, 1, 'd');
  g.rect(3, 0, 2, 1, 'r').rect(11, 0, 2, 1, 'r');
});
const railBottom = tex(68, RAIL_PAL, (g, r) => g.noise(r, 'abbd', [3, 4, 3, 2]));

const BAND_PAL: Pal = {
  c: '#ebd3a0', C: '#ddc08a', o: '#d79a3c', O: '#c4872c', y: '#e6b25a', R: '#b5482c', r: '#c75a38', t: '#8f3a24', T: '#7b3020', d: '#6a2a1c',
};
/** One band per place value: [colour, shade, rows]. */
const BANDS: Array<[string, string, number]> = [
  ['c', 'C', 2], ['o', 'O', 3], ['R', 'r', 2], ['y', 'o', 2], ['t', 'T', 2], ['c', 'y', 2], ['o', 'O', 2], ['R', 't', 1],
];
const rockBandSide = tex(69, BAND_PAL, (g, r) => {
  let y = 0;
  for (const [main, shade, rows] of BANDS) {
    for (let j = 0; j < rows; j++, y++) for (let x = 0; x < S; x++) g.px(x, y, r() < 0.14 ? shade : main);
    if (y < S) for (let x = 0; x < S; x++) if (r() < 0.12) g.px(x, y - 1, 'd');
  }
});
const rockBandTop = tex(70, BAND_PAL, (g, r) => {
  g.noise(r, 'ooyO', [5, 3, 3, 2]);
  g.speckle(r, 'c', 4);
  g.speckle(r, 'R', 3);
  for (const [x, y] of [[3, 4], [4, 4], [10, 9], [11, 9], [11, 10], [6, 12]] as const) g.px(x, y, 'T');
});
const rockBandBottom = tex(71, BAND_PAL, (g, r) => g.noise(r, 'RrtT', [3, 3, 3, 2]));

const BEAM_PAL: Pal = {
  a: '#7d5028', b: '#6e4522', c: '#8d5d30', d: '#4a2d14', m: '#aaa49a', n: '#6e6a62',
};
const beamSide = tex(72, BEAM_PAL, (g, r) => {
  for (let x = 0; x < S; x++) {
    const col = x % 4 === 1 ? 'b' : x % 4 === 3 ? 'c' : 'a';
    for (let y = 0; y < S; y++) g.px(x, y, r() < 0.1 ? 'b' : col);
  }
  g.frame(0, 0, S, S, 'd');
  // an X brace and four iron bolts
  for (let i = 2; i < 14; i++) g.px(i, i, 'd').px(15 - i, i, 'd');
  for (const [x, y] of [[2, 2], [13, 2], [2, 13], [13, 13]] as const) g.px(x, y, 'm').px(x + 1, y + 1, 'n');
});
const beamTop = tex(73, BEAM_PAL, (g) => {
  g.frame(0, 0, S, S, 'd');
  g.frame(1, 1, 14, 14, 'b');
  g.rect(2, 2, 12, 12, 'a');
  g.frame(4, 4, 8, 8, 'c');
  g.rect(7, 7, 2, 2, 'm').px(8, 8, 'n');
});
const beamBottom = tex(74, BEAM_PAL, (g, r) => {
  g.noise(r, 'abbd', [4, 4, 3, 1]);
  g.frame(0, 0, S, S, 'd');
});

const SLATE_PAL: Pal = { a: '#5d6e8c', b: '#52627f', c: '#6d7f9e', d: '#44526b', e: '#394559', h: '#8497b6' };
const slateSide = tex(75, SLATE_PAL, (g, r) => {
  g.noise(r, 'abbc', [4, 4, 3, 2]);
  // thin layers: a dark seam every three or four rows, broken here and there
  let y = 3;
  while (y < S) {
    for (let x = 0; x < S; x++) if (r() > 0.18) g.px(x, y, 'e');
    for (let x = 0; x < S; x++) if (r() < 0.2) g.px(x, y - 1, 'h');
    y += 3 + (r() < 0.5 ? 1 : 0);
  }
  g.speckle(r, 'h', 3);
});
const slateTop = tex(76, SLATE_PAL, (g, r) => {
  g.noise(r, 'abcc', [4, 4, 3, 2]);
  // flagstone cells divided by dark cracks
  for (let x = 0; x < 11; x++) g.px(x, 5, 'e');
  for (let y = 5; y < 12; y++) g.px(10, y, 'e');
  for (let x = 4; x < S; x++) g.px(x, 11, 'e');
  for (let y = 0; y < 6; y++) g.px(6, y, 'e');
  for (let y = 11; y < S; y++) g.px(5, y, 'e');
  for (const [x, y] of [[1, 1], [8, 7], [13, 13], [2, 8], [13, 3]] as const) g.px(x, y, 'h');
});
const slateBottom = tex(77, SLATE_PAL, (g, r) => g.noise(r, 'abdd', [3, 4, 3, 2]));

const WELLSTONE_PAL: Pal = { a: '#b4bcbd', b: '#a2acae', c: '#c6cdce', d: '#80898c', m: '#6fa05a', n: '#58854a' };
/** Round cobbles: 5×3 stones with cut corners, rows offset, a dark joint between. */
function cobbles(g: Grid, r: () => number, moss: boolean): void {
  g.rect(0, 0, S, S, 'd');
  for (let row = 0; row < 4; row++) {
    const y = row * 4;
    const off = row % 2 === 0 ? 0 : 3;
    for (let x0 = off - 6; x0 < S; x0 += 6) {
      for (let j = 0; j < 3; j++) {
        for (let i = 0; i < 5; i++) {
          const x = x0 + i;
          if (x < 0 || x >= S) continue;
          const corner = (i === 0 || i === 4) && (j === 0 || j === 2);
          if (corner) continue;
          g.px(x, y + j, j === 0 ? 'c' : j === 2 ? 'b' : pick(r, 'aab', [3, 3, 1]));
        }
      }
    }
  }
  if (moss) {
    for (let x = 0; x < S; x++) if (r() < 0.45) g.px(x, 15, r() < 0.5 ? 'm' : 'n');
    for (let x = 0; x < S; x++) if (r() < 0.3) g.px(x, 14, 'n');
  }
}
const wellStoneTop = tex(78, WELLSTONE_PAL, (g, r) => {
  cobbles(g, r, false);
  g.speckle(r, 'm', 3, (c) => c === 'd' || c === 'b');
  g.px(2, 3, 'm').px(9, 8, 'n').px(12, 13, 'm');
});
const wellStoneSide = tex(79, WELLSTONE_PAL, (g, r) => cobbles(g, r, true));
const wellStoneBottom = tex(80, WELLSTONE_PAL, (g, r) => g.noise(r, 'abdd', [3, 4, 3, 2]));

const WATERGLASS_PAL: Pal = { f: '#cfe9f6', g: '#8fc3df', w: '#3f8fdc', x: '#74b9ee', y: '#2f6fb8', s: '#ffffff' };
/** Glass pane with water behind it: a solid frame, a dithered pane (see-through where the dither leaves holes). */
function waterPane(seed: number, holeMod: number): Pattern {
  return tex(seed, WATERGLASS_PAL, (g, r) => {
    g.frame(0, 0, S, S, 'f').frame(1, 1, 14, 14, 'g');
    for (let y = 2; y < 14; y++) {
      for (let x = 2; x < 14; x++) {
        if ((x + y) % holeMod === 0) continue;
        g.px(x, y, r() < 0.25 ? 'x' : y > 9 && r() < 0.35 ? 'y' : 'w');
      }
    }
  });
}
const GLINT: Array<[number, number]> = [[3, 3], [4, 4], [5, 5], [3, 5], [4, 6]];
const waterGlassSide = ((): Pattern => {
  const p = waterPane(81, 2);
  // a glassy glint across the top-left, only on pane pixels
  const rows = p.rows.map((row) => row.split(''));
  for (const [x, y] of GLINT) if (rows[y]![x] !== '.') rows[y]![x] = 's';
  return { palette: p.palette, rows: rows.map((r) => r.join('')) };
})();
const waterGlassTop = waterPane(82, 3);
const waterGlassBottom = waterPane(83, 2);

// ───────────── phase 2 blocks: falls, farm, temple, village, the table lamp ─────────────

const CASCADE_PAL: Pal = {
  a: '#4f7f8c', b: '#437282', c: '#5f929d', d: '#33596a', w: '#e2f5fa', x: '#9bd7ea', y: '#68b6d6',
};
/** Streaks of falling water down the face: three columns, broken, with foam where they land. */
function cascadeFace(g: Grid, r: () => number, foam: boolean): void {
  g.noise(r, 'aabc', [5, 4, 3, 1]);
  g.speckle(r, 'd', 5);
  for (const [x, len] of [[2, 14], [7, 16], [12, 12]] as const) {
    for (let y = 0; y < len; y++) {
      const edge = y % 5 === 4;
      g.px(x, y, edge ? 'x' : 'y').px(x + 1, y, y % 3 === 0 ? 'w' : 'x');
      if (r() < 0.25) g.px(x - 1, y, 'x');
    }
  }
  if (foam) {
    for (let x = 0; x < S; x++) if (r() < 0.55) g.px(x, 15, 'w');
    for (let x = 0; x < S; x++) if (r() < 0.3) g.px(x, 14, 'x');
  }
}
const cascadeSide = tex(90, CASCADE_PAL, (g, r) => cascadeFace(g, r, true));
const cascadeTop = tex(91, CASCADE_PAL, (g, r) => {
  g.noise(r, 'aabc', [5, 4, 3, 1]);
  g.speckle(r, 'd', 4);
  // wet flagstone with two puddles and their ripples
  for (const [cx, cy] of [[4, 4], [11, 10]] as const) {
    g.rect(cx - 1, cy - 1, 3, 3, 'y').px(cx, cy, 'x');
    for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [0, 2]] as const) g.px(cx + dx, cy + dy, 'w');
  }
  g.px(13, 3, 'x').px(2, 12, 'x');
});
const cascadeBottom = tex(92, CASCADE_PAL, (g, r) => g.noise(r, 'abdd', [3, 4, 3, 2]));

const HAY_PAL: Pal = {
  a: '#d9b04a', b: '#c99a36', c: '#ecc866', d: '#a87a24', s: '#f4de92', t: '#7a5230', u: '#5e3e22',
};
/** Straw strands run along the bale: short dashes in a few golds, two twine bands around it. */
function strawField(g: Grid, r: () => number, vertical: boolean): void {
  g.noise(r, 'aabc', [5, 4, 3, 1]);
  for (let i = 0; i < 46; i++) {
    const x = Math.floor(r() * S);
    const y = Math.floor(r() * S);
    const len = 2 + Math.floor(r() * 3);
    const c = pick(r, 'sdcb', [3, 3, 2, 1]);
    for (let k = 0; k < len; k++) vertical ? g.px(x, y + k, c) : g.px(x + k, y, c);
  }
}
const haySide = tex(93, HAY_PAL, (g, r) => {
  strawField(g, r, false);
  for (const x of [3, 11]) g.rect(x, 0, 2, S, 't').rect(x + 2, 0, 1, S, 'u');
  for (let y = 1; y < S; y += 4) g.px(3, y, 'u').px(12, y + 1, 'u');
});
const hayTop = tex(94, HAY_PAL, (g, r) => {
  strawField(g, r, true);
  for (const y of [3, 11]) g.rect(0, y, S, 2, 't').rect(0, y + 2, S, 1, 'u');
});
const hayBottom = tex(95, HAY_PAL, (g, r) => {
  g.noise(r, 'abbd', [3, 4, 3, 2]);
  for (const y of [3, 11]) g.rect(0, y, S, 1, 'u');
});

const CRYSTAL_PAL: Pal = {
  e: '#0d3b5e', d: '#16598a', b: '#2b8fcc', a: '#4fc0ee', c: '#a6e6fb', w: '#ffffff',
};
/** Tall shards: a light left facet, a mid body, a dark right facet and a bright tip. */
function shard(g: Grid, x: number, top: number, bottom: number, half: number): void {
  for (let y = top; y <= bottom; y++) {
    const t = (y - top) / Math.max(1, bottom - top);
    const hw = Math.max(0, Math.min(half, Math.round(half * Math.min(1, t * 2.2))));
    for (let i = -hw; i <= hw; i++) g.px(x + i, y, i < -hw / 3 ? 'c' : i > hw / 3 ? 'd' : 'a');
  }
  g.px(x, top, 'w').px(x - 1, top + 1, 'w');
}
const crystalSide = tex(96, CRYSTAL_PAL, (g, r) => {
  g.noise(r, 'eedb', [4, 3, 3, 2]);
  shard(g, 4, 3, 15, 3);
  shard(g, 10, 0, 15, 4);
  shard(g, 14, 6, 15, 2);
  g.px(7, 9, 'w').px(12, 5, 'w').px(3, 8, 'w');
});
const crystalTop = tex(97, CRYSTAL_PAL, (g, r) => {
  g.noise(r, 'eedb', [4, 3, 3, 2]);
  // a faceted star seen from above: bright heart, four light points
  g.rect(6, 6, 4, 4, 'a').rect(7, 7, 2, 2, 'w');
  for (const [x, y, w, h] of [[7, 1, 2, 5], [7, 10, 2, 5], [1, 7, 5, 2], [10, 7, 5, 2]] as const) g.rect(x, y, w, h, 'c').rect(x + w - 1, y, 1, h, 'b');
  for (const [x, y] of [[3, 3], [12, 3], [3, 12], [12, 12]] as const) g.px(x, y, 'c');
});
const crystalBottom = tex(98, CRYSTAL_PAL, (g, r) => g.noise(r, 'eddb', [4, 4, 3, 1]));

const TEMPLE_PAL: Pal = {
  a: '#47435c', b: '#3d3a50', c: '#58546f', d: '#2e2c3f', e: '#232131', r: '#46d8e6', s: '#2a8fa0',
};
/** A rune plate: framed dark slab with a carved diamond (the polygon) inlaid in cyan. */
const templeSide = tex(99, TEMPLE_PAL, (g, r) => {
  g.noise(r, 'aabc', [5, 4, 3, 1]);
  g.speckle(r, 'd', 4);
  g.frame(0, 0, S, S, 'e').frame(1, 1, 14, 14, 'c');
  g.frame(2, 2, 12, 12, 'd');
  // a diamond ring (the polygon): bright cyan at its four points, dim between
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const d = Math.abs(x - 7.5) + Math.abs(y - 7.5);
      if (d >= 5 && d <= 6) g.px(x, y, Math.abs(x - 7.5) < 2 || Math.abs(y - 7.5) < 2 ? 'r' : 's');
    }
  }
  g.rect(7, 7, 2, 2, 'r');
});
const templeTop = tex(100, TEMPLE_PAL, (g, r) => {
  g.noise(r, 'aabc', [5, 4, 3, 1]);
  g.speckle(r, 'd', 4);
  g.frame(0, 0, S, S, 'e').frame(2, 2, 12, 12, 'd').frame(4, 4, 8, 8, 'c').frame(6, 6, 4, 4, 'd');
  g.rect(7, 7, 2, 2, 'r');
});
const templeBottom = tex(101, TEMPLE_PAL, (g, r) => {
  g.noise(r, 'abdd', [3, 4, 3, 2]);
  g.frame(0, 0, S, S, 'e');
});

const STALL_PAL: Pal = {
  r: '#d9453b', R: '#b0372a', w: '#f6ecd0', W: '#d9ccaa',
  a: '#94603a', b: '#7e5030', c: '#a9754a', k: '#4e3018', g: '#4e9a35', y: '#f2c94c',
};
/** Market awning: red and cream stripes with a scalloped hem, over a wooden counter with a pile of fruit. */
const stallSide = tex(102, STALL_PAL, (g, r) => {
  // counter
  for (let y = 7; y < S; y++) for (let x = 0; x < S; x++) g.px(x, y, r() < 0.12 ? 'b' : x % 5 === 4 ? 'b' : 'a');
  g.rect(0, 7, S, 1, 'k').rect(0, 15, S, 1, 'k');
  g.rect(0, 8, S, 1, 'c');
  // fruit on the counter
  for (const [x, c] of [[2, 'r'], [5, 'g'], [8, 'y'], [11, 'r'], [14, 'g']] as const) g.rect(x - 1, 9, 2, 2, c).px(x - 1, 9, 'w');
  g.rect(3, 12, 10, 2, 'k').rect(4, 12, 8, 1, 'b');
  // awning
  for (let y = 0; y < 6; y++) for (let x = 0; x < S; x++) g.px(x, y, Math.floor(x / 2) % 2 === 0 ? (y === 0 ? 'R' : 'r') : (y === 0 ? 'W' : 'w'));
  // scalloped hem: the red stripes hang a pixel lower than the cream ones
  for (let x = 0; x < S; x++) g.px(x, 6, Math.floor(x / 2) % 2 === 0 ? 'R' : 'k');
});
const stallTop = tex(103, STALL_PAL, (g, r) => {
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) g.px(x, y, Math.floor(x / 2) % 2 === 0 ? (r() < 0.1 ? 'R' : 'r') : (r() < 0.1 ? 'W' : 'w'));
  // the ridge pole along the middle and a stitched seam
  g.rect(7, 0, 2, S, 'a').rect(7, 0, 1, S, 'c');
  for (let y = 1; y < S; y += 4) g.px(8, y, 'k');
});
const stallBottom = tex(104, STALL_PAL, (g, r) => {
  g.noise(r, 'abbk', [4, 4, 3, 1]);
  g.frame(0, 0, S, S, 'k');
});

const LAMP_PAL: Pal = {
  a: '#cdb890', b: '#c0aa80', c: '#dcc9a2', d: '#9c8660', e: '#5b4631',
  g: '#ffe27a', h: '#fff3b0', i: '#ffc94a', j: '#d9871a',
};
/** A glowing window set in sandstone; the face carries a carved multiplication cross. */
function lampPlate(g: Grid, r: () => number, cross: boolean): void {
  g.noise(r, 'aabc', [5, 4, 2, 1]);
  bevel(g, 'c', 'd');
  g.frame(2, 2, 12, 12, 'd');
  g.rect(3, 3, 10, 10, 'i');
  g.rect(4, 4, 8, 8, 'g');
  g.rect(6, 6, 4, 4, 'h');
  if (cross) for (let i = 0; i < 6; i++) g.px(5 + i, 5 + i, 'j').px(10 - i, 5 + i, 'j');
  for (const [x, y] of [[1, 1], [14, 1], [1, 14], [14, 14]] as const) g.px(x, y, 'e');
}
const lampSide = tex(105, LAMP_PAL, (g, r) => lampPlate(g, r, true));
const lampTop = tex(106, LAMP_PAL, (g, r) => lampPlate(g, r, false));
const lampBottom = tex(107, LAMP_PAL, (g, r) => {
  g.noise(r, 'abbd', [3, 4, 3, 1]);
  bevel(g, 'b', 'd');
});

const MATH_BLOCK_ART: Record<MathBlockId, BlockArt> = {
  'number-stone': { top: numberStoneTop, side: numberStonePattern(8), bottom: numberStoneBottom },
  terracotta: { top: terracottaTop, side: terracottaSide, bottom: terracottaBottom },
  rail: { top: railTop, side: railSide, bottom: railBottom },
  'rock-band': { top: rockBandTop, side: rockBandSide, bottom: rockBandBottom },
  beam: { top: beamTop, side: beamSide, bottom: beamBottom },
  slate: { top: slateTop, side: slateSide, bottom: slateBottom },
  'well-stone': { top: wellStoneTop, side: wellStoneSide, bottom: wellStoneBottom },
  'water-glass': { top: waterGlassTop, side: waterGlassSide, bottom: waterGlassBottom, transparent: true },
  'cascade-stone': { top: cascadeTop, side: cascadeSide, bottom: cascadeBottom },
  hay: { top: hayTop, side: haySide, bottom: hayBottom },
  crystal: { top: crystalTop, side: crystalSide, bottom: crystalBottom, emissive: true },
  'temple-stone': { top: templeTop, side: templeSide, bottom: templeBottom },
  'market-stall': { top: stallTop, side: stallSide, bottom: stallBottom },
  'number-lamp': { top: lampTop, side: lampSide, bottom: lampBottom, emissive: true },
};

export const BLOCK_ART: Record<BlockId, BlockArt> = {
  ...WORD_BLOCK_ART,
  ...MATH_BLOCK_ART,
};
