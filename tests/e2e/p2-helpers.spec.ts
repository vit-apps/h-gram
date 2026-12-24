/**
 * Self-test of the phase-2 e2e helpers (E0-P2): p2-helpers.ts, the v2 save fixture and Game.openWithV2Fixture.
 *
 *  1. Node-only: the fixture is a healthy v2 record (validateStateV2), real ids, both islands, deterministic and equal to
 *     what buildV2Record() builds; the phase-2 level tables; the finders skip PLACEHOLDER(p2) stubs instead of throwing.
 *  2. Browser, no phase-2 hooks needed: the loader seeds IndexedDB before boot and the real app opens the v2 fixture.
 *  3. Browser, driver plumbing against stub hooks installed into the page (start/result, missing-hook errors).
 *  4. Browser, needs the A2 hooks and the U-games: skipped with a visible annotation while they have not landed.
 *     Set E2E_REQUIRE_HOOKS=1 to make a missing hook a failure instead of a skip.
 *
 * Regenerate the fixture: HG_WRITE_V2_FIXTURE=1 npx playwright test tests/e2e/p2-helpers.spec.ts -g "fixture file"
 */
import { test, expect, tid, Game } from './fixtures';
import { createContentRegistry } from '../../src/content/registry';
import { restoreState, upgradeV2, validateState, validateStateV2 } from '../../src/data/save';
import { MATH } from './math-helpers';
import {
  P2_BIOME_LEVELS, P2_BOSS_SLOTS, P2_EXTENDED_LEVELS, P2_FORMS, P2_GAME_LEVELS, P2_HOOKS, P2_TID, V2_AUDIO_IDS,
  availableP2Games, buildV2Record, isRegistered, loadV2SaveFixture, p2, tryGenerate, tryP2Game, tryPickP2, v2Fixture, writeV2Fixture,
} from './p2-helpers';
import { mathRef } from './math-helpers';
import { CITADEL_STATIONS } from '../../src/core/types';

const REQUIRE_HOOKS = process.env.E2E_REQUIRE_HOOKS === '1';
const WRITE = process.env.HG_WRITE_V2_FIXTURE === '1';

// ───────────── 1. Node only ─────────────

