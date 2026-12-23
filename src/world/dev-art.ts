/**
 * DEV ONLY — placeholder ArtLibrary for manual testing of the world view
 * (world-dev.html). The app injects the real ART from src/art/index.ts.
 * Never import this from app code.
 */
import type { ArtLibrary, BlockArt, BoxPart, Pattern, VoxelModel } from '../art/types';
import type { BossKind, MobKind } from '../app/contracts';
import type { BlockId, SkinId } from '../core/types';

let seed = 1;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

type Pal = Record<string, string>;
const grid = (w: number, h: number, f: (x: number, y: number) => string): string[] =>
  Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => f(x, y)).join(''));
/** Weighted noise over palette keys, e.g. 'aaabbc'. */
const noise = (pal: Pal, keys: string, w = 16, h = 16): Pattern => ({ palette: pal, rows: grid(w, h, () => keys[Math.floor(rnd() * keys.length)]!) });
const over = (base: Pattern, extra: Pal, f: (x: number, y: number, c: string) => string): Pattern => ({
  palette: { ...base.palette, ...extra },
  rows: base.rows.map((r, y) => r.split('').map((c, x) => f(x, y, c)).join('')),
});
const specks = (base: Pattern, pal: Pal, key: string, n: number): Pattern => {
  const pts = new Set<string>();
  for (let i = 0; i < n; i++) {
    const cx = 2 + Math.floor(rnd() * 12), cy = 2 + Math.floor(rnd() * 12);
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1], [-1, 0]]) if (rnd() < 0.8) pts.add(`${cx + dx!},${cy + dy!}`);
  }
  return over(base, pal, (x, y, c) => (pts.has(`${x},${y}`) ? key : c));
};
const border = (base: Pattern, pal: Pal, key: string, inset = 0): Pattern =>
  over(base, pal, (x, y, c) => (x === inset || y === inset || x === 15 - inset || y === 15 - inset ? key : c));
const cube = (p: Pattern, extra: Partial<BlockArt> = {}): BlockArt => ({ top: p, side: p, bottom: p, ...extra });

const STONE: Pal = { a: '#8a8a8a', b: '#7b7b7b', c: '#9a9a9a', d: '#6a6a6a' };
const DIRT: Pal = { a: '#8b5a2b', b: '#7a4c22', c: '#9b6a3a', d: '#6b4220' };
const stone = () => noise(STONE, 'aaaabbbccd');
const dirt = () => noise(DIRT, 'aaabbbccd');

function grassSide(): Pattern {
  const d = dirt();
  const drip = Array.from({ length: 16 }, () => 2 + Math.floor(rnd() * 3));
  return over(d, { g: '#5fae3a', h: '#4e9a2e', i: '#73c24a' }, (x, y, c) => (y < drip[x]! ? 'ghi'[Math.floor(rnd() * 3)]! : c));
}
function ore(color: string, light: string): BlockArt {
  return cube(specks(stone(), { o: color, p: light }, rnd() < 0.5 ? 'o' : 'p', 6));
}
function metal(a: string, b: string, c: string): BlockArt {
  const base = noise({ a, b }, 'aaaab');
  return cube(over(border(base, { c }, 'c'), { w: '#ffffff' }, (x, y, ch) => (x === y + 2 && x < 8 ? 'w' : ch)));
}
function wool(a: string, b: string): BlockArt { return cube(noise({ a, b }, 'aaab')); }
function planks(): Pattern {
  return { palette: { a: '#b8864e', b: '#a87842', d: '#7a5530', e: '#c79458' }, rows: grid(16, 16, (x, y) => (y % 4 === 3 ? 'd' : (x + (y >> 2) * 5) % 16 === 0 ? 'd' : rnd() < 0.15 ? 'b' : rnd() < 0.1 ? 'e' : 'a')) };
}
function cross(f: (x: number, y: number) => string, pal: Pal): Pattern { return { palette: pal, rows: grid(16, 16, f) }; }

