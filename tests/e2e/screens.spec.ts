import { mkdirSync, writeFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { test, expect, tid, ALL_SCREENS } from './fixtures';
import { seedRichState, visitScreen, showExercise, EXERCISE_TYPES } from './screen-setup';
import { REGISTRY, passGate } from './helpers';
import { everyStepCases, stressCases } from './math-e2-helpers';
import { MATH, biomeLevelIds, mathRef } from './math-helpers';

/**
 * Visits every ScreenId and every exercise type, saves screenshots to test-results/screens/
 * (412x915 as <name>.png, 360x640 as <name>@360.png) and collects layout metrics
 * (small tap targets, clipped text, overflow) into test-results/screens/report.json.
 */
const OUT = 'test-results/screens';
const VIEWPORTS = [
  { suffix: '', width: 412, height: 915 },
  { suffix: '@360', width: 360, height: 640 },
];

interface Metrics { smallTargets: string[]; clipped: string[]; overflowX: string[]; offscreen: string[] }

async function metrics(page: Page): Promise<Metrics> {
  return page.evaluate(() => {
    const out = { smallTargets: [] as string[], clipped: [] as string[], overflowX: [] as string[], offscreen: [] as string[] };
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const label = (el: Element) => `${el.tagName.toLowerCase()}[${el.getAttribute('data-testid') ?? (el as HTMLElement).className?.toString().slice(0, 30)}]`;
    document.querySelectorAll('#ui *, #overlay *').forEach((el) => {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') return;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      const clickable = el.matches('button, a, [role="button"], [role="switch"], input, select, textarea');
      if (clickable && (el as HTMLButtonElement).disabled !== true && (r.width < 40 || r.height < 40)) {
        // kids' targets: 48 is the Android guideline, flag < 40
        out.smallTargets.push(`${label(el)} ${Math.round(r.width)}x${Math.round(r.height)} "${(el.textContent ?? '').trim().slice(0, 12)}"`);
      }
      if (r.right > vw + 1 || r.left < -1) out.overflowX.push(`${label(el)} [${Math.round(r.left)}..${Math.round(r.right)}]`);
      const scrollable = cs.overflowY === 'auto' || cs.overflowY === 'scroll';
      if (!scrollable && r.top > vh + 1 && cs.position !== 'fixed') out.offscreen.push(`${label(el)} top=${Math.round(r.top)}`);
      if ((cs.overflow === 'hidden' || cs.textOverflow === 'ellipsis') && el.children.length === 0 && (el.textContent ?? '').trim()) {
        if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 2) {
          out.clipped.push(`${label(el)} text="${(el.textContent ?? '').trim().slice(0, 20)}" scroll=${el.scrollWidth}x${el.scrollHeight} client=${el.clientWidth}x${el.clientHeight}`);
        }
      }
    });
    return out;
  });
}

const report: Record<string, Metrics> = {};

async function snap(page: Page, name: string, suffix: string): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  await page.screenshot({ path: `${OUT}/${name}${suffix}.png` });
  report[`${name}${suffix}`] = await metrics(page);
  writeFileSync(`${OUT}/report-${suffix || 'phone'}.json`, JSON.stringify(report, null, 2));
}