test.describe('v2 save fixture (node)', () => {
  test('the fixture file equals buildV2Record() (regenerate with HG_WRITE_V2_FIXTURE=1)', () => {
    if (WRITE) writeV2Fixture();
    expect(v2Fixture()).toEqual(JSON.parse(JSON.stringify(buildV2Record())));
  });

  test('is a healthy v2 record: validateStateV2 accepts it, validateState (v3) and v1 shapes do not', () => {
    const v2 = v2Fixture();
    expect(v2.version).toBe(2);
    expect(validateStateV2(v2)).toBe(true);
    expect(validateState(v2)).toBe(false);
    for (const k of ['table', 'citadel', 'mathGates']) expect(v2, `${k} is a v3 section`).not.toHaveProperty(k);
    const v3 = upgradeV2(v2);
    expect(v3.version).toBe(3);
    expect(validateState(v3)).toBe(true);
    const r = restoreState(v2);
    expect(r).toMatchObject({ fromV1: false, fromV2: true, repaired: false });
  });

  test('both islands: the word island is current, the math island is parked with a night, drops and an order day', () => {
    const v2 = v2Fixture();
    expect(v2.currentIsland).toBe('word');
    const math = v2.parked.math;
    expect(math).toBeTruthy();
    expect(v2.parked.word).toBeUndefined();
    expect(math.world.size).toEqual([32, 16, 32]); // the phase-1 math grid
    expect(Buffer.from(math.world.blocks, 'base64').some((b: number) => b !== 0)).toBe(true);
    expect(math.biomes).toEqual({
      unlocked: ['quarry', 'canyon', 'valley', 'towers', 'wells'], current: 'wells', bossesBeaten: ['quarry', 'canyon', 'valley'],
    });
    expect(math.night.active).toBe(true);
    expect(math.night.fast).toEqual(['f-3x7']);
    expect(math.night.mobs).toEqual(expect.arrayContaining(math.night.fast));
    expect(math.explore.drops.length).toBeGreaterThanOrEqual(2);
    expect(math.explore.miningRoundsDone).toBe(9);
    expect(math.orderDay).toBe('2026-12-20');
    // the word island is the v1 fixture's, unchanged in shape
    expect(v2.biomes.current).toBe('forest');
    expect(v2.parentLists.length).toBeGreaterThanOrEqual(2);
    expect(v2.profile.name).toBe('נועה');
    expect(v2.skins).toEqual(expect.arrayContaining(['digit-miner', 'canyon-ranger', 'rail-rider']));
  });

  test('every id is real: bank words and sentences, math levels and facts of phase 1 (never f-10x10)', () => {
    const v2 = v2Fixture();
    const reg = createContentRegistry();
    const catalog = new Set<string>(MATH.catalog().items.map((i) => i.id));
    const ids = new Set<string>([...Object.keys(v2.progress), ...v2.night.mobs, ...v2.parked.math.night.mobs, ...v2.parked.math.night.pendingMisses]);
    const bad: string[] = [];
    for (const id of ids) {
      if (/^[ws]-/.test(id)) { if (!reg.get(id)) bad.push(id); }
      else if (/^[mf]-/.test(id)) { if (!catalog.has(id)) bad.push(id); }
    }
    expect(bad).toEqual([]);
    expect(Object.keys(v2.progress).filter((i) => i.startsWith('f-')).length).toBeGreaterThan(20);
    expect(Object.keys(v2.progress).filter((i) => i.startsWith('m-')).length).toBeGreaterThanOrEqual(8);
    expect(v2.progress['f-10x10']).toBeUndefined();
    for (const k of Object.keys(v2.progress)) {
      if (/^m-(add|sub)\.[78]$|^m-(rect|poly|ops|word|round|fsub|fmix)\./.test(k)) throw new Error(`${k} is a phase-2 level in a phase-1 save`);
    }
  });

  test('fact progress covers every table tier (stone, iron, gold) and a due and a resting fact', () => {
    const v2 = v2Fixture();
    const facts = Object.entries(v2.progress).filter(([id]) => id.startsWith('f-')) as [string, { level: number; box: number; due: number; seen: number }][];
    expect(facts.some(([, p]) => p.level >= 2 && p.box >= 4)).toBe(true); // gold
    expect(facts.some(([, p]) => p.level >= 2 && p.box >= 2 && p.box < 4)).toBe(true); // iron
    expect(facts.some(([, p]) => p.level >= 2 && p.box < 2)).toBe(true); // stone
    expect(facts.some(([, p]) => p.level < 2)).toBe(true); // seen only
    expect(facts.some(([, p]) => p.due < 1_800_000_000_000)).toBe(true);
    expect(facts.some(([, p]) => p.due >= 1_800_000_000_000)).toBe(true);
  });

  test('v2Fixture() returns independent clones; building twice gives the same record', () => {
    const a = v2Fixture();
    a.hearts = 1;
    expect(v2Fixture().hearts).not.toBe(1);
    expect(buildV2Record()).toEqual(buildV2Record());
    expect(V2_AUDIO_IDS).toEqual(['rec-l1-0', 'rec-l1-1', 'rec-l2-0']);
  });
});

test.describe('phase-2 ids and finders (node)', () => {
  test('the level tables follow plan section A.6', () => {
    expect(P2_GAME_LEVELS.rect).toHaveLength(8);
    expect(P2_GAME_LEVELS.poly).toHaveLength(9);
    expect(P2_GAME_LEVELS.ops).toHaveLength(5);
    expect(P2_GAME_LEVELS.round).toHaveLength(4);
    expect(P2_GAME_LEVELS.word).toHaveLength(6);
    expect(P2_GAME_LEVELS.order).toEqual(['m-cmp.8']);
    expect(P2_BIOME_LEVELS.falls).toHaveLength(11);
    expect(P2_BIOME_LEVELS.village).toHaveLength(11);
    for (const [b, slots] of Object.entries(P2_BOSS_SLOTS)) {
      expect(slots, b).toHaveLength(6);
      for (const s of slots) expect(P2_BIOME_LEVELS[b as keyof typeof P2_BIOME_LEVELS], `${s} in ${b}`).toContain(s);
    }
    expect(P2_EXTENDED_LEVELS.column).toEqual(['m-add.7', 'm-sub.7', 'm-add.8', 'm-sub.8']);
  });

  test('finders skip stubs and unknown items instead of throwing', () => {
    expect(tryGenerate(mathRef('m-add.1' as never, { step: 'plain', seed: 1 }))).not.toBeNull();
    expect(tryGenerate(mathRef('m-nonexistent.9' as never))).toBeNull();
    expect(tryPickP2({ items: ['m-nonexistent.9' as never], where: () => true })).toBeNull();
    expect(() => tryP2Game('rect')).not.toThrow();
    for (const f of Object.values(P2_FORMS)) expect(() => f()).not.toThrow();
    const reg = P2_GAME_LEVELS.rect.filter(isRegistered).length;
    test.info().annotations.push({ type: 'note', description: `phase-2 games with real generators now: ${availableP2Games().join(', ') || 'none'}; rect levels registered: ${reg}/8` });
  });

  test('a picked exercise really has the asked-for property and replays the same', () => {
    for (const kind of availableP2Games()) {
      const hit = tryP2Game(kind)!;
      expect(hit.spec.game).toBe(kind);
      expect(tryGenerate(hit.ref)).toEqual(hit.spec);
    }
    for (const [name, f] of Object.entries(P2_FORMS)) {
      const hit = f();
      if (hit) expect(tryGenerate(hit.ref), name).toEqual(hit.spec);
    }
  });

  test('the hook list names every hook of plan section D', () => {
    expect(P2_HOOKS).toEqual(expect.arrayContaining(['table.view', 'table.craft', 'jump.start', 'citadel.play', 'citadelTaps', 'save.loadRecord', 'mathPart']));
    expect(new Set(P2_HOOKS).size).toBe(P2_HOOKS.length);
    expect(CITADEL_STATIONS).toHaveLength(6);
  });
});

