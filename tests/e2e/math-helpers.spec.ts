/**
 * Self-test of the math e2e helpers (E0): fixtures.ts (Game) and math-helpers.ts.
 *
 * Three groups:
 *  1. Node-only: URL builder, refs, the exercise finder over the real generators, the v1 fixture reader.
 *  2. Browser, no A1 hooks needed: the v1 save fixture is written to IndexedDB before boot and read by the app.
 *  3. Browser, needs the A1 hooks (plan section D) and the U-games: island switching, real-tap solutions for all
 *     five games, the fake clock and the fuse. They skip with a visible annotation while A1 has not landed.
 *     Set E2E_REQUIRE_MATH_HOOKS=1 (the Wave 3 gate) and a missing hook fails instead of skipping.
 */
import { test, expect, tid, gameUrl, Game } from './fixtures';
import {
  EDGE, FACT_IDS, LEVEL_IDS, MATH, MATH_HOOKS, V1_AUDIO_IDS, biomeItemIds, v1FixtureWithRealIds, loadV1SaveFixture, mathRef, mathSpec,
  EDGE_OPTS, pickMathRef, stepsOf, tryPickMathRef, v1Fixture, type PickOpts, type Picked,
} from './math-helpers';
import { stressCases } from './math-e2-helpers';
import type { MathItemId } from '../../src/core/types';
import { createContentRegistry } from '../../src/content/registry';

const REQUIRE_HOOKS = process.env.E2E_REQUIRE_MATH_HOOKS === '1';

// ───────────── 1. Node-only ─────────────

