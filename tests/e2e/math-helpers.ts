/**
 * Math e2e helpers (E0). Node-side and page-side helpers for the math specs.
 *
 *  - The real math registry runs here in Node (`MATH`), so a spec can compute what an exercise IS and what it
 *    must show, without a round trip to the page. It is used to pick exercises (edge cases, largest layouts),
 *    never to decide whether the app is right: assertions about the app compare the DOM and the saved state
 *    with the spec, and the spec's own correctness is the unit tests' job (independent oracles).
 *  - The v1 save fixture loader writes the T2 fixture (tests/unit/data/fixtures/v1-save.json) and the
 *    recordings it refers to into IndexedDB BEFORE the app boots.
 *
 * This file imports nothing at runtime from fixtures.ts (fixtures.ts imports it).
 */
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { createMathRegistry } from '../../src/math/index';
import { createContentRegistry } from '../../src/content/registry';
import { AUDIO_STORE, DB_VERSION, MAIN_KEY, STATE_STORE, dbName } from '../../src/data/db';
import { FACT_LADDER, MATH_LADDER } from '../../src/core/types';
import { todayKey } from '../../src/core/state';
import { blockToByte } from '../../src/world/blocks-index';
import type {
  Channel, FactItemId, FactStep, MathBiomeId, MathExerciseRef, MathExerciseSpec, MathItemId, MathLevelItemId, MathSkill, MathStep,
} from '../../src/core/types';

// ───────────── the math registry in Node ─────────────

export const MATH = createMathRegistry();
const CATALOG = MATH.catalog();

/** Every level item id, in catalog order ('m-add.1' …). */
export const LEVEL_IDS: MathLevelItemId[] = CATALOG.items.filter((i) => i.kind === 'math-level').map((i) => i.id as MathLevelItemId);
/** The 44 fact items ('f-2x2' … 'f-10x9'). */
export const FACT_IDS: FactItemId[] = CATALOG.items.filter((i) => i.kind === 'math-fact').map((i) => i.id as FactItemId);

export const isFactId = (id: string): id is FactItemId => id.startsWith('f-');

/** The ladder (steps) of an item: guided/plain/solo for levels, fact-choose/type/missing for facts. */
export function stepsOf(id: MathItemId): readonly (MathStep | FactStep)[] {
  return isFactId(id) ? FACT_LADDER : MATH_LADDER;
}

/** Level ids of one skill, easiest first. */
export function levelsOfSkill(skill: MathSkill): MathLevelItemId[] {
  return CATALOG.items
    .filter((i) => i.kind === 'math-level' && i.skill === skill)
    .sort((a, b) => (a.kind === 'math-level' && b.kind === 'math-level' ? a.order - b.order : 0))
    .map((i) => i.id as MathLevelItemId);
}

/** Item ids that belong to a biome: its levels, plus the fact group it introduces and every earlier group. */
export function biomeItemIds(biome: MathBiomeId): MathItemId[] {
  const def = CATALOG.biomes.find((b) => b.id === biome);
  if (!def) throw new Error(`unknown math biome ${biome}`);
  const levels = CATALOG.items.filter((i) => i.kind === 'math-level' && def.levels.includes(i.level)).map((i) => i.id);
  const groups = new Set<string>();
  for (const b of CATALOG.biomes) if (b.factGroup && b.order <= def.order) groups.add(b.factGroup);
  const facts = CATALOG.items.filter((i) => i.kind === 'math-fact' && groups.has(i.group)).map((i) => i.id);
  return [...levels, ...facts] as MathItemId[];
}

/** The item ids of a biome's own levels (no facts). */
export function biomeLevelIds(biome: MathBiomeId): MathLevelItemId[] {
  const def = CATALOG.biomes.find((b) => b.id === biome);
  if (!def) throw new Error(`unknown math biome ${biome}`);
  return def.levels.map((l) => `m-${l}` as MathLevelItemId);
}

/** A ref with defaults: step 'plain' (levels) or 'fact-type' (facts), seed 1. */
export function mathRef(
  itemId: MathItemId,
  o: { step?: MathStep | FactStep; seed?: number; variant?: 'recovery' } = {},
): MathExerciseRef {
  const ref: MathExerciseRef = { itemId, step: o.step ?? (isFactId(itemId) ? 'fact-type' : 'plain'), seed: o.seed ?? 1 };
  if (o.variant) ref.variant = o.variant;
  return ref;
}

/** The spec of a ref, generated in Node by the real generators (pure and deterministic). */
export function mathSpec(ref: MathExerciseRef): MathExerciseSpec {
  return MATH.generate(ref);
}

// ───────────── finding exercises with given properties ─────────────

