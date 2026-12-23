import { test, expect, ALL_SCREENS, horizontalOverflow, tid } from './fixtures';
import { seedRichState, visitScreen, showExercise, EXERCISE_TYPES } from './screen-setup';

for (const vp of [{ width: 360, height: 640 }, { width: 412, height: 915 }]) {
  test(`rtl: document is RTL Hebrew and no horizontal scroll on every screen at ${vp.width}x${vp.height}`, async ({ game, page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(vp);
    await game.open();
    expect(await page.evaluate(() => document.dir)).toBe('rtl');
    expect(await page.evaluate(() => document.documentElement.getAttribute('dir'))).toBe('rtl');
    await seedRichState(game);
    const bad: string[] = [];
    for (const id of ALL_SCREENS) {
      await visitScreen(game, id);
      const o = await horizontalOverflow(page);
      if (o.overflow || o.culprits.length) bad.push(`${id}: sw=${o.sw} vw=${o.cw} ${o.culprits.join(' | ')}`);
      expect(await page.evaluate(() => getComputedStyle(document.getElementById('ui')!).direction), `${id} direction`).toBe('rtl');
    }
    expect(bad).toEqual([]);
  });

  test(`rtl: exercise overlays fit ${vp.width}x${vp.height} (no horizontal scroll, keyboard visible)`, async ({ game, page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(vp);
    await game.open();
    await seedRichState(game);
    const bad: string[] = [];
    for (const type of EXERCISE_TYPES) {
      await showExercise(game, type);
      await page.waitForTimeout(250);
      const o = await horizontalOverflow(page);
      if (o.overflow || o.culprits.length) bad.push(`${type}: sw=${o.sw} vw=${o.cw} ${o.culprits.join(' | ')}`);
      // the overlay itself must fit the viewport vertically so controls stay reachable
      const r = await page.evaluate(() => {
        const ov = document.querySelector('[data-testid="exercise"]')!;
        const b = ov.getBoundingClientRect();
        let low = 0;
        ov.querySelectorAll('button').forEach((el) => {
          const rr = el.getBoundingClientRect();
          if (rr.width > 0 && rr.height > 0 && getComputedStyle(el).visibility !== 'hidden') low = Math.max(low, rr.bottom);
        });
        return { bottom: b.bottom, ih: window.innerHeight, lowestButton: low, scrollH: ov.scrollHeight, clientH: ov.clientHeight };
      });
      if (r.lowestButton > r.ih + 1) bad.push(`${type}: a button is below the fold (${Math.round(r.lowestButton)} > ${r.ih})`);
      await game.answer(true);
      await game.overlayGone();
    }
    expect(bad).toEqual([]);
  });
}

// ───────────── the math island (plan E2): the new screens and exercises in RTL, numbers left to right ─────────────

import { passGate } from './helpers';
import { everyStepCases } from './math-e2-helpers';
import { biomeLevelIds } from './math-helpers';

const MATH_SCREENS_RTL = ['world', 'map', 'inventory', 'crafting', 'achievements', 'skins', 'share', 'math-boss', 'math-order', 'recovery'];
const PARENT_MATH_SCREENS = ['parent-home', 'parent-math', 'parent-settings', 'parent-guide'];

for (const vp of [{ width: 360, height: 640 }, { width: 412, height: 915 }]) {
  test(`rtl (math): every screen of the math island is RTL with no sideways scroll at ${vp.width}x${vp.height}`, async ({ game, page }) => {
    test.setTimeout(150_000);
    await page.setViewportSize(vp);
    await game.open();
    await game.switchIsland('math');
    await game.setState((st) => {
      st.hearts = 4; st.xp = 120; st.inventory.emerald = 2;
      for (const b of ['number-stone', 'terracotta', 'rail', 'rock-band', 'beam', 'slate', 'well-stone', 'water-glass']) st.inventory[b] = 5;
      st.biomes = { unlocked: ['quarry', 'canyon', 'valley', 'towers', 'wells'], current: 'towers', bossesBeaten: ['quarry', 'canyon', 'valley'] };
    });
    await game.learnMath(biomeLevelIds('quarry'));
    const bad: string[] = [];
    for (const id of MATH_SCREENS_RTL) {
      await page.evaluate(() => { document.getElementById('overlay')?.replaceChildren(); });
      await game.go(id);
      await page.waitForTimeout(450);
      const o = await horizontalOverflow(page);
      if (o.overflow || o.culprits.length) bad.push(`${id}: sw=${o.sw} vw=${o.cw} ${o.culprits.join(' | ')}`);
      expect(await page.evaluate(() => getComputedStyle(document.getElementById('ui')!).direction), `${id} direction`).toBe('rtl');
    }
    // the night list with a fast creature (its explanation chip is long Hebrew text)
    await game.learnMath(['m-add.1', 'f-2x5', 'm-sub.1'], 1);
    await game.forceNight(['m-add.1', 'f-2x5', 'm-sub.1'], ['f-2x5']);
    await page.evaluate(() => { document.getElementById('overlay')?.replaceChildren(); });
    await game.go('night');
    await page.waitForTimeout(450);
    await expect(page.locator(tid('night-fast-note'))).toBeVisible();
    const on = await horizontalOverflow(page);
    if (on.overflow || on.culprits.length) bad.push(`night (math, fast creature): sw=${on.sw} vw=${on.cw} ${on.culprits.join(' | ')}`);
    await game.switchIsland('word');
    await game.forceNight(['w-door', 'w-bed', 'w-torch'], ['w-door']);
    await page.evaluate(() => { document.getElementById('overlay')?.replaceChildren(); });
    await game.go('night');
    await page.waitForTimeout(450);
    const nw = await horizontalOverflow(page);
    if (nw.overflow || nw.culprits.length) bad.push(`night (word, fast creature): sw=${nw.sw} vw=${nw.cw} ${nw.culprits.join(' | ')}`);
    // the parents' math pages
    await passGate(game);
    for (const id of PARENT_MATH_SCREENS) {
      await page.evaluate(() => { document.getElementById('overlay')?.replaceChildren(); });
      await game.go(id);
      await page.waitForTimeout(450);
      const o = await horizontalOverflow(page);
      if (o.overflow || o.culprits.length) bad.push(`${id}: sw=${o.sw} vw=${o.cw} ${o.culprits.join(' | ')}`);
      expect(await page.evaluate(() => getComputedStyle(document.getElementById('ui')!).direction), `${id} direction`).toBe('rtl');
    }
    expect(bad).toEqual([]);
  });

  test(`rtl (math): the word boss screen with its new fuse hint fits ${vp.width}x${vp.height}`, async ({ game, page }) => {
    await page.setViewportSize(vp);
    await game.open();
    await game.go('boss');
    await page.waitForTimeout(450);
    await expect(page.locator(tid('boss-fuse-hint'))).toBeVisible();
    const o = await horizontalOverflow(page);
    expect(o.overflow, o.culprits.join(' | ')).toBe(false);
    expect(o.culprits).toEqual([]);
  });

  test(`rtl (math): the island tabs and the fork read right to left at ${vp.width}x${vp.height}`, async ({ game, page }) => {
    await page.setViewportSize(vp);
    await game.open();
    await game.go('map');
    const word = await page.locator(tid('island-tab-word')).boundingBox();
    const math = await page.locator(tid('island-tab-math')).boundingBox();
    expect(word && math).toBeTruthy();
    expect(word!.x, 'the first tab (אי המילים) is on the right in an RTL page').toBeGreaterThan(math!.x);
    expect(word!.x + word!.width).toBeLessThanOrEqual(vp.width + 1);
    expect(math!.x).toBeGreaterThanOrEqual(-1);
    // tabs are big enough to hit
    expect(word!.height).toBeGreaterThanOrEqual(44);
    expect(math!.height).toBeGreaterThanOrEqual(44);
    await page.locator(tid('island-tab-math')).tap();
    expect((await horizontalOverflow(page)).overflow).toBe(false);
    // with the fork open, both branches are on screen
    await game.switchIsland('math');
    await game.setState((st) => { st.biomes = { unlocked: ['quarry', 'canyon', 'valley', 'towers', 'wells'], current: 'towers', bossesBeaten: ['quarry', 'canyon', 'valley'] }; });
    await game.go('map');
    await page.locator(tid('island-tab-math')).tap();
    await expect(page.locator(tid('biome-fork'))).toBeVisible();
    for (const b of ['towers', 'wells']) {
      const r = await page.locator(tid(`biome-${b}`)).boundingBox();
      expect(r, b).toBeTruthy();
      expect(r!.x).toBeGreaterThanOrEqual(-1);
      expect(r!.x + r!.width).toBeLessThanOrEqual(vp.width + 1);
    }
    expect((await horizontalOverflow(page)).overflow).toBe(false);
  });

  test(`rtl (math): exercises keep the RTL chrome and LTR numbers at ${vp.width}x${vp.height}`, async ({ game, page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize(vp);
    await game.open();
    await game.switchIsland('math');
    const bad: string[] = [];
    for (const c of everyStepCases().filter((_, i) => i % 3 === 0)) {
      await game.setState((st) => { st.hearts = 5; });
      await game.openMath(c.ref);
      await page.waitForTimeout(250);
      const r = await page.evaluate(() => {
        const ov = document.querySelector('[data-testid="exercise"]:not(.ex-out)') as HTMLElement;
        const stage = ov.querySelector('[data-testid="exercise-stage"]') as HTMLElement;
        const prompt = ov.querySelector('[data-testid="exercise-prompt"]') as HTMLElement;
        const hearts = ov.querySelector('[data-testid="exercise-hearts"]') as HTMLElement;
        const chip = ov.querySelector('[data-testid="exercise-context"]') as HTMLElement;
        const kp = ov.querySelector('[data-testid="math-keypad"]') as HTMLElement | null;
        const b = (e: Element | null) => e?.getBoundingClientRect();
        return {
          ovDir: getComputedStyle(ov).direction, stageDir: getComputedStyle(stage).direction,
          promptDir: getComputedStyle(prompt).direction, promptText: prompt.textContent ?? '',
          heartsX: b(hearts)?.left ?? 0, chipX: b(chip)?.left ?? 0,
          promptCx: (b(prompt)!.left + b(prompt)!.right) / 2, vw: innerWidth,
          kpDir: kp && !kp.hidden ? getComputedStyle(kp).direction : 'ltr',
        };
      });
      if (r.ovDir !== 'rtl') bad.push(`${c.name}: the overlay is ${r.ovDir}`);
      if (r.promptDir !== 'rtl') bad.push(`${c.name}: the prompt is ${r.promptDir}`);
      if (r.stageDir !== 'ltr') bad.push(`${c.name}: the stage is ${r.stageDir} (numbers must read left to right)`);
      if (r.kpDir !== 'ltr') bad.push(`${c.name}: the keypad is ${r.kpDir}`);
      if (!/[֐-׿]/.test(r.promptText)) bad.push(`${c.name}: the prompt is not Hebrew: ${r.promptText}`);
      if (!(r.heartsX > r.chipX)) bad.push(`${c.name}: the hearts are not on the right (start) side`);
      if (Math.abs(r.promptCx - r.vw / 2) > r.vw * 0.2) bad.push(`${c.name}: the prompt is not centred (${Math.round(r.promptCx)} of ${r.vw})`);
      const o = await horizontalOverflow(page);
      if (o.overflow || o.culprits.length) bad.push(`${c.name}: sideways ${o.sw}>${o.cw} ${o.culprits.join(' | ')}`);
      await game.answer(true);
      await game.overlayGone();
    }
    expect(bad).toEqual([]);
  });
}

// ───────────── phase 2 (E2-P2): the table, jump and citadel screens, the new games, the sign row ─────────────

import { mathRef, MATH } from './math-helpers';
import { P2_SCREENS } from './p2-helpers';
import type { MathItemId } from '../../src/core/types';

const P2_RTL_LEVELS = ['add.7', 'sub.8', 'mul.6', 'cmp.5', 'cmp.7', 'cmp.8', 'fadd.4', 'fsub.2', 'fmix.2', 'round.3', 'round.4', 'rect.1', 'rect.4', 'poly.3', 'poly.7', 'ops.2', 'ops.4', 'word.2', 'word.4'] as const;

for (const vp of [{ width: 360, height: 640 }, { width: 412, height: 915 }]) {
  test(`rtl (phase 2): the table, jump and citadel screens are RTL with no sideways scroll at ${vp.width}x${vp.height}`, async ({ game, page }) => {
    test.setTimeout(150_000);
    await page.setViewportSize(vp);
    await game.open();
    await game.setState((st) => {
      st.hearts = 5;
      st.citadel.keys = 3;
      st.citadel.opened = ['bridge', 'duel', 'detective', 'forge', 'arena', 'scroll'];
    });
    const bad: string[] = [];
    const visit = async (id: string, params?: Record<string, string>, label = id) => {
      await page.evaluate(() => { document.getElementById('overlay')?.replaceChildren(); });
      await game.go(id, params);
      await page.waitForTimeout(500);
      const o = await horizontalOverflow(page);
      if (o.overflow || o.culprits.length) bad.push(`${label}: sw=${o.sw} vw=${o.cw} ${o.culprits.join(' | ')}`);
      const dir = await page.evaluate(() => getComputedStyle(document.getElementById('ui')!).direction);
      if (dir !== 'rtl') bad.push(`${label}: direction ${dir}`);
    };
    await visit(P2_SCREENS.citadel);
    for (const s of ['bridge', 'duel', 'detective', 'forge', 'arena', 'scroll']) await visit(P2_SCREENS.station, { station: s, tier: 'stone' }, `citadel-station ${s}`);
    await game.switchIsland('math');
    await game.setState((st) => {
      st.biomes = { unlocked: ['quarry', 'canyon', 'valley', 'towers', 'wells', 'farm', 'temple', 'falls'], current: 'towers', bossesBeaten: ['quarry', 'canyon', 'valley', 'towers', 'wells'] };
    });
    await visit(P2_SCREENS.table);
    await visit(P2_SCREENS.jump, { biome: 'towers' }, 'math-jump towers');
    expect(bad).toEqual([]);
  });

  test(`rtl (phase 2): the new games keep the RTL chrome, LTR numbers and the sign row in order at ${vp.width}x${vp.height}`, async ({ game, page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize(vp);
    await game.open();
    await game.switchIsland('math');
    const bad: string[] = [];
    for (const lvl of P2_RTL_LEVELS) {
      const id = `m-${lvl}` as MathItemId;
      let ref;
      try { ref = mathRef(id, { step: 'plain', seed: 9 }); MATH.generate(ref); } catch (e) { bad.push(`${id}: the generator throws (${String(e).slice(0, 80)})`); continue; }
      await game.setState((st) => { st.hearts = 5; });
      await game.openMath(ref);
      await page.waitForTimeout(300);
      const r = await page.evaluate(() => {
        const ov = document.querySelector('[data-testid="exercise"]:not(.ex-out)') as HTMLElement;
        const stage = ov.querySelector('[data-testid="exercise-stage"]') as HTMLElement;
        const prompt = ov.querySelector('[data-testid="exercise-prompt"]') as HTMLElement;
        const kp = ov.querySelector('[data-testid="math-keypad"]') as HTMLElement | null;
        const l = ov.querySelector('[data-testid="cmp-left"]')?.getBoundingClientRect();
        const rt = ov.querySelector('[data-testid="cmp-right"]')?.getBoundingClientRect();
        const signs = ov.querySelector('[data-testid="cmp-signs"]') as HTMLElement | null;
        return {
          ovDir: getComputedStyle(ov).direction, stageDir: getComputedStyle(stage).direction,
          promptDir: getComputedStyle(prompt).direction, promptText: prompt.textContent ?? '',
          kpDir: kp && !kp.hidden ? getComputedStyle(kp).direction : 'ltr',
          cmpOrder: l && rt ? l.left < rt.left : null,
          signsDir: signs ? getComputedStyle(signs).direction : null,
        };
      });
      if (r.ovDir !== 'rtl') bad.push(`${id}: the overlay is ${r.ovDir}`);
      if (r.promptDir !== 'rtl') bad.push(`${id}: the prompt is ${r.promptDir}`);
      if (r.stageDir !== 'ltr') bad.push(`${id}: the stage is ${r.stageDir} (numbers must read left to right)`);
      if (r.kpDir !== 'ltr') bad.push(`${id}: the keypad is ${r.kpDir}`);
      if (!/[֐-׿]/.test(r.promptText)) bad.push(`${id}: the prompt is not Hebrew: ${r.promptText}`);
      if (r.cmpOrder === false) bad.push(`${id}: the right fraction sits left of the left one (bidi glyph order)`);
      if (r.signsDir && r.signsDir !== 'ltr') bad.push(`${id}: the sign row is ${r.signsDir}`);
      const o = await horizontalOverflow(page);
      if (o.overflow || o.culprits.length) bad.push(`${id}: sideways ${o.sw}>${o.cw} ${o.culprits.join(' | ')}`);
      await game.answer(true);
      await game.overlayGone();
      await game.dismissAppleIfAny();
    }
    expect(bad).toEqual([]);
  });
}