// ───────────── 2. the loader and the real app (no phase-2 hooks needed) ─────────────

test.describe('v2 save fixture loader', () => {
  test('seeds IndexedDB before the app boots: main and the recordings, nothing else', async ({ game, page }) => {
    const written = await loadV2SaveFixture(page);
    expect(await game.idbKeys('state')).toEqual(['main']);
    expect(await game.idbGet('main')).toEqual(written);
    expect(written.version).toBe(2);
    expect((await game.idbKeys('audio')).sort()).toEqual([...V2_AUDIO_IDS]);
  });

  test('today puts the day-bound parts on the current day; mutate changes the record; both are optional', async ({ game, page }) => {
    const d = new Date();
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const stable = await loadV2SaveFixture(page, { mutate: (v2) => { v2.hearts = 2; } });
    expect(stable.stats.lastPlayDay).toBe(key);
    expect(stable.events.lastDailyDay).toBe(key);
    expect(stable.explore.oreDay).toBe(key);
    expect(((await game.idbGet('main')) as { hearts: number }).hearts).toBe(2);
    const raw = await loadV2SaveFixture(page, { today: false });
    expect(raw).toEqual(v2Fixture());
    const fresh = await loadV2SaveFixture(page, { fresh: true, today: false });
    expect(fresh).toEqual(JSON.parse(JSON.stringify(buildV2Record())));
  });

  test('loading twice replaces the old database (no leftovers such as backup-v2)', async ({ game, page }) => {
    await loadV2SaveFixture(page);
    await page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((res) => { const r = indexedDB.open('hgram-dev'); r.onsuccess = () => res(r.result); });
      await new Promise<void>((res) => { const tx = db.transaction('state', 'readwrite'); tx.objectStore('state').put({ x: 1 }, 'backup-v2'); tx.oncomplete = () => res(); });
      db.close();
    });
    expect(await game.idbKeys('state')).toContain('backup-v2');
    await loadV2SaveFixture(page);
    expect(await game.idbKeys('state')).toEqual(['main']);
  });

  test('openWithV2Fixture boots the real app on the fixture: both islands intact, nothing corrupt', async ({ game }) => {
    const v2 = await game.openWithV2Fixture();
    expect(await game.screen()).toBe('world');
    const st = await game.state();
    expect(st.profile).toEqual(v2.profile);
    expect(st.hearts).toBe(v2.hearts);
    expect(st.inventory).toEqual(v2.inventory);
    expect(st.currentIsland).toBe('word');
    expect(st.world.blocks).toBe(v2.world.blocks); // byte-identical: the boot must not touch the child's world
    expect(st.night.mobs).toEqual(v2.night.mobs);
    expect(st.parentLists.map((l: { id: string }) => l.id)).toEqual(v2.parentLists.map((l: { id: string }) => l.id));
    // the parked math island and the shared math progress survive the boot (and any upgrade) untouched
    expect(st.parked.math.world.blocks).toBe(v2.parked.math.world.blocks);
    expect(st.parked.math.biomes).toEqual(v2.parked.math.biomes);
    expect(st.parked.math.night).toEqual(v2.parked.math.night);
    expect(st.parked.math.explore.drops).toEqual(v2.parked.math.explore.drops);
    expect(st.parked.math.orderDay).toBe(v2.parked.math.orderDay);
    for (const id of ['m-add.1', 'f-3x7', 'f-2x9', 'f-10x6']) expect(st.progress[id], id).toEqual(v2.progress[id]);
    expect(st.heartPoints).toBe(v2.heartPoints);
    expect(st.skins).toEqual(expect.arrayContaining(v2.skins));
    expect((await game.idbKeys('state')).filter((k) => k.startsWith('corrupt-'))).toEqual([]);
    if (st.version === 3) {
      // a phase-2 build: the one-time copy of the v2 record, then the three new sections at their defaults
      await expect.poll(async () => (await game.idbKeys('state')).includes('backup-v2')).toBe(true);
      expect(await game.idbGet('backup-v2')).toEqual(v2);
      expect(st.table.rowsCrafted).toEqual([]);
      expect(st.citadel.keys).toBe(0);
      expect(st.mathGates.awakened ?? []).toEqual([]);
    } else {
      expect(st.version).toBe(2);
      test.info().annotations.push({ type: 'note', description: 'the served build is phase 1 (save v2): rebuild dist for the v3 checks' });
    }
  });

  test('the child can switch to the parked math island and it is the one in the fixture', async ({ game }) => {
    await game.openWithV2Fixture();
    const v2 = v2Fixture();
    await game.switchIsland('math', { viaUi: true });
    const w = await game.world();
    expect(w.island).toBe('math');
    const st = await game.state();
    // the switch reconciles the unlocks under today's catalog (plan A2, core reconcileUnlocks): it only adds biomes
    expect(st.biomes.current).toBe(v2.parked.math.biomes.current);
    expect(st.biomes.bossesBeaten).toEqual(v2.parked.math.biomes.bossesBeaten);
    expect(st.biomes.unlocked).toEqual(expect.arrayContaining(v2.parked.math.biomes.unlocked));
    expect(st.night.active).toBe(true);
    expect(st.explore.miningRoundsDone).toBe(9);
    expect(st.orderDay).toBe(v2.parked.math.orderDay);
    expect(st.parked.word.biomes).toEqual(v2.biomes);
  });
});