function blocks(): Record<BlockId, BlockArt> {
  const grassTop = noise({ g: '#5fae3a', h: '#4e9a2e', i: '#73c24a' }, 'ggghhi');
  const logSide: Pattern = { palette: { a: '#6b4a2b', b: '#5a3c22', c: '#7b5634' }, rows: grid(16, 16, (x) => (x % 4 === 0 ? 'b' : rnd() < 0.2 ? 'c' : 'a')) };
  const logTop: Pattern = { palette: { a: '#b8864e', b: '#9a6e3e', c: '#6b4a2b' }, rows: grid(16, 16, (x, y) => { const r = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)); return r > 6.5 ? 'c' : Math.floor(r) % 2 ? 'b' : 'a'; }) };
  const sand = noise({ a: '#e3d08a', b: '#d6c27a', c: '#eedc9c' }, 'aaabbc');
  const sandstone: Pattern = { palette: { a: '#d8c07a', b: '#c4aa66', c: '#e6d090' }, rows: grid(16, 16, (_, y) => (y === 3 || y === 12 ? 'b' : y < 2 ? 'c' : rnd() < 0.2 ? 'b' : 'a')) };
  const leaves = over(noise({ g: '#3f8f2a', h: '#357a22', i: '#4fa636' }, 'gghi'), {}, (_, __, c) => (rnd() < 0.07 ? '.' : c));
  const cactusSide: Pattern = { palette: { a: '#3c8f3c', b: '#2f7530', s: '#e8e8b0' }, rows: grid(16, 16, (x, y) => (x === 0 || x === 15 ? 'b' : x % 5 === 2 ? 'b' : (x * 7 + y * 3) % 23 === 0 ? 's' : 'a')) };
  const brick: Pattern = { palette: { r: '#a8473a', s: '#933d31', m: '#c8c0b0' }, rows: grid(16, 16, (x, y) => (y % 4 === 3 ? 'm' : (x + (Math.floor(y / 4) % 2) * 4) % 8 === 7 ? 'm' : rnd() < 0.25 ? 's' : 'r')) };
  const glass: Pattern = { palette: { w: '#e8f8ff', l: '#bfe6f5' }, rows: grid(16, 16, (x, y) => (x === 0 || y === 0 || x === 15 || y === 15 ? 'l' : (x - y === 3 || x - y === 5) && x < 11 ? 'w' : '.')) };
  const flower = cross((x, y) => (y >= 8 && (x === 7 || x === 8) ? 'g' : y >= 10 && y <= 11 && (x === 5 || x === 10) ? 'g' : y >= 3 && y <= 7 && x >= 5 && x <= 10 && !((x === 5 || x === 10) && (y === 3 || y === 7)) ? (x >= 7 && x <= 8 && y >= 4 && y <= 6 ? 'y' : 'r') : '.'), { g: '#3f8f2a', r: '#e04848', y: '#ffd84a' });
  const torch = cross((x, y) => (x >= 7 && x <= 8 ? (y >= 7 ? 'w' : y >= 5 ? 'o' : y >= 3 ? 'y' : '.') : '.'), { w: '#7a5530', o: '#ff8a2a', y: '#ffe680' });
  const lavaRock = over(noise({ a: '#3a1e1a', b: '#2a1512' }, 'aab'), { o: '#ff6a1a', y: '#ffb02a' }, (x, y, c) => ((x * 3 + y * 5) % 11 === 0 || (x + y * 2) % 13 === 0 ? (rnd() < 0.5 ? 'o' : 'y') : c));
  const glowStone = noise({ a: '#f5c84a', b: '#e0a030', c: '#fff0a0', d: '#b07a20' }, 'aabbcd');
  const door: Pattern = over(planks(), { f: '#5a3c22', g: '#bfe6f5', k: '#d0b040' }, (x, y, c) => (x === 0 || x === 15 || y === 0 || y === 15 ? 'f' : y >= 2 && y <= 6 && x >= 3 && x <= 12 ? (x === 7 || x === 8 ? 'f' : 'g') : x === 12 && y === 9 ? 'k' : c));
  const chest: Pattern = over(planks(), { f: '#5a3c22', k: '#c8c8c8' }, (x, y, c) => (x === 0 || x === 15 || y === 0 || y === 15 || y === 6 ? 'f' : x >= 7 && x <= 8 && y >= 5 && y <= 8 ? 'k' : c));
  const lantern: Pattern = { palette: { f: '#3a3a44', y: '#ffd860', o: '#ffa030' }, rows: grid(16, 16, (x, y) => (x < 3 || x > 12 || y < 2 ? '.' : x === 3 || x === 12 || y === 2 || y === 15 ? 'f' : (x + y) % 5 === 0 ? 'o' : 'y')) };
  const fence: Pattern = { palette: { a: '#b8864e', d: '#7a5530' }, rows: grid(16, 16, (x, y) => ((x >= 6 && x <= 9) ? (x === 6 ? 'd' : 'a') : (y >= 3 && y <= 5) || (y >= 10 && y <= 12) ? (y === 5 || y === 12 ? 'd' : 'a') : '.')) };
  const books: Pattern = over(planks(), { r: '#a83a3a', b: '#3a5aa8', g: '#3a8a4a', y: '#c8a83a', d: '#3a2a1a' }, (x, y, c) => ((y >= 1 && y <= 6) || (y >= 9 && y <= 14) ? (x === 0 || x === 15 ? c : 'rbgyrbgyb'[(x + (y > 8 ? 3 : 0)) % 9]!) : y === 7 || y === 8 ? 'd' : c));
  const ctTop: Pattern = over(planks(), { d: '#5a3c22' }, (x, y, c) => (x === 0 || y === 0 || x === 15 || y === 15 || x === 5 || x === 10 || y === 5 || y === 10 ? 'd' : c));
  const ctSide: Pattern = over(planks(), { d: '#5a3c22', s: '#9a9a9a' }, (x, y, c) => (y < 3 ? 'd' : x >= 3 && x <= 5 && y >= 6 && y <= 12 ? 's' : x >= 10 && x <= 12 && y >= 6 && y <= 7 ? 's' : c));
  const bedTop: Pattern = { palette: { r: '#c83a3a', s: '#a82e2e', w: '#f0f0f0' }, rows: grid(16, 16, (_, y) => (y < 5 ? 'w' : y % 4 === 0 ? 's' : 'r')) };
  const bedSide: Pattern = over(planks(), { r: '#c83a3a' }, (_, y, c) => (y < 7 ? 'r' : c));
  const snowTop = noise({ a: '#f4f8ff', b: '#e2ecf8', c: '#ffffff' }, 'aabc');
  const snowSide = over(stone(), { w: '#f4f8ff', v: '#e2ecf8' }, (x, y, c) => (y < 3 + ((x * 7) % 3) ? (rnd() < 0.7 ? 'w' : 'v') : c));
  const ice = over(noise({ a: '#9cd0f0', b: '#8cc0e8' }, 'aab'), { w: '#e0f4ff' }, (x, y, c) => (x - y === 2 || x - y === -6 ? 'w' : c));

  return {
    grass: { top: grassTop, side: grassSide(), bottom: dirt() },
    dirt: cube(dirt()), stone: cube(stone()),
    wood: { top: logTop, side: logSide, bottom: logTop },
    planks: cube(planks()), leaves: cube(leaves, { transparent: true }),
    sand: cube(sand), sandstone: { top: noise({ a: '#e0c884', b: '#d0b874' }, 'aab'), side: sandstone, bottom: sandstone },
    cactus: { top: noise({ a: '#4a9a4a', b: '#3c8f3c' }, 'ab'), side: cactusSide, bottom: cactusSide },
    snow: { top: snowTop, side: snowSide, bottom: stone() }, ice: cube(ice), glass: cube(glass, { transparent: true }),
    brick: cube(brick),
    'coal-ore': ore('#222222', '#3a3a3a'), 'iron-ore': ore('#d8a880', '#e8c0a0'), 'gold-ore': ore('#f0d040', '#ffe880'), 'diamond-ore': ore('#4ae0e0', '#a0ffff'),
    'iron-block': metal('#dcdcdc', '#c8c8c8', '#a0a0a0'), 'gold-block': metal('#f8d838', '#e8c020', '#c89810'),
    'diamond-block': metal('#6ef0e8', '#50d8d0', '#28a8a0'), 'emerald-block': metal('#40d870', '#30c060', '#209040'),
    'lava-rock': cube(lavaRock, { emissive: true }), 'glow-stone': cube(glowStone, { emissive: true }),
    'wool-red': wool('#c83a3a', '#b03030'), 'wool-blue': wool('#3a5ac8', '#3050b0'), 'wool-yellow': wool('#e8c83a', '#d0b030'), 'wool-white': wool('#f0f0f0', '#dcdcdc'),
    flower: cube(flower, { cross: true, transparent: true }), torch: cube(torch, { cross: true, transparent: true, emissive: true }),
    door: { top: planks(), side: door, bottom: planks() }, bed: { top: bedTop, side: bedSide, bottom: planks() },
    chest: { top: planks(), side: chest, bottom: planks() }, lantern: cube(lantern, { transparent: true, emissive: true }),
    fence: cube(fence, { transparent: true }), bookshelf: { top: planks(), side: books, bottom: planks() },
    'crafting-table': { top: ctTop, side: ctSide, bottom: planks() },
    // dev-art versions of the math blocks (the real textures are in src/art)
    'number-stone': cube(stone()), terracotta: cube(noise({ a: '#c8643a', b: '#b0542e' }, 'aab')),
    rail: cube(planks(), { transparent: true }), 'rock-band': cube(noise({ a: '#b8502e', b: '#d08a3a' }, 'ab')),
    beam: cube(planks()), slate: cube(noise({ a: '#4a5a78', b: '#3a4a68' }, 'aab')),
    'well-stone': cube(stone()), 'water-glass': cube(noise({ a: '#5ab0e8', b: '#4aa0d8' }, 'aab'), { transparent: true }),
    // phase 2 (dev-art versions; the real textures are in src/art)
    'cascade-stone': cube(over(noise({ a: '#4f7f8c', b: '#437282' }, 'aab'), { w: '#e2f5fa' }, (x, _y, c) => (x % 5 === 2 ? 'w' : c))),
    hay: cube(border(noise({ a: '#e8c860', b: '#c8a840' }, 'aab'), { t: '#7a5230' }, 't', 3)),
    crystal: cube(over(noise({ a: '#26a3c4', b: '#1a6f8f' }, 'ab'), { w: '#bff7fb' }, (x, y, c) => (x === y || x + y === 15 ? 'w' : c)), { emissive: true }),
    'temple-stone': cube(border(noise({ a: '#47435c', b: '#3d3a50' }, 'aab'), { r: '#46d8e6' }, 'r', 4)),
    'market-stall': cube(over(planks(), { r: '#d9453b', w: '#f6ecd0' }, (x, y, c) => (y < 6 ? (x % 4 < 2 ? 'r' : 'w') : c))),
    'number-lamp': cube(border(noise({ a: '#ffe27a', b: '#ffc94a', c: '#fff3b0' }, 'aabc'), { d: '#9c8660' }, 'd', 0), { emissive: true }),
  };
}

