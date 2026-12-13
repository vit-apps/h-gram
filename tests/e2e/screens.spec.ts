import { mkdirSync, writeFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { test, expect, tid, ALL_SCREENS } from './fixtures';
import { seedRichState, visitScreen, showExercise, EXERCISE_TYPES } from './screen-setup';
import { REGISTRY } from './helpers';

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

test.afterAll(() => { /* reports are written incrementally */ });