for (const vp of VIEWPORTS) {
  test.describe(`screens ${vp.width}x${vp.height}`, () => {
    test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: vp.width, height: vp.height }); });

    test('every ScreenId', async ({ game, page }) => {
      test.setTimeout(180_000);
      await game.open({ onboarded: false });
      await page.waitForTimeout(600);
      await snap(page, 'onboarding-1', vp.suffix);
      await page.locator(tid('onboarding-next')).click();
      await page.waitForTimeout(400);
      await snap(page, 'onboarding-2', vp.suffix);
      await game.typeOnKeyboard('נועה');
      await snap(page, 'onboarding-2-typed', vp.suffix);
      await page.locator(tid('key-submit')).click();
      await game.waitExercise();
      await page.waitForTimeout(500);
      await snap(page, 'onboarding-3-exercise', vp.suffix);
      await game.answer(true);
      await game.overlayGone();
      await page.waitForTimeout(300);
      await snap(page, 'onboarding-3-done', vp.suffix);

      await game.setState((st) => { st.profile.onboarded = true; st.profile.name = 'נועה'; });
      await game.go('world');
      await page.waitForTimeout(1200);
      await snap(page, 'world-new', vp.suffix);

      await seedRichState(game);
      for (const id of ALL_SCREENS) {
        if (id === 'onboarding') continue;
        await visitScreen(game, id);
        await snap(page, `screen-${id}`, vp.suffix);
      }
      expect(await game.screen()).toBeTruthy();
    });

    test('world states: night, boss+quest banners, rest', async ({ game, page }) => {
      test.setTimeout(120_000);
      await game.open();
      await seedRichState(game);
      const meadow = REGISTRY.byBiome('meadow').filter((i) => i.source === 'builtin').map((i) => i.id);
      // boss + villager
      await game.page.evaluate(([ids, now]) => {
        const hg = (window as any).__hgram;
        const progress: Record<string, unknown> = {};
        for (const id of ids as string[]) progress[id] = { level: 3, box: 3, due: (now as number) + 3e9, streak: 0, seen: 4, correct: 4, wrong: 0, lastSeen: now };
        hg.setState({ progress, hearts: 5 });
      }, [meadow, Date.now()] as const);
      await game.go('world');
      await page.waitForTimeout(1200);
      await snap(page, 'world-boss-quest', vp.suffix);
      await game.go('boss');
      await page.waitForTimeout(400);
      await snap(page, 'screen-boss-ready', vp.suffix);
      // night
      await game.setState((st) => { st.night = { active: true, mobs: ['w-door', 'w-bed', 'w-torch'], lastNightDay: null, pendingMisses: [] }; });
      await game.go('world');
      await page.waitForTimeout(1500);
      await snap(page, 'world-night', vp.suffix);
      await game.go('night');
      await page.waitForTimeout(400);
      await snap(page, 'screen-night-mobs', vp.suffix);
      // rest
      await game.setState((st) => { st.hearts = 0; st.night = { active: false, mobs: [], lastNightDay: null, pendingMisses: [] }; });
      await game.go('world');
      await page.waitForTimeout(600);
      await snap(page, 'world-rest', vp.suffix);
      await game.go('recovery');
      await page.waitForTimeout(400);
      await snap(page, 'screen-recovery-rest', vp.suffix);
    });

    test('dialogs and round flow', async ({ game, page }) => {
      test.setTimeout(120_000);
      await game.open();
      await game.setState((st) => { st.hearts = 4; }); // the golden apple is offered only at 3 hearts or fewer
      await page.locator(tid('btn-mining')).click();
      await game.waitExercise();
      await game.answer(false);
      await page.waitForTimeout(700);
      await snap(page, 'dialog-wrong-feedback', vp.suffix);
      await page.locator(tid('exercise-continue')).click();
      await page.waitForSelector(tid('apple-dialog'));
      await page.waitForTimeout(300);
      await snap(page, 'dialog-golden-apple', vp.suffix);
      await page.locator(tid('apple-decline')).click();
      for (let i = 1; i < 5; i++) await game.answerAndClose(true);
      await page.waitForSelector(tid('mining-summary'));
      await page.waitForTimeout(400);
      await snap(page, 'dialog-mining-summary', vp.suffix);
      await page.locator(tid('mining-done')).click();
      // crafting exercise + confirm of a recipe grid with costs
      await game.go('crafting');
      await page.locator(tid('recipe-planks')).click();
      await game.waitExercise();
      await page.waitForTimeout(500);
      await snap(page, 'exercise-crafting', vp.suffix);
    });

    test('every exercise type (question, half-answered, wrong feedback)', async ({ game, page }) => {
      test.setTimeout(240_000);
      await game.open();
      await seedRichState(game);
      for (const type of EXERCISE_TYPES) {
        const spec = await showExercise(game, type);
        await page.waitForTimeout(700);
        await snap(page, `exercise-${type}`, vp.suffix);
        // half answered with real taps
        if (type === 'missing-letter' || type === 'sound-alike') {
          await page.locator(`${tid('options')} [data-option="${spec.answer}"]`).click();
        } else if (type === 'pick-correct') {
          await page.locator(`${tid('options')} [data-option="${spec.answer}"]`).click();
        } else if (type === 'scramble' || type === 'hear-tiles') {
          await page.locator(`${tid('tile-pool')} .tile`).first().click();
          await page.locator(`${tid('tile-pool')} .tile:not([disabled])`).first().click();
        } else if (type === 'hear-type' || type === 'dictation' || type === 'missing-word') {
          await game.typeOnKeyboard(Array.from(spec.answer as string).slice(0, 5).join(''));
        } else if (type === 'find-mob') {
          await page.locator(tid(`word-${spec.wrongIndex}`)).click();
        } else if (type === 'broken-ai') {
          await page.locator(tid('robot-skip')).click();
          await page.waitForTimeout(400);
        }
        await page.waitForTimeout(300);
        await snap(page, `exercise-${type}-typing`, vp.suffix);
        if (type === 'broken-ai') await page.waitForTimeout(6000); // let the robot finish typing
        await game.answer(false);
        await page.waitForTimeout(900);
        await snap(page, `exercise-${type}-wrong`, vp.suffix);
        await page.locator(tid('exercise-continue')).click();
        await game.dismissAppleIfAny();
      }
    });
  });
}