test.describe('node-only helpers', () => {
  test('gameUrl keeps the existing URL shape and adds fakeclock and extras', () => {
    expect(gameUrl('/', {})).toBe('/?testhooks=1&seed=7');
    expect(gameUrl('/preview/', { seed: 3 })).toBe('/preview/?testhooks=1&seed=3');
    expect(gameUrl('/', { seed: 7, fakeclock: true })).toBe('/?testhooks=1&seed=7&fakeclock=1');
    expect(gameUrl('/', { fakeclock: false })).not.toContain('fakeclock');
    expect(gameUrl('/', { query: { x: 'a b', y: 2 } })).toBe('/?testhooks=1&seed=7&x=a+b&y=2');
  });

  test('catalog helpers match the plan: 44 facts (45 with phase 2 f-10x10), level ids unique, every biome item exists', () => {
    expect([44, 45]).toContain(FACT_IDS.length);
    expect(FACT_IDS.includes('f-10x10')).toBe(FACT_IDS.length === 45);
    expect(new Set(FACT_IDS).size).toBe(FACT_IDS.length);
    expect(LEVEL_IDS.length).toBeGreaterThanOrEqual(20);
    expect(new Set(LEVEL_IDS).size).toBe(LEVEL_IDS.length);
    for (const id of [...LEVEL_IDS, ...FACT_IDS]) expect(MATH.get(id), id).toBeTruthy();
    const quarry = biomeItemIds('quarry');
    expect(quarry).toContain('m-add.1');
    expect(quarry).toContain('f-2x5'); // group A opens in the quarry
    expect(quarry).not.toContain('f-6x7');
    expect(biomeItemIds('valley')).toContain('f-6x7');
  });

  test('stepsOf and mathRef pick the right ladder and a default step', () => {
    expect(stepsOf('m-add.1')).toEqual(['guided', 'plain', 'solo']);
    expect(stepsOf('f-3x7')).toEqual(['fact-choose', 'fact-type', 'fact-missing']);
    expect(mathRef('m-add.1')).toEqual({ itemId: 'm-add.1', step: 'plain', seed: 1 });
    expect(mathRef('f-3x7')).toEqual({ itemId: 'f-3x7', step: 'fact-type', seed: 1 });
    expect(mathRef('m-add.1', { step: 'guided', seed: 9, variant: 'recovery' }))
      .toEqual({ itemId: 'm-add.1', step: 'guided', seed: 9, variant: 'recovery' });
  });

  test('mathSpec is deterministic and its game matches the skill', () => {
    // phase 2 adds fsub/fmix (the well), round, rect, poly, ops, word; cmp.8 is the order game
    const games: Record<string, string> = {
      add: 'column', sub: 'column', mul: 'tower', cmp: 'compare', fadd: 'well', fsub: 'well', fmix: 'well',
      round: 'round', rect: 'rect', poly: 'poly', ops: 'ops', word: 'word',
    };
    for (const id of LEVEL_IDS) {
      const skill = id.slice(2).split('.')[0]!;
      const ref = mathRef(id, { seed: 5 });
      let a;
      try { a = mathSpec(ref); } catch (e) {
        if (String((e as Error).message).includes('PLACEHOLDER(p2)')) continue; // a phase-2 generator that has not landed yet
        throw e;
      }
      expect(a.game, id).toBe(id === 'm-cmp.8' ? 'order' : games[skill]);
      expect(mathSpec(ref), id).toEqual(a);
    }
    expect(mathSpec(mathRef('f-4x6', { seed: 2 })).game).toBe('fact');
  });

  test('pickMathRef finds matching exercises and throws a useful error otherwise', () => {
    const { ref, spec } = pickMathRef({ label: 'any subtraction', items: ['m-sub.1'], where: (s) => s.game === 'column' && s.op === '-' });
    expect(ref.itemId).toBe('m-sub.1');
    expect(spec.game).toBe('column');
    expect(tryPickMathRef({ items: ['m-add.1'], seeds: 20, where: () => false })).toBeNull();
    expect(() => pickMathRef({ label: 'impossible', items: ['m-add.1'], seeds: 20, where: () => false })).toThrow(/impossible/);
  });

  test('the edge exercises of Review Focus #3 and #5 exist in the generators', () => {
    const missing: string[] = [];
    for (const [name, find] of Object.entries(EDGE) as [string, () => Picked | null][]) {
      const hit = find();
      if (!hit) { missing.push(name); continue; }
      expect(mathSpec(hit.ref), name).toEqual(hit.spec);
    }
    // 100,000 exactly may legitimately not be produced; everything else is required.
    expect(missing.filter((m) => m !== 'sumExactly100000')).toEqual([]);
    if (missing.includes('sumExactly100000')) test.info().annotations.push({ type: 'note', description: 'no generated sum is exactly 100000' });

    const lz = EDGE.subLeadingZero()!.spec;
    expect(lz.game === 'column' && lz.leadingOptional).toBeGreaterThan(0);
    const eq = EDGE.compareEqual()!.spec;
    expect(eq.game === 'compare' && eq.answer).toBe('equal');
    const whole = EDGE.wellWhole()!.spec;
    expect(whole.game === 'well' && whole.sum.n === whole.sum.d).toBe(true);
    const mixed = EDGE.wellMixed()!.spec;
    expect(mixed.game === 'well' && mixed.form).toBe('mixed');
    const tower = EDGE.towerLargest()!.spec;
    expect(tower.game === 'tower' && tower.floors.length).toBeGreaterThanOrEqual(2);
  });

  test('stress cases are the labelled edge at the step they are opened at (not only at the step they were found at)', () => {
    // The exercise is not the same at every step: compare and well put the step into the RNG, sub.4 guided has other
    // params. So each stress case must satisfy its edge predicate at its own step.
    const cases = stressCases();
    const labelled = cases.filter((c) => c.edge);
    expect(labelled.length).toBeGreaterThanOrEqual(8);
    const bad: string[] = [];
    for (const c of labelled) {
      const where: PickOpts["where"] = EDGE_OPTS[c.edge!].where;
      if (!where) { bad.push(`${c.name}: edge ${c.edge} has no predicate`); continue; }
      if (!where(mathSpec(c.ref))) bad.push(`${c.name}: ${JSON.stringify(c.ref)} does not satisfy ${c.edge}`);
    }
    expect(bad).toEqual([]);
    // the same labelled edge at two steps is allowed to be two different exercises, and each is replayable
    for (const c of labelled) expect(mathSpec(c.ref), c.name).toEqual(mathSpec(c.ref));
    // equal fractions really are equal; borrow across zero really has a 0 that lends
    const eq = labelled.filter((c) => c.edge === 'compareEqual');
    expect(eq.length).toBeGreaterThan(0);
    for (const c of eq) {
      const s = mathSpec(c.ref);
      expect(s.game === 'compare' && s.left.n * s.right.d === s.right.n * s.left.d && s.left.d !== s.right.d, c.name).toBe(true);
    }
    const bz = labelled.filter((c) => c.edge === 'subBorrowAcrossZero');
    expect(bz.length).toBeGreaterThan(0);
    for (const c of bz) {
      const s = mathSpec(c.ref);
      expect(s.game === 'column' && s.cols.some((k) => k.top === 0 && k.topAfter === 9), c.name).toBe(true);
    }
  });

  test('real-id rewrite: every word and sentence id exists in the bank, the structure is unchanged', () => {
    const raw = v1Fixture();
    const { record, idMap } = v1FixtureWithRealIds();
    const reg = createContentRegistry();
    for (const [from, to] of Object.entries(idMap)) {
      expect(reg.get(from), `${from} is invented`).toBeUndefined();
      expect(reg.get(to), `${to} must be real`).toBeTruthy();
    }
    expect(Object.keys(record.progress).length).toBe(Object.keys(raw.progress).length);
    expect(record.night.mobs.length).toBe(raw.night.mobs.length);
    expect(record.night.mobs.filter((m: string) => m.startsWith('p-'))).toEqual(['p-l1-1']); // parent ids untouched
    expect(new Set(Object.values(idMap)).size).toBe(Object.keys(idMap).length);
    expect(JSON.stringify(record).replace(/"[ws]-[^"]+"/g, '""')).toBe(JSON.stringify(raw).replace(/"[ws]-[^"]+"/g, '""'));
  });

  test('the v1 fixture is a healthy realistic v1 save and each call returns an independent clone', () => {
    const a = v1Fixture();
    expect(a.version).toBe(1);
    expect(a.stats.totalCorrect).toBe(23);
    expect(a.parentLists.length).toBeGreaterThanOrEqual(2);
    expect(V1_AUDIO_IDS).toEqual(['rec-l1-0', 'rec-l1-1', 'rec-l2-0']);
    a.hearts = 1;
    expect(v1Fixture().hearts).toBe(4);
  });
});