// ───────────── models ─────────────

const flat = (w: number, h: number, col: string): Pattern => ({ palette: { a: col }, rows: grid(w, h, () => 'a') });
function face(w: number, h: number, skin: string, eye: string, extra?: (x: number, y: number) => string | null): Pattern {
  return {
    palette: { s: skin, e: eye, w: '#ffffff', m: '#5a2a2a' },
    rows: grid(w, h, (x, y) => extra?.(x, y) ?? (y === Math.floor(h / 2) && (x === 1 || x === w - 2) ? 'e' : y === Math.floor(h / 2) && (x === 2 || x === w - 3) ? 'w' : 's')),
  };
}
function part(name: string, size: [number, number, number], pos: [number, number, number], all: Pattern, more: Partial<BoxPart['faces']> = {}, swing?: number): BoxPart {
  return { name, size, pos, faces: { all, ...more }, ...(swing ? { swing } : {}) };
}
function humanoid(skin: string, shirt: string, pants: string, hair: string, eye = '#3a2a8a', scale?: number): VoxelModel {
  const head = face(8, 8, skin, eye, (x, y) => (y < 2 ? 'h' : null));
  head.palette.h = hair;
  return {
    parts: [
      part('head', [8, 8, 8], [0, 28, 0], { palette: { h: hair, s: skin }, rows: grid(8, 8, (_, y) => (y < 3 ? 'h' : 's')) }, { front: head, top: flat(8, 8, hair) }),
      part('body', [8, 12, 4], [0, 18, 0], noise({ a: shirt, b: shade(shirt) }, 'aaab', 8, 12)),
      part('arm-l', [4, 12, 4], [-6, 18, 0], { palette: { a: shirt, s: skin }, rows: grid(4, 12, (_, y) => (y < 4 ? 'a' : 's')) }, {}, 30),
      part('arm-r', [4, 12, 4], [6, 18, 0], { palette: { a: shirt, s: skin }, rows: grid(4, 12, (_, y) => (y < 4 ? 'a' : 's')) }, {}, 30),
      part('leg-l', [4, 12, 4], [-2, 6, 0], noise({ a: pants, b: shade(pants) }, 'aaab', 4, 12), {}, 30),
      part('leg-r', [4, 12, 4], [2, 6, 0], noise({ a: pants, b: shade(pants) }, 'aaab', 4, 12), {}, 30),
    ],
    ...(scale ? { scale } : {}),
  };
}
function shade(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.floor(v * 0.82)).toString(16).padStart(2, '0');
  return `#${f(n >> 16)}${f((n >> 8) & 255)}${f(n & 255)}`;
}
function slime(col: string, scale?: number): VoxelModel {
  return { parts: [part('body', [12, 12, 12], [0, 6, 0], noise({ a: col, b: shade(col) }, 'aaab', 12, 12), { front: face(12, 12, col, '#1a3a1a') })], ...(scale ? { scale } : {}) };
}
function spider(scale?: number, tint?: string): VoxelModel {
  const legs: BoxPart[] = [];
  const dark = tint ? shade(tint) : '#2a2224';
  const base = tint ?? '#3a3034';
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) legs.push(part(`leg-${s < 0 ? 'l' : 'r'}${i}`, [12, 2, 2], [s * 10, 6, -4 + i * 3], flat(12, 2, dark), {}, 12));
  return { parts: [part('body', [12, 7, 14], [0, 6, 0], noise({ a: base, b: dark }, 'aab', 12, 7), { front: face(12, 7, base, tint ? '#202040' : '#e02020') }), ...legs], ...(scale ? { scale } : {}) };
}
function ghost(): VoxelModel {
  return { parts: [part('body', [10, 14, 10], [0, 9, 0], flat(10, 14, '#eef2ff'), { front: face(10, 14, '#eef2ff', '#202040') }), part('arm-l', [3, 6, 3], [-6.5, 11, 0], flat(3, 6, '#eef2ff'), {}, 25), part('arm-r', [3, 6, 3], [6.5, 11, 0], flat(3, 6, '#eef2ff'), {}, 25)] };
}