// ───────────── the math island (plan E2): screenshots of every math screen and game, for the fun and layout review ─────────────

const MATH_BLOCKS = ['number-stone', 'terracotta', 'rail', 'rock-band', 'beam', 'slate', 'well-stone', 'water-glass'];

/** The 360 shots are the ones to read for clipping; both sizes are saved as test-results/screens/math-*.png. */
for (const vp of VIEWPORTS) {
  test.describe(`math screens ${vp.width}x${vp.height}`, () => {
    test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: vp.width, height: vp.height }); });

    test('map with both tabs, portal, arrival and every math screen', async ({ game, page }) => {
      test.setTimeout(240_000);
      await game.open();
      await seedRichState(game);
      await game.go('map');
      await page.waitForTimeout(500);
      await snap(page, 'math-map-word-tab-new-dot', vp.suffix);
      await page.locator(tid('island-tab-math')).tap();
      await page.waitForTimeout(400);
      await snap(page, 'math-map-math-tab-before-visit', vp.suffix);
      await page.locator(tid('switch-island')).tap();
      await page.waitForTimeout(300);
      await snap(page, 'math-portal', vp.suffix);
      await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'world', { timeout: 15_000 });
      await page.waitForFunction(() => (window as any).__hgram.world().island === 'math', null, { timeout: 15_000 });
      await page.waitForTimeout(900);
      await snap(page, 'math-world-arrival', vp.suffix);
      await page.waitForTimeout(2500);
      await snap(page, 'math-world-settled', vp.suffix);

      await game.setState((st) => {
        st.hearts = 4; st.xp = 150;
        for (const b of ['number-stone', 'terracotta', 'rail', 'rock-band', 'beam', 'slate', 'well-stone', 'water-glass']) st.inventory[b] = 4;
        st.inventory.emerald = 3;
        st.skins = [...new Set([...st.skins, 'digit-miner', 'canyon-ranger', 'rail-rider', 'tower-builder', 'well-keeper'])];
      });
      await game.go('map');
      await page.waitForTimeout(450);
      await snap(page, 'math-map-math-island', vp.suffix);
      await game.setState((st) => { st.biomes = { unlocked: ['quarry', 'canyon', 'valley', 'towers', 'wells'], current: 'towers', bossesBeaten: ['quarry', 'canyon', 'valley'] }; });
      await game.go('map');
      await page.waitForTimeout(450);
      await snap(page, 'math-map-fork-open', vp.suffix);
      await game.setState((st) => { st.biomes = { unlocked: ['quarry'], current: 'quarry', bossesBeaten: [] }; });
      for (const id of ['world', 'inventory', 'crafting', 'skins', 'achievements', 'share', 'math-order', 'recovery']) {
        await visitScreen(game, id);
        await snap(page, `math-screen-${id}`, vp.suffix);
      }
      await game.learnMath(biomeLevelIds('quarry').slice(0, 3));
      await visitScreen(game, 'math-boss');
      await snap(page, 'math-screen-math-boss-locked', vp.suffix);
      await game.learnMath(biomeLevelIds('quarry'));
      await visitScreen(game, 'math-boss');
      await snap(page, 'math-screen-math-boss-ready', vp.suffix);
      void MATH_BLOCKS;
    });

    test('math world: glowing rock, night with number badges and a fast creature', async ({ game, page }) => {
      test.setTimeout(120_000);
      await game.open();
      await game.switchIsland('math');
      await game.setState((st) => { st.hearts = 5; st.explore.tutorial = { walk: true, ring: true, skipped: true }; });
      const ore = await page.evaluate(() => (window as any).__hgram.spawnOre('iron-ore'));
      await game.go('world');
      await page.waitForTimeout(1500);
      await snap(page, 'math-world-glowing-rock', vp.suffix);
      await game.learnMath(['m-add.1', 'f-2x5', 'm-sub.1'], 1);
      await game.forceNight(['m-add.1', 'f-2x5', 'm-sub.1'], ['f-2x5']);
      await game.go('world');
      await page.waitForTimeout(1800);
      await snap(page, 'math-world-night', vp.suffix);
      await page.evaluate(() => (window as any).__hgram.forceNightApproach(0));
      await page.waitForTimeout(3500);
      await snap(page, 'math-world-night-approach', vp.suffix);
      await game.go('night');
      await page.waitForTimeout(450);
      await snap(page, 'math-night-list-fast', vp.suffix);
      void ore;
    });

    test('math round, summary and the minecart ride', async ({ game, page }) => {
      test.setTimeout(180_000);
      await game.open();
      await game.switchIsland('math');
      await game.setState((st) => { st.hearts = 5; });
      await page.locator(tid('btn-mining')).tap();
      for (let i = 0; i < 5; i++) {
        await game.waitExercise();
        await page.waitForTimeout(450);
        if (i === 0 || i === 2) await snap(page, `math-round-exercise-${i + 1}`, vp.suffix);
        await game.answer(true);
        await game.overlayGone();
        if (i === 1) { await page.waitForTimeout(250); await snap(page, 'math-round-tracker', vp.suffix); }
      }
      await page.waitForSelector(tid('mining-summary'));
      await page.waitForTimeout(700);
      await snap(page, 'math-round-summary', vp.suffix);
      await page.locator(tid('mining-done')).tap();
      const ore = await page.evaluate(() => (window as any).__hgram.spawnOre('iron-ore'));
      await game.go('math-ride', { ore: String(ore.id) });
      for (let i = 0; i < 6; i++) {
        await game.waitExercise();
        await page.waitForTimeout(500);
        if (i === 0 || i === 4) await snap(page, `math-ride-fact-${i + 1}`, vp.suffix);
        await game.answer(true);
        await game.overlayGone();
      }
      await page.waitForSelector(tid('mining-summary'));
      await page.waitForTimeout(600);
      await snap(page, 'math-ride-summary', vp.suffix);
    });

    // One test per case (not one 50-case loop): a stall in the browser costs one case, not the whole run.
    for (const c of [...everyStepCases(), ...stressCases()]) {
      test(`every game at every step: ${c.name}`, async ({ game, page }) => {
        test.setTimeout(90_000);
        await game.open();
        await game.switchIsland('math');
        await game.setState((st) => { st.hearts = 5; });
        await game.openMath(c.ref);
        await page.waitForTimeout(550);
        const name = `math-game-${c.name.replace(/[^a-zA-Z0-9.]+/g, '-')}`;
        await snap(page, `${name}-start`, vp.suffix);
        const taps = (await game.mathTaps()) ?? [];
        if (taps.length > 2) {
          await game.tapSolution({ upTo: Math.ceil(taps.length / 2) });
          await page.waitForTimeout(600);
          await snap(page, `${name}-half`, vp.suffix);
        }
        await game.answer(false);
        await page.waitForTimeout(900);
        await snap(page, `${name}-miss`, vp.suffix);
        await page.locator(`${tid('exercise')}:not(.ex-out) ${tid('exercise-continue')}`).tap();
        await game.overlayGone();
        await game.dismissAppleIfAny();
      });
    }

    test('the fuse (math boss, word boss, fast creature), timeout, nudge and warm-up', async ({ game, page }) => {
      test.setTimeout(180_000);
      await game.open({ fakeclock: true });
      await game.switchIsland('math');
      await game.setState((st) => { st.hearts = 5; });
      await game.openMath(mathRef('m-add.3', { step: 'plain', seed: 4 }), { context: 'boss', timed: true });
      await game.waitFuse();
      await page.waitForTimeout(400);
      await snap(page, 'math-fuse-full', vp.suffix);
      const f = (await game.fuse())!;
      await game.advanceClock(Math.round(f.limitMs * 0.55), { step: 1000 });
      await page.waitForTimeout(200);
      await snap(page, 'math-fuse-half', vp.suffix);
      await game.advanceClock(Math.round(f.limitMs * 0.3), { step: 1000 });
      await page.waitForTimeout(200);
      await snap(page, 'math-fuse-low', vp.suffix);
      await game.expireFuse();
      await page.waitForSelector(tid('timeout-note'));
      await page.waitForTimeout(700);
      await snap(page, 'math-fuse-timeout', vp.suffix);
      await page.locator(`${tid('exercise')}:not(.ex-out) ${tid('exercise-continue')}`).tap();
      await game.overlayGone();
      await game.dismissAppleIfAny();

      await game.openMath(mathRef('f-6x7', { step: 'fact-type', seed: 4 }), { context: 'warmup', timed: true });
      await game.waitFuse();
      await page.waitForTimeout(400);
      await snap(page, 'math-warmup-fact-fuse', vp.suffix);
      await game.answer(true);
      await game.overlayGone();

      // the nudge on the well
      let nudged = false;
      for (let seed = 1; seed <= 80 && !nudged; seed++) {
        const r = mathRef('m-fadd.3', { step: 'plain', seed });
        const sp: any = MATH.generate(r);
        if (sp.form !== 'mixed' || sp.sum.n <= sp.sum.d || String(sp.sum.n).length > 2) continue;
        await game.openMath(r);
        for (const d of ['0', ...String(sp.sum.n), ...String(sp.sum.d)]) await page.locator(tid(`mkey-${d}`)).tap();
        await page.locator(`${tid('mkey-ok')}:not([disabled])`).tap();
        await page.waitForSelector(tid('math-nudge'));
        await page.waitForTimeout(300);
        await snap(page, 'math-well-nudge', vp.suffix);
        await game.answer(true);
        await game.overlayGone();
        nudged = true;
      }
      expect(nudged).toBe(true);

      // a help bubble in the column game
      await game.openMath(mathRef('m-add.2', { step: 'guided', seed: 6 }));
      const help = page.locator(`${tid('exercise')}:not(.ex-out) [data-testid^="col-help-"]`).first();
      if (await help.isVisible()) { await help.tap(); await page.waitForTimeout(500); await snap(page, 'math-column-help', vp.suffix); }
      await game.answer(true);
      await game.overlayGone();

      // the word island: a boss fight on a fuse, and a fast creature in the night list
      await game.switchIsland('word');
      const now = Date.now();
      const meadow = REGISTRY.byBiome('meadow').filter((i) => i.source === 'builtin').map((i) => i.id);
      await game.page.evaluate(([ids, t]) => {
        const hg = (window as any).__hgram;
        const progress: Record<string, unknown> = {};
        for (const id of ids as string[]) progress[id] = { level: 3, box: 3, due: (t as number) + 3e9, streak: 0, seen: 4, correct: 4, wrong: 0, lastSeen: t };
        hg.setState({ progress, hearts: 5 });
      }, [meadow, now] as const);
      await game.go('boss');
      await page.waitForTimeout(450);
      await snap(page, 'math-word-boss-fuse-hint', vp.suffix);
      await page.locator(tid('boss-fight')).tap();
      await game.waitExercise();
      await expect.poll(async () => (await game.fuse())?.paused).toBe(false);
      await page.waitForTimeout(500);
      await snap(page, 'math-word-boss-exercise-fuse', vp.suffix);
      await game.advanceClock(20_000, { step: 5000 });
      await snap(page, 'math-word-boss-exercise-fuse-burnt', vp.suffix);
      await game.page.evaluate(() => (window as any).__hgram.flush());
      await game.reopen({ fakeclock: true });
      await game.setState((st) => { st.hearts = 5; st.night = { active: false, mobs: [], lastNightDay: '2026-01-01', pendingMisses: [], fast: [] }; });
      await game.forceNight(['w-door', 'w-bed', 'w-torch'], ['w-door']);
      await game.go('night');
      await page.waitForTimeout(450);
      await snap(page, 'math-word-night-fast', vp.suffix);
      await page.locator(`${tid('mob-card')}[data-item="w-door"] [data-testid^="mob-fight-"]`).tap();
      await game.waitExercise();
      await page.waitForTimeout(600);
      await snap(page, 'math-word-fast-creature-fight', vp.suffix);
    });

    test('the parents: math progress, heat map and the timer switch', async ({ game, page }) => {
      test.setTimeout(120_000);
      await game.open();
      await game.setState((st) => {
        const t = Date.now();
        const p = (o: object) => ({ level: 2, box: 2, due: t + 9e9, streak: 1, seen: 4, correct: 4, wrong: 0, lastSeen: t, ...o });
        st.progress['f-3x7'] = p({}); st.progress['f-6x6'] = p({}); st.progress['f-2x5'] = p({ level: 1, box: 1 });
        st.progress['f-4x6'] = p({ level: 0, box: 0, streak: 0, wrong: 2, correct: 1 });
        st.progress['f-10x4'] = p({}); st.progress['m-add.1'] = p({}); st.progress['m-add.2'] = p({ level: 1, box: 1 });
      });
      await game.switchIsland('math');
      await game.switchIsland('word');
      await passGate(game);
      await snap(page, 'math-parent-home', vp.suffix);
      await page.locator(tid('home-math')).tap();
      await page.waitForTimeout(500);
      await snap(page, 'math-parent-math-top', vp.suffix);
      await page.locator(tid('math-skills')).scrollIntoViewIfNeeded();
      await page.waitForTimeout(250);
      await snap(page, 'math-parent-math-skills', vp.suffix);
      await page.locator(tid('math-heatmap')).scrollIntoViewIfNeeded();
      await page.waitForTimeout(250);
      await snap(page, 'math-parent-math-heatmap', vp.suffix);
      await page.locator(tid('heat-practice')).scrollIntoViewIfNeeded();
      await page.waitForTimeout(250);
      await snap(page, 'math-parent-math-practice', vp.suffix);
      await game.go('parent-settings');
      await page.locator(tid('timers-panel')).scrollIntoViewIfNeeded();
      await page.waitForTimeout(250);
      await snap(page, 'math-parent-settings-timers', vp.suffix);
    });
  });
}

test.afterAll(() => { /* reports are written incrementally */ });