// ───────────── 2. v1 fixture through IndexedDB (no A1 hooks needed) ─────────────

test.describe('v1 save fixture loader', () => {
  test('seeds IndexedDB before the app boots: main, recordings, nothing else', async ({ game, page }) => {
    const written = await loadV1SaveFixture(page);
    const keys = await game.idbKeys('state');
    expect(keys).toEqual(['main']);
    const main = await game.idbGet('main');
    expect(main).toEqual(written);
    expect(written.version).toBe(1);
    expect((await game.idbKeys('audio')).sort()).toEqual([...V1_AUDIO_IDS]);
    const blob = await page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((res, rej) => { const r = indexedDB.open('hgram-dev'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
      const b = await new Promise<Blob>((res, rej) => { const g = db.transaction('audio').objectStore('audio').get('rec-l1-0'); g.onsuccess = () => res(g.result); g.onerror = () => rej(g.error); });
      db.close();
      return { size: b.size, type: b.type };
    });
    expect(blob.size).toBeGreaterThan(0);
    expect(blob.type).toMatch(/^audio\//);
  });

  test('mutate lets a test change the record before it is written', async ({ game, page }) => {
    await loadV1SaveFixture(page, { mutate: (v1) => { v1.hearts = 2; v1.stats.totalCorrect = 7; } });
    const main = (await game.idbGet('main')) as { hearts: number; stats: { totalCorrect: number } };
    expect(main.hearts).toBe(2);
    expect(main.stats.totalCorrect).toBe(7);
  });

  test('today and placeOres make the record boot-stable; both can be turned off', async ({ game, page }) => {
    const today = new Date();
    const key = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const stable = await loadV1SaveFixture(page);
    expect(stable.explore.oreDay).toBe(key);
    expect(stable.events.lastDailyDay).toBe(key);
    expect(stable.stats.lastPlayDay).toBe(key);
    const raw = v1Fixture();
    expect(Buffer.from(stable.world.blocks, 'base64').filter((b: number) => b !== 0).length)
      .toBe(Buffer.from(raw.world.blocks, 'base64').filter((b: number) => b !== 0).length + stable.explore.ores.length);
    const asIs = await loadV1SaveFixture(page, { today: false, placeOres: false, realIds: false });
    expect(asIs).toEqual(raw);
    expect(await game.idbGet('main')).toEqual(raw);
  });

  test('loading twice replaces the old database (no leftovers such as backup-v1)', async ({ game, page }) => {
    await loadV1SaveFixture(page);
    await page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((res) => { const r = indexedDB.open('hgram-dev'); r.onsuccess = () => res(r.result); });
      await new Promise<void>((res) => { const tx = db.transaction('state', 'readwrite'); tx.objectStore('state').put({ x: 1 }, 'backup-v1'); tx.oncomplete = () => res(); });
      db.close();
    });
    expect(await game.idbKeys('state')).toContain('backup-v1');
    await loadV1SaveFixture(page);
    expect(await game.idbKeys('state')).toEqual(['main']);
  });

  test('openWithV1Fixture boots the real app on the fixture: world screen, the child\'s data intact', async ({ game }) => {
    const v1 = await game.openWithV1Fixture();
    expect(await game.screen()).toBe('world');
    const st = await game.state();
    expect(st.profile).toEqual(v1.profile);
    expect(st.hearts).toBe(v1.hearts);
    expect(st.inventory).toEqual(v1.inventory);
    expect(st.parentLists.map((l: { id: string }) => l.id)).toEqual(v1.parentLists.map((l: { id: string }) => l.id));
    expect(st.night.mobs).toEqual(v1.night.mobs);
    expect(st.world.blocks).toBe(v1.world.blocks); // byte-identical: nothing on boot may touch the child's world
    expect(st.explore.drops).toEqual(v1.explore.drops);
    expect(st.explore.ores).toEqual(v1.explore.ores);
    expect(st.events.pending).toEqual(v1.events.pending);
    expect(st.biomes).toEqual(v1.biomes);
    expect(st.stats.totalCorrect).toBe(23);
    if (st.version === 2) {
      expect(st.currentIsland).toBe('word');
      expect(st.parked).toEqual({});
      // the one-time backup of the v1 record is written before the first v2 write
      await expect.poll(async () => (await game.idbKeys('state')).includes('backup-v1')).toBe(true);
      expect(await game.idbGet('backup-v1')).toEqual(v1);
      expect((await game.idbKeys('state')).filter((k) => String(k).startsWith('corrupt-'))).toEqual([]);
    }
  });
});