// ───────────── 3. driver plumbing against stub hooks ─────────────

test.describe('P2 driver (stub hooks installed in the page)', () => {
  test('a missing hook fails with its name, never with "is not a function"', async ({ game }) => {
    await game.open();
    const p = p2(game);
    const missing = await p.missingHooks(['table.view', 'no.such.hook']);
    expect(missing).toContain('no.such.hook');
    await game.page.evaluate(() => { delete (window as any).__hgram.table; delete (window as any).__hgram.jump; });
    await expect(p.tableView()).rejects.toThrow(/table\.view/);
    await expect(p.start('x', 'jump.start', 'towers')).rejects.toThrow(/jump\.start/);
  });

  test('start/result: an async hook runs without blocking, resolves later; a rejection surfaces with its message', async ({ game, page }) => {
    await game.open();
    const p = p2(game);
    await page.evaluate(() => {
      const hg = (window as any).__hgram;
      hg.jump = { start: (b: string) => new Promise((res) => setTimeout(() => res([{ correct: true, biome: b }]), 150)) };
      hg.citadel = { ...(hg.citadel ?? {}), play: () => Promise.reject(new Error('boom')) };
    });
    await p.start('jump', 'jump.start', 'towers');
    const early = await page.evaluate(() => (window as any).__p2.jump);
    expect(early).toBeNull(); // not resolved yet: start() did not wait
    expect(await p.result<{ biome: string }[]>('jump')).toEqual([{ correct: true, biome: 'towers' }]);
    await p.start('play', 'citadel.play', 'bridge', 'stone');
    await expect(p.result('play')).rejects.toThrow(/boom/);
  });

  test('hook wrappers pass their arguments through (learnFacts, unlock, beat, citadel setup, mathPart, loadRecord)', async ({ game, page }) => {
    await game.open();
    const p = p2(game);
    await page.evaluate(() => {
      const hg = (window as any).__hgram;
      const log: unknown[][] = [];
      (window as any).__log = log;
      hg.math = { ...hg.math, learnFacts: (...a: unknown[]) => log.push(['learnFacts', ...a]), unlock: (...a: unknown[]) => log.push(['unlock', ...a]), beat: (...a: unknown[]) => log.push(['beat', ...a]) };
      hg.citadel = { ...(hg.citadel ?? {}), open: (...a: unknown[]) => log.push(['open', ...a]), keys: (...a: unknown[]) => log.push(['keys', ...a]), state: () => ({ keys: 2 }) };
      hg.mathPart = (...a: unknown[]) => { log.push(['mathPart', ...a]); return { ok: true }; };
      hg.save = { ...(hg.save ?? {}), loadRecord: async (...a: unknown[]) => { log.push(['loadRecord', ...a]); } };
      hg.gates = () => ({ jump: {}, rematchWon: [], awakened: [] });
    });
    await p.learnRows([5], 2);
    await p.unlockMath(['towers']);
    await p.beatMath(['valley']);
    await p.citadelOpen(['bridge', 'duel']);
    await p.citadelKeys(3);
    expect(await p.mathPart(1, [2, 3])).toEqual({ ok: true });
    await p.loadRecord({ version: 3 });
    expect(await p.citadelState()).toEqual({ keys: 2 });
    expect(await p.gates()).toEqual({ jump: {}, rematchWon: [], awakened: [] });
    const log = (await page.evaluate(() => (window as any).__log)) as unknown[][];
    expect(log[0]![0]).toBe('learnFacts');
    expect((log[0]![1] as string[]).sort()).toEqual(['f-10x5', 'f-2x5', 'f-3x5', 'f-4x5', 'f-5x5', 'f-5x6', 'f-5x7', 'f-5x8', 'f-5x9'].sort());
    expect(log[0]![2]).toBe(2);
    expect(log.slice(1)).toEqual([
      ['unlock', ['towers']], ['beat', ['valley']], ['open', ['bridge', 'duel']], ['keys', 3], ['mathPart', 1, [2, 3]], ['loadRecord', { version: 3 }],
    ]);
  });

  test('rowFacts gives the nine facts of a table row, tens included', async ({ game }) => {
    const p = p2(game);
    expect(p.rowFacts(10).sort()).toEqual(['f-10x10', 'f-10x2', 'f-10x3', 'f-10x4', 'f-10x5', 'f-10x6', 'f-10x7', 'f-10x8', 'f-10x9'].sort());
    expect(p.rowFacts(2)).toEqual(['f-2x2', 'f-2x3', 'f-2x4', 'f-2x5', 'f-2x6', 'f-2x7', 'f-2x8', 'f-2x9', 'f-10x2']);
  });
});

