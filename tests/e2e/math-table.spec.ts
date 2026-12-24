/**
 * The multiplication-table crafting, end to end (E1-P2; plan 2026-12-23 §E, steps 1-8). The table view is computed from
 * the real saved state by the same pure core function the screen uses (`tableView`), so the checks do not depend on the
 * phase-2 test hooks; the hooks are used only where the plan names them and a fallback exists.
 */
import { test, expect, tid, onMath, learnFacts, learnRows, rowFacts, ALL_TABLE_FACTS, playMathRound, SHOT, runByHook } from './p2-setup';
import { p2, P2_TID, V2_AUDIO_IDS } from './p2-helpers';
import { MATH, mathRef } from './math-helpers';
import { nextMathGoal } from '../../src/core/goals';
import { tableView } from '../../src/core/fact-table';
import type { Game } from './fixtures';
import { trackErrors } from './fixtures';

void V2_AUDIO_IDS;
const view = async (game: Game) => tableView(await game.state(), MATH.catalog());
const worldTable = async (game: Game) => (await game.world()).table;
const factRef = (id: string, step: 'fact-choose' | 'fact-type' | 'fact-missing' = 'fact-type', seed = 11) => mathRef(id as 'f-2x3', { step, seed });

/** Open the table screen with a real tap on the HUD shortcut (the world screen's table button). */
async function openTableByHud(game: Game): Promise<void> {
  await game.go('world');
  await game.page.locator(tid('btn-table')).tap();
  await expect(game.page.locator('#ui')).toHaveAttribute('data-screen', 'math-table');
}