// ───────────── 3. A1 hooks + the games ─────────────

test.describe('math hooks and real taps', () => {
  // one probe for the whole group: a skipped test must not cost a page load each
  let missing: string[] = [];
  test.beforeAll(async ({ browser }) => {
    const ctx = await browser.newContext({ baseURL: 'http://127.0.0.1:4173/' });
    const page = await ctx.newPage();
    const probe = new Game(page);
    await probe.open({ fakeclock: true });
    missing = await probe.missingHooks();
    await ctx.close();
  });
  test.beforeEach(async ({ game }) => {
    if (missing.length) {
      const msg = `A1 test hooks missing: ${missing.join(', ')}`;
      if (REQUIRE_HOOKS) throw new Error(msg);
      test.skip(true, msg);
    }
    await game.open({ fakeclock: true });
  });

  test('the whole hook contract of plan section D is present', async ({ game }) => {
    expect(await game.missingHooks()).toEqual([]);
    expect(MATH_HOOKS).toContain('math.play');
  });

  test('?fakeclock=1 makes the clock manual, and advanceClock moves it', async ({ game, page }) => {
    expect(await game.clockIsFake()).toBe(true);
    await game.advanceClock(1500);
    await game.advanceClock(1500, { step: 500 });
    await page.reload();
    await game.reopen();
    expect(await game.clockIsFake()).toBe(false);
    await expect(game.advanceClock(10)).rejects.toThrow(/fakeclock/);
  });

  test('island switching by hook and by UI keeps the same helper API', async ({ game }) => {
    expect(await game.island()).toBe('word');
    await game.switchIsland('math');
    expect(await game.island()).toBe('math');
    expect((await game.state()).currentIsland).toBe('math');
    await game.switchIsland('word', { viaUi: true });
    expect(await game.island()).toBe('word');
    expect(await game.screen()).toBe('world');
    await game.switchIsland('math', { viaUi: true });
    expect((await game.world()).island).toBe('math');
  });

  // one representative exercise per game, hooks and real taps
  const GAMES: [string, MathItemId][] = [
    ['column', 'm-add.1'], ['column', 'm-sub.1'], ['fact', 'f-3x7'], ['tower', 'm-mul.1'], ['compare', 'm-cmp.1'], ['well', 'm-fadd.1'],
  ];
  for (const [kind, itemId] of GAMES) {
    for (const step of stepsOf(itemId)) {
      test(`${itemId} (${step}): real taps solve it, outcome is correct`, async ({ game }) => {
        const spec = await game.openMath(mathRef(itemId, { step, seed: 3 }));
        expect(spec.game).toBe(kind);
        expect(await game.mathTaps()).not.toBeNull();
        const taps = await game.tapSolution();
        expect(taps.length).toBeGreaterThan(0);
        const out = await game.mathOutcome();
        expect(out.correct).toBe(true);
        expect(out.timedOut).toBe(false);
        await game.overlayGone();
      });
    }
    test(`${itemId}: wrong taps end in a miss through the real feedback`, async ({ game, page }) => {
      await game.openMath(mathRef(itemId, { step: stepsOf(itemId)[0]!, seed: 4 }));
      await game.solveMathByTaps(true);
      await expect(page.locator(tid('exercise-feedback'))).toBeVisible();
      await game.finishExercise(false);
      expect((await game.mathOutcome()).correct).toBe(false);
    });
    test(`${itemId}: the hook answers through the same path (both ways)`, async ({ game }) => {
      for (const correct of [true, false]) {
        await game.openMath(mathRef(itemId, { step: stepsOf(itemId)[0]!, seed: 5 }));
        await game.waitExercise();
        expect(await game.answer(correct)).toBe(true);
        await game.finishExercise(correct);
        expect((await game.mathOutcome()).correct).toBe(correct);
      }
    });
  }

  test('a timed exercise has a fuse; expiring it on the fake clock is a timeout', async ({ game, page }) => {
    await game.openMath(mathRef('m-add.1', { step: 'plain', seed: 3 }), { context: 'boss', timed: true });
    const fuse = await game.fuse();
    expect(fuse).not.toBeNull();
    expect(fuse!.expired).toBe(false);
    await game.advanceClock(fuse!.limitMs + 1, { step: 1000 });
    await expect(page.locator(tid('timeout-note'))).toBeVisible();
    await game.finishExercise(false);
    const out = await game.mathOutcome();
    expect(out.timedOut).toBe(true);
    expect(out.correct).toBe(false);
  });

  test('timed=false forces the fuse off even in a boss fight; mining is never timed', async ({ game }) => {
    await game.openMath(mathRef('m-add.1', { step: 'plain', seed: 3 }), { context: 'boss', timed: false });
    expect(await game.fuse()).toBeNull();
    await game.answer(true);
    await game.finishExercise(true);
    await game.openMath(mathRef('m-add.1', { step: 'plain', seed: 3 }), { context: 'mining', timed: true });
    expect(await game.fuse()).toBeNull();
    await game.answer(true);
    await game.finishExercise(true);
  });

  test('an untimed exercise has no fuse', async ({ game }) => {
    await game.openMath(mathRef('m-add.1', { step: 'plain', seed: 3 }));
    expect(await game.fuse()).toBeNull();
    await game.answer(true);
    await game.finishExercise(true);
  });
});