// ───────────── 4. the real hooks and games (skipped until they land) ─────────────

test.describe('phase-2 hooks and real taps', () => {
  let missing: string[] = [];
  test.beforeAll(async ({ browser }) => {
    const ctx = await browser.newContext({ baseURL: 'http://127.0.0.1:4173/' });
    const page = await ctx.newPage();
    const probe = new Game(page);
    await probe.open({ fakeclock: true });
    missing = await p2(probe).missingHooks();
    await ctx.close();
  });
  const need = (game: Game, why: string) => {
    if (missing.length) {
      const msg = `A2 phase-2 hooks missing (${why}): ${missing.join(', ')}`;
      if (REQUIRE_HOOKS) throw new Error(msg);
      test.skip(true, msg);
    }
    return p2(game);
  };

  test('the whole phase-2 hook contract of plan section D is present', async ({ game }) => {
    await game.open();
    const p = need(game, 'contract');
    expect(await p.missingHooks()).toEqual([]);
  });

  test('table: a fresh math island shows the foundation; learned row 5 is ready; the table screen opens and lists it', async ({ game }) => {
    await game.open();
    const p = need(game, 'table');
    await game.switchIsland('math');
    await p.giveFoundation();
    const v0 = await p.tableView();
    expect(v0.cells).toHaveLength(100);
    expect(v0.lit).toBeGreaterThanOrEqual(19);
    await p.learnRows([5], 2);
    expect((await p.tableView()).readyRows).toContain(5);
    await p.openTableScreen();
    await game.page.locator(tid(P2_TID.tableRow(5))).tap();
    await expect(game.page.locator(tid(P2_TID.tableCraft))).toBeEnabled();
  });

  test('citadel: setup hooks open stations and keys; the hub lists them', async ({ game }) => {
    await game.open();
    const p = need(game, 'citadel');
    await p.citadelOpen(['bridge']);
    await p.citadelKeys(2);
    const st = await p.citadelState();
    expect(st.opened).toContain('bridge');
    expect(st.keys).toBe(2);
    await game.go('citadel');
    await expect(game.page.locator(tid(P2_TID.citadelStation('bridge')))).toBeVisible();
  });

  test('every available new math game: real taps solve it, partResults has one entry per part', async ({ game }) => {
    await game.open({ fakeclock: true });
    const p = need(game, 'math play');
    const kinds = availableP2Games();
    test.skip(kinds.length === 0, 'no phase-2 game has a real generator yet');
    for (const kind of kinds) {
      const hit = tryP2Game(kind)!;
      await game.switchIsland('math');
      const run = await p.playMathByTaps(hit.ref);
      expect(run.outcome.correct, `${kind} ${hit.ref.itemId}`).toBe(true);
      expect(run.taps.length).toBeGreaterThan(0);
      if (run.outcome.partResults) expect(run.outcome.partResults.every(Boolean)).toBe(true);
    }
  });
});