test.describe('the table monument', () => {
  test('(1) a fresh math island: the frame shows the foundation (19 lit cells) and row 1 is crafted', async ({ game, page }) => {
    const t = trackErrors(page);
    await onMath(game);
    // the foundation is the first visit's gift: row 1 and column 1
    await openTableByHud(game);
    await page.waitForTimeout(2600); // the fly-in is capped at 2 s
    const v = await view(game);
    expect(v.lit, 'row 1 and column 1: 19 cells').toBe(19);
    expect(v.rowsCrafted).toContain(1);
    await expect(page.locator(tid('table-progress'))).toHaveAttribute('data-lit', '19');
    await page.screenshot({ path: `${SHOT}/e1p2-table-foundation.png` });
    await game.go('world');
    await page.waitForTimeout(800);
    const wt = await worldTable(game);
    expect(wt, 'the world has the frame').toBeTruthy();
    expect(wt.lit).toBe(19);
    expect(t.errors).toEqual([]);
  });

  test('(2) learnFacts for row 5 at stone: row 5 is ready and the goal chip says so', async ({ game, page }) => {
    await onMath(game);
    await game.setState((s) => { s.explore.miningRoundsDone = 1; s.explore.ores = []; }); // the first round is done: the table goals come into play
    await openTableByHud(game);
    await learnRows(game, [5], 2);
    await game.go('world');
    await page.waitForTimeout(500);
    expect((await view(game)).readyRows).toContain(5);
    const st = await game.state();
    st.explore.ores = [];
    expect(nextMathGoal(st, MATH.catalog(), Date.now()).kind, 'the goal the chip routes from').toBe('table-craft');
    const chip = await page.locator(tid('goal-chip')).first().getAttribute('data-goal');
    expect(['table-craft', 'ore'], 'the chip shows the table goal (an ore on the ground may come first)').toContain(chip);
    const goal = page.locator(tid('goal-chip')).first();
    await expect(goal).toBeVisible();
    if ((await goal.getAttribute('data-goal')) === 'table-craft') await expect(goal).toContainText(/5/);
  });

  test('(3) the HUD shortcut opens the table; row 5 is crafted with real taps on the skip-count blanks: 10 lamps, an emerald, the achievement, the frame row lit', async ({ game, page }) => {
    await onMath(game);
    await openTableByHud(game);
    await learnRows(game, [5], 2);
    await game.go('world');
    await openTableByHud(game);
    const before = await game.state();
    const P = p2(game);
    await page.locator(tid(P2_TID.tableRow(5))).tap();
    await expect(page.locator(tid(P2_TID.tableCraft))).toBeEnabled();
    await page.screenshot({ path: `${SHOT}/e1p2-table-row-ready.png` });
    const res = await P.craftRowByTaps(5, { closeDialog: false });
    expect(res.passed, 'the row passes').toBe(true);
    await page.screenshot({ path: `${SHOT}/e1p2-table-row-passed.png` });
    await page.locator(tid(P2_TID.tablePassOk)).tap();
    const after = await game.state();
    expect((after.inventory['number-lamp'] ?? 0) - (before.inventory['number-lamp'] ?? 0)).toBe(10);
    expect((after.inventory.emerald ?? 0) - (before.inventory.emerald ?? 0)).toBe(1);
    expect(Object.keys(after.achievements), 'achievement table-first-row').toContain('table-first-row');
    expect(after.table.rowsCrafted).toContain(5);
    await game.go('world');
    await page.waitForTimeout(500);
    expect((await worldTable(game)).rows).toBe((await view(game)).rowsCrafted.length);
    expect((await worldTable(game)).rows).toBeGreaterThanOrEqual(2);
  });

  test('(4) a row failed twice waits for the next round: the verdict dialogs, the craft button stays disabled after a reload, a finished mining round reopens it', async ({ game, page }) => {
    await onMath(game);
    await openTableByHud(game);
    await learnRows(game, [5], 2);
    await game.go('world');
    await openTableByHud(game);
    const P = p2(game);
    const first = await P.craftRowByTaps(5, { wrong: true, closeDialog: false });
    expect(first.passed).toBe(false);
    await expect(page.locator(tid(P2_TID.tableRetryGo))).toBeVisible();
    await page.locator(tid(P2_TID.tableRetryGo)).tap();
    await game.waitExercise();
    await game.tapUntilMiss();
    await game.finishExercise(false);
    await game.dismissAppleIfAny();
    await expect(page.locator(tid(P2_TID.tableWaitsOk))).toBeVisible({ timeout: 8000 });
    await page.screenshot({ path: `${SHOT}/e1p2-table-row-waits.png` });
    await page.locator(tid(P2_TID.tableWaitsOk)).tap();
    await page.locator(tid(P2_TID.tableRow(5))).tap();
    await expect(page.locator(tid(P2_TID.tableCraft))).toBeDisabled();
    await expect(page.locator(tid(P2_TID.tableRowState))).toContainText('השורה מחכה לסיבוב הבא');
    // after a reload the wait is still there
    await game.reopen({ seed: 7 });
    await openTableByHud(game);
    await page.locator(tid(P2_TID.tableRow(5))).tap();
    await expect(page.locator(tid(P2_TID.tableCraft))).toBeDisabled();
    // a finished mining round reopens it
    await game.go('world');
    await playMathRound(game);
    await page.locator(tid('mining-done')).tap();
    await learnRows(game, [5], 2); // the two misses demoted the row's facts: learn them again, the wait is what is under test
    expect((await game.state()).table.rowFails).toEqual({});
    await openTableByHud(game);
    await page.locator(tid(P2_TID.tableRow(5))).tap();
    await expect(page.locator(tid(P2_TID.tableCraft))).toBeEnabled();
  });

  test('(5) a miss on a learned fact cracks its cell (screen chip and world frame); two correct answers repair it', async ({ game, page }) => {
    await onMath(game);
    await openTableByHud(game);
    await learnFacts(game, ['f-3x4'], 3);
    expect((await view(game)).cracked).toEqual([]);
    const miss = await runByHook(game, factRef('f-3x4'), false);
    expect(miss.outcome.correct).toBe(false);
    await game.go('world');
    await page.waitForTimeout(500);
    expect((await view(game)).cracked, 'the table view lists the cracked fact').toContain('f-3x4');
    expect((await worldTable(game)).cracked, 'the frame shows the crack').toBeGreaterThanOrEqual(1);
    await openTableByHud(game);
    await expect(page.locator(tid(P2_TID.tableCracked))).toBeVisible();
    await page.screenshot({ path: `${SHOT}/e1p2-table-cracked.png` });
    await game.go('world');
    for (let i = 0; i < 2; i++) {
      const r = await runByHook(game, factRef('f-3x4', 'fact-type', 20 + i), true);
      expect(r.outcome.correct).toBe(true);
    }
    expect((await view(game)).cracked, 'two right answers repair it').not.toContain('f-3x4');
    expect((await worldTable(game)).cracked).toBe(0);
  });

  test('(6) rides: the first three rides in a day give materials, the fourth a soft payoff (one stone, the reviewed cells)', async ({ game, page }) => {
    await onMath(game);
    await openTableByHud(game);
    await learnRows(game, [5], 2);
    await game.go('world');
    await openTableByHud(game);
    await page.locator(tid(P2_TID.tableRow(5))).tap();
    // the cap shows before the ride starts
    await expect(page.locator(tid('table-rides-left'))).toBeVisible();
    await page.locator(tid(P2_TID.tableRide)).tap();
    for (let ride = 1; ride <= 4; ride++) {
      for (let i = 0; i < 6; i++) {
        await game.waitExercise();
        await game.answer(true);
        await game.finishExercise(true);
        if (await page.locator(tid('table-ride-summary')).count()) break;
      }
      await expect(page.locator(tid('table-ride-summary'))).toBeVisible({ timeout: 15_000 });
      const noDrops = await page.locator(tid('table-ride-nodrops')).count();
      if (ride < 4) expect(noDrops, `ride ${ride} still gives materials`).toBe(0);
      else {
        expect(noDrops, 'the fourth ride of the day says "materials tomorrow"').toBe(1);
        await expect(page.locator(tid('drop-row')), 'the fourth ride still pays one stone').toBeVisible();
        await expect(page.locator(tid('table-ride-reviewed')), 'the reviewed cells are celebrated').toBeVisible();
        await page.screenshot({ path: `${SHOT}/e1p2-table-ride-nodrops.png` });
        await page.locator(tid('table-ride-done')).tap();
      }
      if (ride < 4) await page.locator(tid('table-ride-again')).tap();
    }
  });

  test('(7) all facts at stone and rows 1-10 crafted: the window challenge passes, achievement table-complete, skin table-master, the wall in the frame', async ({ game, page }) => {
    await onMath(game);
    await openTableByHud(game);
    await learnFacts(game, ALL_TABLE_FACTS, 2);
    await game.setState((s) => { s.table.rowsCrafted = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]; });
    await game.go('world');
    await openTableByHud(game);
    await expect(page.locator(tid('table-window'))).toBeVisible();
    await page.screenshot({ path: `${SHOT}/e1p2-table-window-ready.png` });
    const before = await game.state();
    await page.locator(tid('table-window')).tap();
    await game.waitExercise();
    await game.tapSolution();
    await game.finishExercise(true);
    await expect(page.locator(tid('table-complete'))).toBeVisible({ timeout: 8000 });
    await page.screenshot({ path: `${SHOT}/e1p2-table-complete.png` });
    await page.locator(tid('table-complete-ok')).tap();
    const after = await game.state();
    expect(after.table.complete).toBe(true);
    expect(Object.keys(after.achievements)).toContain('table-complete');
    expect(after.skins).toContain('table-master');
    expect((after.inventory.emerald ?? 0) - (before.inventory.emerald ?? 0)).toBe(3);
    await game.go('world');
    await page.waitForTimeout(600);
    const wt = await worldTable(game);
    expect(wt.complete).toBe(true);
    expect(wt.lit).toBe(100);
  });

  test('(8) everything at gold: achievement table-gold and the frame reports gold', async ({ game, page }) => {
    await onMath(game);
    await openTableByHud(game);
    await learnFacts(game, ALL_TABLE_FACTS, 4);
    await game.setState((s) => { s.table.rowsCrafted = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]; s.table.complete = true; });
    await game.go('world');
    await openTableByHud(game);
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${SHOT}/e1p2-table-gold.png` });
    await game.go('world');
    expect((await runByHook(game, factRef('f-3x4', 'fact-type', 31), true)).outcome.correct).toBe(true); // a settled answer syncs the best tiers and awards
    const v = await view(game);
    expect(v.counts.gold, 'every cell, the foundation too, is gold').toBe(100);
    await game.go('world');
    await page.waitForTimeout(600);
    expect(Object.keys((await game.state()).achievements)).toContain('table-gold');
    expect((await worldTable(game)).gold).toBe(true);
  });

  test('the row facts helper is exact: row 5 has 9 distinct facts (2x5 3x5 4x5 5x5 5x6 5x7 5x8 5x9 and 10x5)', async () => {
    expect(rowFacts(5).sort()).toEqual(['f-10x5', 'f-2x5', 'f-3x5', 'f-4x5', 'f-5x5', 'f-5x6', 'f-5x7', 'f-5x8', 'f-5x9'].sort());
  });
});