export interface PickOpts {
  /** Used in the error message. */
  label?: string;
  items?: readonly MathItemId[];
  steps?: readonly (MathStep | FactStep)[];
  /** Seeds 1..seeds are tried (default 600). */
  seeds?: number;
  where?: (spec: MathExerciseSpec) => boolean;
  /** When set, the highest score among the matches wins; otherwise the first match wins. */
  score?: (spec: MathExerciseSpec) => number;
}
export interface Picked { ref: MathExerciseRef; spec: MathExerciseSpec }

/** Scan seeds × items × steps for an exercise; null when nothing matches. Deterministic. */
export function tryPickMathRef(o: PickOpts = {}): Picked | null {
  const items = o.items ?? LEVEL_IDS;
  const seeds = o.seeds ?? 600;
  let best: Picked | null = null;
  let bestScore = -Infinity;
  for (const itemId of items) {
    for (const step of o.steps ?? stepsOf(itemId)) {
      for (let seed = 1; seed <= seeds; seed++) {
        const ref: MathExerciseRef = { itemId, step, seed };
        const spec = mathSpec(ref);
        if (o.where && !o.where(spec)) continue;
        if (!o.score) return { ref, spec };
        const sc = o.score(spec);
        if (sc > bestScore) { bestScore = sc; best = { ref, spec }; }
      }
    }
  }
  return best;
}

export function pickMathRef(o: PickOpts = {}): Picked {
  const hit = tryPickMathRef(o);
  if (!hit) throw new Error(`no generated math exercise matches: ${o.label ?? '(unlabelled predicate)'}`);
  return hit;
}

const col = (s: MathExerciseSpec) => (s.game === 'column' ? s : null);
const levelsOf = (skill: MathSkill) => levelsOfSkill(skill);

/**
 * Review Focus #3 (edge answers) and #5 (largest layouts), found in the real generators.
 * Each entry returns an exercise, or null when the generators never produce one.
 */
export const EDGE_OPTS = {
  /** 10000 − 9999 style: the result has blank leading cells. */
  subLeadingZero: {
    label: 'subtraction with leading optional cells', items: levelsOf('sub'),
    where: (s) => (col(s)?.op === '-' && (col(s)?.leadingOptional ?? 0) > 0), score: (s) => col(s)?.leadingOptional ?? 0,
  } satisfies PickOpts,
  /** a borrow across a zero (a 0 digit that becomes 9). */
  subBorrowAcrossZero: {
    label: 'borrow across zero', items: levelsOf('sub'),
    where: (s) => col(s)?.op === '-' && col(s)!.cols.some((c) => c.top === 0 && c.topAfter === 9),
  } satisfies PickOpts,
  /** the largest vertical subtraction: most columns and borrows (5-digit with borrow blocks). */
  columnLargest: {
    label: 'largest column subtraction', items: levelsOf('sub').slice(-2), seeds: 300,
    where: (s) => col(s)?.op === '-', score: (s) => col(s)!.cols.length * 10 + col(s)!.regroupings,
  } satisfies PickOpts,
  /** a sum that is exactly 100,000 (may legitimately never be generated). */
  sumExactly100000: {
    label: 'sum exactly 100000', items: levelsOf('add').slice(-2), seeds: 1500, where: (s) => s.game === 'column' && s.answer === 100000,
  } satisfies PickOpts,
  /** the biggest tower: most rows (floors plus roof), 3-digit × 2-digit. */
  towerLargest: {
    label: 'largest tower', items: levelsOf('mul'), seeds: 300,
    where: (s) => s.game === 'tower',
    score: (s) => (s.game === 'tower' ? s.floors.length * 100 + s.a.toString().length * 10 + (s.roof ? 1 : 0) : 0),
  } satisfies PickOpts,
  /** 2/4 vs 1/2: equal fractions with different denominators. */
  compareEqual: {
    label: 'equal fractions, different denominators', items: levelsOf('cmp'), seeds: 1500,
    where: (s) => s.game === 'compare' && s.answer === 'equal' && s.left.d !== s.right.d,
  } satisfies PickOpts,
  /** a/a: the sum is a whole (fraction part 0). */
  wellWhole: {
    label: 'sum exactly 1', items: levelsOf('fadd'), seeds: 1500, where: (s) => s.game === 'well' && s.sum.n === s.sum.d,
  } satisfies PickOpts,
  /** the mixed-number well: a second well opens. */
  wellMixed: {
    label: 'mixed number answer', items: levelsOf('fadd'), seeds: 600,
    where: (s) => s.game === 'well' && s.form === 'mixed' && s.expected.whole > 0 && s.expected.n > 0,
    score: (s) => (s.game === 'well' ? s.expected.d : 0),
  } satisfies PickOpts,
  /** the sum is below 1: one well, no overflow. */
  wellProper: {
    label: 'sum below 1', items: levelsOf('fadd'), seeds: 600, where: (s) => s.game === 'well' && s.sum.n < s.sum.d,
  } satisfies PickOpts,
} as const satisfies Record<string, PickOpts>;

