// Generates src/font/pixel-hebrew.woff2 (+ a .otf next to it for debugging) from
// hand-drawn 7x8 (body) pixel glyphs. Run: node scripts/gen-font.mjs
//
// Grid: up to 8 columns x 11 rows per glyph, 1 pixel = 100 font units (em = 1000).
//   row 0      ascender zone (only lamed reaches it)
//   rows 1-8   letter body, 8 rows (baseline is the bottom of row 8)
//   rows 9-10  descender zone (final letters ך ן ף ץ and ק, plus comma tails)
// Design rules (children must read every letter at a glance):
//   * print (school) letter shapes; open where the print letter is open;
//   * round letters (ס כ) are rounded with cut corners, square letters (ם ד ה ח ב) have sharp corners;
//   * every confusable pair differs in a structural feature, not just one pixel.
// opentype.js 1.3.4 can only write sfnt (OTF/CFF), so the WOFF2 container is
// written here by hand (Brotli via node:zlib, no table transforms needed for CFF).
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { brotliCompressSync, constants } from 'node:zlib';
import opentype from 'opentype.js';

const PX = 100;
/** Font-space y of the top edge of grid row 0 (so the baseline is the bottom of row 8). */
const ASC = 900;
export const ROWS = 11;

/** y0 = first grid row the lines start on (default 1). Every line uses '#' for ink. */
const g = (lines, y0 = 1) => ({ lines, y0 });