function mobs(): Record<MobKind, VoxelModel> {
  return {
    slime: slime('#6ad04a'),
    skeleton: humanoid('#e0e0d0', '#c8c8b8', '#b8b8a8', '#e0e0d0', '#202020'),
    spider: spider(),
    zombie: humanoid('#5a9a4a', '#3a8aa8', '#4a3a8a', '#3a6a2a', '#101010'),
    ghost: ghost(),
    golem: humanoid('#c8c4bc', '#b0aca4', '#a09c94', '#c8c4bc', '#c02020', 1 / 12),
  };
}
function bosses(): Record<BossKind, VoxelModel> {
  return {
    'sand-worm': slime('#d8b860', 1 / 6),
    treant: humanoid('#7a5634', '#3f8f2a', '#5a3c22', '#2f7a22', '#ffd84a', 1 / 7),
    yeti: humanoid('#f0f4ff', '#e0e8f8', '#d0d8e8', '#ffffff', '#3a6ac8', 1 / 7),
    'stone-giant': humanoid('#8a8a8a', '#7a7a7a', '#6a6a6a', '#5a5a5a', '#ffb030', 1 / 7),
    'cave-dragon': spider(1 / 7),
    'fire-king': humanoid('#e85a2a', '#c83a1a', '#8a2a1a', '#ffd040', '#fff080', 1 / 7),
    // dev-art versions of the math bosses (the real models are in src/art)
    'digit-golem': humanoid('#c8643a', '#b0542e', '#8a3a1a', '#e8d0a0', '#ffd040', 1 / 7),
    'borrow-crow': spider(1 / 7),
    'thunder-engine': slime('#3a3a4a', 1 / 6),
    'tower-warden': humanoid('#4a5a78', '#3a4a68', '#2a3a58', '#d0d8e8', '#ffd040', 1 / 7),
    'well-spirit': slime('#5ab0e8', 1 / 6),
    // phase 2 (dev-art versions; the real models are in src/art)
    'mist-serpent': slime('#a0c8e8', 1 / 6),
    'raging-bull': humanoid('#6a3a1a', '#4a2a1a', '#3a1a0a', '#e8d0a0', '#ffd040', 1 / 7),
    'web-weaver': spider(1 / 7, '#6a5aa8'),
    'trickster-merchant': humanoid('#8a3a8a', '#6a2a6a', '#4a1a4a', '#e8d0a0', '#ffd040', 1 / 7),
    'ink-dragon': slime('#2f3b7a', 1 / 6),
  };
}