export type EdgeName = keyof typeof EDGE_OPTS;

/** Pick an edge exercise; with `step` only that step is searched (the exercise differs per step: the step is in the RNG). */
export function pickEdge(name: EdgeName, step?: MathStep | FactStep): Picked | null {
  const o: PickOpts = EDGE_OPTS[name];
  return tryPickMathRef(step ? { ...o, steps: [step] } : o);
}

export const EDGE = Object.fromEntries(
  (Object.keys(EDGE_OPTS) as EdgeName[]).map((n) => [n, () => pickEdge(n)]),
) as Record<EdgeName, () => Picked | null>;

// ───────────── hook contract (plan section D) ─────────────

/** Dotted paths on window.__hgram that A1 must provide. */
export const MATH_HOOKS = [
  'island', 'islandState', 'switchIsland', 'math.catalog', 'math.generate', 'math.play', 'math.learn',
  'mathTaps', 'mathWrongTap', 'fuse', 'clock.fake', 'clock.advance', 'expireFuse', 'timers', 'forceNight',
] as const;
export type MathHook = (typeof MATH_HOOKS)[number];

// ───────────── the v1 save fixture ─────────────

export const V1_FIXTURE_PATH = 'tests/unit/data/fixtures/v1-save.json';
const V1_RAW = readFileSync(V1_FIXTURE_PATH, 'utf8');

/** A fresh deep copy of the T2 fixture (a realistic v1 record). Typed loosely on purpose: it is a v1 record. */
export function v1Fixture(): any {
  return JSON.parse(V1_RAW);
}

/**
 * The T2 fixture names its words with readable ids ('w-chavera') that are not in the shipped bank, and the app drops
 * night creatures whose item no longer exists when the world mounts. A real months-old save only holds real ids, so
 * the loader rewrites the fixture's word and sentence ids to the first real meadow items (in order of first
 * appearance). Structure, counts and every other value stay as they are. Returns the record and the id map.
 */
export function v1FixtureWithRealIds(): { record: any; idMap: Record<string, string> } {
  const reg = createContentRegistry();
  const pool = (kind: 'word' | 'sentence') => reg.all().filter((i) => i.source === 'builtin' && i.kind === kind && i.biome === 'meadow').map((i) => i.id);
  const words = pool('word');
  const sentences = pool('sentence');
  const text = V1_RAW;
  const idMap: Record<string, string> = {};
  let w = 0;
  let s = 0;
  for (const m of text.matchAll(/"([ws]-[^"]+)"/g)) {
    const id = m[1]!;
    if (idMap[id]) continue;
    idMap[id] = id.startsWith('w-') ? words[w++]! : sentences[s++]!;
  }
  const out = text.replace(/"([ws]-[^"]+)"/g, (_m, id: string) => JSON.stringify(idMap[id]));
  return { record: JSON.parse(out), idMap };
}

/** Recording ids the fixture's parent lists refer to (their blobs are seeded in the audio store). */
export const V1_AUDIO_IDS: string[] = (v1Fixture().parentLists as { items: { audioId?: string }[] }[])
  .flatMap((l) => l.items.map((i) => i.audioId).filter((a): a is string => !!a));

export interface V1LoadOpts {
  /** IndexedDB namespace; default 'dev' (localhost). 'preview' needs `path: '/preview/'` and the :4175 server. */
  channel?: Channel;
  /** Same-origin folder used to run the seeding page; default '/'. */
  path?: string;
  /** Base URL of the server when it is not the config baseURL, e.g. 'http://127.0.0.1:4175'. */
  origin?: string;
  /** Change the record before it is written (e.g. hearts, an unusual night). */
  mutate?: (v1: any) => void;
  /** Seed the recordings the parent lists point to (default true). */
  audio?: boolean;
  /**
   * Put the day-bound parts of the fixture on today (default true): the ore day, the ores' day, the last daily
   * event day and the last play day. Otherwise the app's own daily refresh (yesterday's ores removed, new ore
   * spawned, a new daily event) changes the world and the events on the first boot, which is not migration.
   */
  today?: boolean;
  /**
   * Put the ore blocks the fixture lists in `explore.ores` into the world bytes (default true). The fixture lists
   * ores but its world has no ore blocks, and the app forgets ores whose block is gone when the world mounts.
   */
  placeOres?: boolean;
  /** Rewrite the fixture's invented word/sentence ids to real bank ids (default true; see v1FixtureWithRealIds). */
  realIds?: boolean;
}