export const GLYPHS = {
  // ───── Hebrew letters ─────
  'א': g([
    '#....#.',
    '#....#.',
    '.#..#..',
    '..##...',
    '...##..',
    '..#..#.',
    '.#....#',
    '.#....#',
  ]),
  'ב': g([
    '######.',
    '.....#.',
    '.....#.',
    '.....#.',
    '.....#.',
    '.....#.',
    '.....#.',
    '#######',
  ]),
  'ג': g([
    '.#####.',
    '.....#.',
    '.....#.',
    '....##.',
    '...#.#.',
    '..#..#.',
    '.#....#',
    '#.....#',
  ]),
  'ד': g([
    '#######',
    '.....#.',
    '.....#.',
    '.....#.',
    '.....#.',
    '.....#.',
    '.....#.',
    '.....#.',
  ]),
  'ה': g([
    '#######',
    '.....#.',
    '.....#.',
    '#....#.',
    '#....#.',
    '#....#.',
    '#....#.',
    '#....#.',
  ]),
  'ו': g([
    '##',
    '.#',
    '.#',
    '.#',
    '.#',
    '.#',
    '.#',
    '.#',
  ]),
  'ז': g([
    '#####',
    '...#.',
    '...#.',
    '...#.',
    '...#.',
    '...#.',
    '...#.',
    '...#.',
  ]),
  'ח': g([
    '######',
    '#....#',
    '#....#',
    '#....#',
    '#....#',
    '#....#',
    '#....#',
    '#....#',
  ]),
  'ט': g([
    '#..###.',
    '#..#.#.',
    '#..#.#.',
    '#..#.#.',
    '#....#.',
    '#....#.',
    '#....#.',
    '.#####.',
  ]),
  'י': g([
    '##.',
    '##.',
    '.#.',
  ]),
  'ך': g([
    '#####..',
    '.....#.',
    '.....#.',
    '.....#.',
    '.....#.',
    '.....#.',
    '.....#.',
    '.....#.',
    '.....#.',
    '.....#.',
  ]),
  'כ': g([
    '#####..',
    '.....#.',
    '......#',
    '......#',
    '......#',
    '......#',
    '.....#.',
    '#####..',
  ]),
  'ל': g([
    '#......',
    '#......',
    '#......',
    '######.',
    '.....#.',
    '.....#.',
    '.....#.',
    '..#..#.',
    '..####.',
  ], 0),
  'ם': g([
    '######',
    '#....#',
    '#....#',
    '#....#',
    '#....#',
    '#....#',
    '#....#',
    '######',
  ]),
  'מ': g([
    '#...##.',
    '.#.#..#',
    '..#...#',
    '..#...#',
    '.#....#',
    '.#....#',
    '#.....#',
    '#...###',
  ]),
  'ן': g([
    '.#',
    '.#',
    '.#',
    '.#',
    '.#',
    '.#',
    '.#',
    '.#',
    '.#',
    '.#',
  ]),
  'נ': g([
    '.####',
    '#...#',
    '....#',
    '....#',
    '....#',
    '....#',
    '....#',
    '#####',
  ]),
  'ס': g([
    '..###..',
    '.#...#.',
    '#.....#',
    '#.....#',
    '#.....#',
    '#.....#',
    '.#...#.',
    '..###..',
  ]),
  'ע': g([
    '#....#.',
    '.#...#.',
    '.#...#.',
    '..#..#.',
    '..#..#.',
    '...##..',
    '..#....',
    '###....',
  ]),
  'ף': g([
    '######.',
    '#.....#',
    '#.....#',
    '###...#',
    '......#',
    '......#',
    '......#',
    '......#',
    '......#',
    '......#',
  ]),
  'פ': g([
    '######.',
    '#.....#',
    '#.....#',
    '###...#',
    '......#',
    '......#',
    '#.....#',
    '.#####.',
  ]),
  'ץ': g([
    '#....#.',
    '.#...#.',
    '..#.#..',
    '...#...',
    '...#...',
    '...#...',
    '...#...',
    '...#...',
    '...#...',
    '...#...',
  ]),
  'צ': g([
    '#....#.',
    '.#...#.',
    '..#.#..',
    '...#...',
    '....#..',
    '.....#.',
    '......#',
    '#######',
  ]),
  'ק': g([
    '#####..',
    '.....#.',
    '.....#.',
    '#....#.',
    '#....#.',
    '#....#.',
    '#....#.',
    '#....#.',
    '#......',
    '#......',
  ]),
  'ר': g([
    '####...',
    '....##.',
    '.....#.',
    '.....#.',
    '.....#.',
    '.....#.',
    '.....#.',
    '.....#.',
  ]),
  'ש': g([
    '#..#..#',
    '#..#..#',
    '#..#..#',
    '#..#..#',
    '#..#..#',
    '#..#..#',
    '#..#..#',
    '#######',
  ]),
  'ת': g([
    '######.',
    '#....#.',
    '.#...#.',
    '.#...#.',
    '.#...#.',
    '.#...#.',
    '.#...#.',
    '##...#.',
  ]),

  // ───── digits (5 wide, same 8-row body) ─────
  '0': g(['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.']),
  '1': g(['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '..#..', '.###.']),
  '2': g(['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#....', '#####']),
  '3': g(['.###.', '#...#', '....#', '..##.', '....#', '....#', '#...#', '.###.']),
  '4': g(['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.', '...#.']),
  '5': g(['#####', '#....', '####.', '....#', '....#', '....#', '#...#', '.###.']),
  '6': g(['.###.', '#....', '#....', '####.', '#...#', '#...#', '#...#', '.###.']),
  '7': g(['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...', '.#...']),
  '8': g(['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '#...#', '.###.']),
  '9': g(['.###.', '#...#', '#...#', '.####', '....#', '....#', '....#', '.###.']),

  // ───── punctuation ─────
  '.': g(['##', '##'], 7),
  ',': g(['##', '##', '.#', '#.'], 7),
  '!': g(['##', '##', '##', '##', '##', '..', '##', '##']),
  '?': g(['.###.', '#...#', '....#', '...#.', '..#..', '..#..', '.....', '..#..']),
  ':': g(['##', '##', '..', '..', '##', '##'], 3),
  '-': g(['####'], 5),
  '־': g(['#####'], 3),
  "'": g(['##', '##', '#.']),
  '"': g(['##.##', '##.##', '#..#.']),
  '׳': g(['.#', '.#', '#.']),
  '״': g(['.#.#', '.#.#', '#.#.']),
};

/** Characters the game promises (checked by the unit tests). */
export const REQUIRED_CHARS = [
  ...'אבגדהוזחטיכלמנסעפצקרשת',
  ...'ךםןףץ',
  ...'0123456789',
  ...'.,!?:-\'"׳״',
];

/** The confusable Hebrew pairs from the brief (checked by the unit tests). */
export const CONFUSABLE_PAIRS = [
  ['ד', 'ר'], ['ה', 'ח'], ['ה', 'ת'], ['ח', 'ת'], ['ו', 'ז'], ['ו', 'ן'], ['ז', 'ן'],
  ['ס', 'ם'], ['ב', 'כ'], ['ג', 'נ'], ['ך', 'ר'], ['ך', 'ד'], ['ע', 'צ'], ['ף', 'פ'], ['מ', 'ם'],
  ['ט', 'ס'], ['ט', 'ם'], ['ט', 'מ'], ['מ', 'ס'], ['נ', 'כ'], ['ב', 'נ'], ['ק', 'ר'], ['ק', 'ה'], ['ד', 'ה'],
];

export function bitmap(ch) {
  const def = GLYPHS[ch];
  if (!def) return null;
  const rows = Array.from({ length: ROWS }, () => []);
  const width = Math.max(...def.lines.map((l) => l.length));
  def.lines.forEach((line, i) => {
    const y = def.y0 + i;
    for (let x = 0; x < width; x++) rows[y][x] = line[x] === '#';
  });
  return { width, rows };
}

// ───────────── outline tracing ─────────────

/** Trace the pixel set into closed polygons (outer = counter-clockwise, holes = clockwise). */
function trace(rows, width) {
  const key = (x, y) => `${x},${y}`;
  const edges = new Map(); // "x,y" -> [[x2,y2], ...]
  const add = (x1, y1, x2, y2) => {
    const k = key(x1, y1);
    if (!edges.has(k)) edges.set(k, []);
    edges.get(k).push([x2, y2]);
  };
  const remove = (x1, y1, x2, y2) => {
    const list = edges.get(key(x1, y1));
    if (!list) return false;
    const i = list.findIndex(([a, b]) => a === x2 && b === y2);
    if (i < 0) return false;
    list.splice(i, 1);
    return true;
  };
  const on = (c, r) => !!rows[r]?.[c];
  // grid coordinates: x = col, y = row boundary (0..10, y grows downward)
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < width; c++) {
      if (!on(c, r)) continue;
      // font space is y-up, so "counter-clockwise" there is clockwise in this y-down grid
      const e = [
        [c, r + 1, c + 1, r + 1], // bottom edge, left to right  -> (y-up: bottom, L->R)
        [c + 1, r + 1, c + 1, r], // right edge, upward
        [c + 1, r, c, r], // top edge, right to left
        [c, r, c, r + 1], // left edge, downward
      ];
      for (const [x1, y1, x2, y2] of e) {
        if (!remove(x2, y2, x1, y1)) add(x1, y1, x2, y2); // cancel against the neighbour's opposite edge
      }
    }
  }
  const loops = [];
  for (const [startKey, list] of edges) {
    while (list.length) {
      const [sx, sy] = startKey.split(',').map(Number);
      const loop = [[sx, sy]];
      let [cx, cy] = [sx, sy];
      let guard = 0;
      for (;;) {
        const outs = edges.get(key(cx, cy));
        if (!outs || !outs.length) break;
        const [nx, ny] = outs.shift();
        if (nx === sx && ny === sy) break;
        loop.push([nx, ny]);
        [cx, cy] = [nx, ny];
        if (++guard > 5000) throw new Error('trace loop');
      }
      loops.push(loop);
    }
  }
  // drop collinear vertices
  return loops.map((loop) => {
    const out = [];
    const n = loop.length;
    for (let i = 0; i < n; i++) {
      const p = loop[(i + n - 1) % n];
      const q = loop[i];
      const r = loop[(i + 1) % n];
      const cross = (q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]);
      if (cross !== 0) out.push(q);
    }
    return out;
  });
}

function glyphFor(ch) {
  const bm = bitmap(ch);
  const path = new opentype.Path();
  for (const loop of trace(bm.rows, bm.width)) {
    loop.forEach(([x, y], i) => {
      const fx = x * PX;
      const fy = ASC - y * PX;
      if (i === 0) path.moveTo(fx, fy);
      else path.lineTo(fx, fy);
    });
    path.close();
  }
  return new opentype.Glyph({
    name: `uni${ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`,
    unicode: ch.codePointAt(0),
    advanceWidth: (bm.width + 1) * PX,
    path,
  });
}

export function buildOtf() {
  const notdef = new opentype.Glyph({
    name: '.notdef',
    advanceWidth: 700,
    path: (() => {
      const p = new opentype.Path();
      // a hollow box
      p.moveTo(100, 0); p.lineTo(600, 0); p.lineTo(600, 700); p.lineTo(100, 700); p.close();
      p.moveTo(200, 100); p.lineTo(200, 600); p.lineTo(500, 600); p.lineTo(500, 100); p.close();
      return p;
    })(),
  });
  const space = new opentype.Glyph({ name: 'space', unicode: 32, advanceWidth: 4 * PX, path: new opentype.Path() });
  const glyphs = [notdef, space, ...Object.keys(GLYPHS).map(glyphFor)];
  const font = new opentype.Font({
    familyName: 'HgramPixel',
    styleName: 'Regular',
    unitsPerEm: 1000,
    ascender: 800,
    descender: -200,
    glyphs,
    createdTimestamp: 3849984000, // fixed so the build is reproducible
  });
  // opentype.js stamps head.modified with "now"; freeze the clock so the output is byte-reproducible.
  const RealDate = globalThis.Date;
  globalThis.Date = class extends RealDate {
    constructor(...args) {
      super(...(args.length ? args : [3849984000 * 1000 - 2082844800 * 1000]));
    }
  };
  try {
    return Buffer.from(font.toArrayBuffer());
  } finally {
    globalThis.Date = RealDate;
  }
}

// ───────────── WOFF2 container (CFF, no transforms) ─────────────

const KNOWN_TAGS = ['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca', 'prep', 'CFF ', 'VORG', 'EBDT', 'EBLC', 'gasp', 'hdmx', 'kern', 'LTSH', 'PCLT', 'VDMX', 'vhea', 'vmtx', 'BASE', 'GDEF', 'GPOS', 'GSUB', 'EBSC', 'JSTF', 'MATH', 'CBDT', 'CBLC', 'COLR', 'CPAL', 'SVG ', 'sbix', 'acnt', 'avar', 'bdat', 'bloc', 'bsln', 'cvar', 'fdsc', 'feat', 'fmtx', 'fvar', 'gvar', 'hsty', 'just', 'lcar', 'mort', 'morx', 'opbd', 'prop', 'trak', 'Zapf', 'Silf', 'Glat', 'Gloc', 'Feat', 'Sill'];

function base128(n) {
  const bytes = [];
  do {
    bytes.unshift(n & 0x7f);
    n = Math.floor(n / 128);
  } while (n > 0);
  return bytes.map((b, i) => (i < bytes.length - 1 ? b | 0x80 : b));
}

export function otfToWoff2(otf) {
  const numTables = otf.readUInt16BE(4);
  const tables = [];
  for (let i = 0; i < numTables; i++) {
    const o = 12 + i * 16;
    const tag = otf.toString('latin1', o, o + 4);
    const offset = otf.readUInt32BE(o + 8);
    const length = otf.readUInt32BE(o + 12);
    tables.push({ tag, data: otf.subarray(offset, offset + length) });
  }
  tables.sort((a, b) => (a.tag < b.tag ? -1 : 1));
  const dir = [];
  for (const t of tables) {
    const idx = KNOWN_TAGS.indexOf(t.tag);
    if (idx >= 0) dir.push(idx); // transform version 0 = null transform for non-glyf/loca tables
    else dir.push(63, ...Buffer.from(t.tag, 'latin1'));
    dir.push(...base128(t.data.length));
  }
  const raw = Buffer.concat(tables.map((t) => t.data));
  const compressed = brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_FONT } });
  const pad4 = (n) => (n + 3) & ~3;
  const totalSfnt = 12 + 16 * numTables + tables.reduce((s, t) => s + pad4(t.data.length), 0);
  const head = Buffer.alloc(48);
  head.write('wOF2', 0, 'latin1');
  head.write('OTTO', 4, 'latin1');
  const dirBuf = Buffer.from(dir);
  const unpadded = 48 + dirBuf.length + compressed.length;
  const padLen = pad4(unpadded) - unpadded; // the whole file is 4-byte aligned
  const total = unpadded + padLen;
  head.writeUInt32BE(total, 8);
  head.writeUInt16BE(numTables, 12);
  head.writeUInt16BE(0, 14);
  head.writeUInt32BE(totalSfnt, 16);
  head.writeUInt32BE(compressed.length, 20);
  head.writeUInt16BE(1, 24);
  head.writeUInt16BE(0, 26);
  // meta + private block: none (all zero)
  return Buffer.concat([head, dirBuf, compressed, Buffer.alloc(padLen)]);
}

function main() {
  const here = dirname(fileURLToPath(import.meta.url));
  const outDir = join(here, '..', 'src', 'font');
  mkdirSync(outDir, { recursive: true });
  const otf = buildOtf();
  const woff2 = otfToWoff2(otf);
  writeFileSync(join(outDir, 'pixel-hebrew.woff2'), woff2);
  console.log(`pixel-hebrew.woff2: ${woff2.length} bytes (otf ${otf.length}), ${Object.keys(GLYPHS).length} glyphs`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