const SKINS: Record<SkinId, [string, string, string, string]> = {
  classic: ['#e0b08a', '#3aa8c8', '#3a4a9a', '#4a2e1a'],
  explorer: ['#e0b08a', '#5a8a3a', '#7a5a3a', '#2a1a0a'],
  knight: ['#e0b08a', '#a8a8b8', '#6a6a7a', '#c8a030'],
  'desert-runner': ['#c8905a', '#e8c070', '#a87840', '#1a1a1a'],
  'mountain-climber': ['#e0b08a', '#c83a3a', '#3a3a4a', '#6a3a1a'],
  miner: ['#d8a07a', '#6a5a4a', '#3a3a3a', '#e8c020'],
  'fire-hero': ['#e0b08a', '#e85a1a', '#8a1a1a', '#ffd040'],
  ninja: ['#e0b08a', '#1a1a2a', '#1a1a2a', '#1a1a2a'],
  astronaut: ['#f0f0f0', '#f0f0f0', '#c8c8d0', '#80a0c0'],
  // dev-art versions of the math skins (the real skins are in src/art)
  'digit-miner': ['#d8a07a', '#c8643a', '#3a3a3a', '#e8c020'],
  'canyon-ranger': ['#c8905a', '#b8502e', '#6a3a1a', '#2a1a0a'],
  'rail-rider': ['#e0b08a', '#3a3a4a', '#2a2a3a', '#c83a3a'],
  'tower-builder': ['#e0b08a', '#4a5a78', '#3a3a4a', '#e8c020'],
  'well-keeper': ['#e0b08a', '#5ab0e8', '#3a5a8a', '#3a2a1a'],
  // phase 2 (dev-art versions; the real skins are in src/art)
  'falls-diver': ['#e0b08a', '#a0c8e8', '#3a5a8a', '#3a2a1a'],
  'fence-builder': ['#e0b08a', '#8a6a3a', '#5a4a2a', '#e8c860'],
  'beam-keeper': ['#e0b08a', '#6a4a9a', '#3a2f5a', '#7ae8f0'],
  'village-hero': ['#e0b08a', '#c83a3a', '#5a4a2a', '#ffd040'],
  'table-master': ['#e0b08a', '#e8c020', '#3a3a4a', '#ffd040'],
  'citadel-knight': ['#e0b08a', '#8a8aa8', '#4a4a6a', '#e8c020'],
};

export function createDevArt(): ArtLibrary {
  seed = 7;
  const b = blocks();
  const m = mobs();
  const bo = bosses();
  const villager = humanoid('#c8946a', '#7a4a2a', '#5a3a1a', '#3a2a1a', '#2a6a2a');
  const avatars = new Map<SkinId, VoxelModel>();
  return {
    blocks: b, mobs: m, bosses: bo, villager,
    avatar(skin: SkinId) {
      let a = avatars.get(skin);
      if (!a) { const [s, sh, p, h] = SKINS[skin]; a = humanoid(s, sh, p, h); avatars.set(skin, a); }
      return a;
    },
    icon: () => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges"><rect width="16" height="16" fill="#888"/></svg>',
    // dev palettes (the real ones: ART.islandPalette in src/art)
    islandPalette: (island) => island === 'math'
      ? { skyTop: '#f7c58a', skyBottom: '#fde9c8', fog: '#f3d6ae', cloud: '#fff6e8', nightTint: '#3a2f5a', rim: 'terracotta' }
      : { skyTop: '#7ec8f0', skyBottom: '#d8f0ff', fog: '#cfe8f8', cloud: '#ffffff', nightTint: '#2a3a6a', rim: 'dirt' },
  };
}