/**
 * Write the v1 fixture to IndexedDB (`hgram-<channel>`) before the app boots: any old database is deleted, then
 * `main` and the recordings are written. The page used for seeding is a stub document on the app's origin
 * (a routed URL), so the app's own code never runs and cannot upgrade or overwrite the record.
 * Returns the record that was written.
 */
export async function loadV1SaveFixture(page: Page, o: V1LoadOpts = {}): Promise<any> {
  const record = o.realIds === false ? v1Fixture() : v1FixtureWithRealIds().record;
  if (o.today !== false) {
    const day = todayKey(Date.now());
    record.explore.oreDay = day;
    for (const ore of record.explore.ores) ore.day = day;
    record.events.lastDailyDay = day;
    record.stats.lastPlayDay = day;
  }
  if (o.placeOres !== false) {
    const [sx, , sz] = record.world.size as [number, number, number];
    const bytes = Buffer.from(record.world.blocks, 'base64');
    for (const ore of record.explore.ores as { block: Parameters<typeof blockToByte>[0]; x: number; y: number; z: number }[]) {
      bytes[ore.x + ore.z * sx + ore.y * sx * sz] = blockToByte(ore.block);
    }
    record.world.blocks = bytes.toString('base64');
  }
  o.mutate?.(record);
  const path = o.path ?? '/';
  const seedUrl = `${o.origin ?? ''}${path}__e2e_seed__`;
  await page.route(`**${path}__e2e_seed__`, (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>seed</title>' }));
  try {
    await page.goto(seedUrl);
    await seedIndexedDb(page, { channel: o.channel ?? 'dev', record, audioIds: o.audio === false ? [] : V1_AUDIO_IDS });
  } finally {
    await page.unroute(`**${path}__e2e_seed__`);
  }
  return record;
}

/** Delete `hgram-<channel>` and write `main` (any record) plus tiny audio blobs. The page must be on the app's origin. */
export async function seedIndexedDb(
  page: Page, a: { channel: Channel; record: unknown; audioIds?: string[]; extra?: Record<string, unknown> },
): Promise<void> {
  await page.evaluate(async (p) => {
    await new Promise<void>((res, rej) => {
      const del = indexedDB.deleteDatabase(p.db);
      del.onsuccess = () => res();
      del.onerror = () => rej(del.error);
      del.onblocked = () => rej(new Error('seed: deleteDatabase blocked (a page still has the db open)'));
    });
    const db = await new Promise<IDBDatabase>((res, rej) => {
      const r = indexedDB.open(p.db, p.version);
      r.onupgradeneeded = () => { r.result.createObjectStore(p.stateStore); r.result.createObjectStore(p.audioStore); };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    await new Promise<void>((res, rej) => {
      const tx = db.transaction([p.stateStore, p.audioStore], 'readwrite');
      tx.objectStore(p.stateStore).put(p.record, p.mainKey);
      for (const [k, v] of Object.entries(p.extra)) tx.objectStore(p.stateStore).put(v, k);
      for (const id of p.audioIds) tx.objectStore(p.audioStore).put(new Blob([new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])], { type: 'audio/webm' }), id);
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
      tx.onabort = () => rej(tx.error);
    });
    db.close();
  }, {
    db: dbName(a.channel), version: DB_VERSION, stateStore: STATE_STORE, audioStore: AUDIO_STORE, mainKey: MAIN_KEY,
    record: a.record, audioIds: a.audioIds ?? [], extra: a.extra ?? {},
  });
}

/** Read one record of a store in `hgram-<channel>` (undefined when absent); db is opened without upgrading. */
export async function idbGet(page: Page, channel: Channel, store: 'state' | 'audio', key: string): Promise<unknown> {
  return page.evaluate(async ([db, s, k]) => {
    const h = await new Promise<IDBDatabase>((res, rej) => { const r = indexedDB.open(db); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    try {
      if (!h.objectStoreNames.contains(s)) return undefined;
      return await new Promise<unknown>((res, rej) => { const g = h.transaction(s).objectStore(s).get(k); g.onsuccess = () => res(g.result); g.onerror = () => rej(g.error); });
    } finally { h.close(); }
  }, [dbName(channel), store, key] as const);
}

/** Keys of a store in `hgram-<channel>`. */
export async function idbKeys(page: Page, channel: Channel, store: 'state' | 'audio'): Promise<string[]> {
  return page.evaluate(async ([db, s]) => {
    const h = await new Promise<IDBDatabase>((res, rej) => { const r = indexedDB.open(db); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    try {
      if (!h.objectStoreNames.contains(s)) return [] as string[];
      return await new Promise<string[]>((res, rej) => { const g = h.transaction(s).objectStore(s).getAllKeys(); g.onsuccess = () => res(g.result.map(String)); g.onerror = () => rej(g.error); });
    } finally { h.close(); }
  }, [dbName(channel), store] as const);
}
