/**
 * Shared setup and runners for the E1-P2 specs (tester). Builds on p2-helpers.ts (E0-P2): that file owns the phase-2 hook
 * wrappers, the finders and the v2 fixture; this one owns what the E1 specs share on top of them:
 *
 *  - setups that use the plan section D hook when the build has it and the saved state otherwise (the specs must run
 *    on every build; a missing hook is reported by the specs that cannot work without it, never silently skipped);
 *  - the "level matrix": one level, four runs (hook right, hook wrong, real taps right, real taps wrong) with the same
 *    settle assertions everywhere: outcome, mastery, hearts, the fuse, partResults;
 *  - small DOM probes (the nudge, the feedback line, the miss panel).
 */
import { expect, type Page } from '@playwright/test';
import { test, tid, type Game } from './fixtures';
import type { MathExerciseRef, MathExerciseSpec, MathOutcome, SaveState } from '../../src/core/types';
import { P2_TID } from './p2-helpers';

export { test, expect, tid };
export type { Game };

// ───────────── setups ─────────────

export async function onMath(game: Game, o: { seed?: number; fakeclock?: boolean } = {}): Promise<void> {
  await game.open({ seed: o.seed, fakeclock: o.fakeclock });
  await game.switchIsland('math');
}

export async function onWord(game: Game, o: { seed?: number; fakeclock?: boolean } = {}): Promise<void> {
  await game.open({ seed: o.seed, fakeclock: o.fakeclock });
}

const hasHook = (page: Page, path: string): Promise<boolean> =>
  page.evaluate((p) => {
    let o: any = (window as any).__hgram;
    for (const part of p.split('.')) o = o?.[part];
    return typeof o === 'function';
  }, path);

/** The row's facts (columns 2..10, one per distinct factor pair). */
export function rowFacts(row: number): string[] {
  const out = new Set<string>();
  for (let c = 2; c <= 10; c++) out.add(row === 10 || c === 10 ? `f-10x${row === 10 ? c : row}` : `f-${Math.min(row, c)}x${Math.max(row, c)}`);
  return [...out];
}

/** Every fact the table asks for: 2..9 pairs, the ×10 anchors and 10 × 10. */
export const ALL_TABLE_FACTS: string[] = (() => {
  const out = new Set<string>();
  for (let r = 2; r <= 10; r++) for (const f of rowFacts(r)) out.add(f);
  return [...out];
})();

/** tier 2 = stone (learned, box 1), 3 = iron (box 2), 4 = gold (box 4); not due, so the table counts it as earned. */
export async function learnFacts(game: Game, ids: readonly string[], tier: 2 | 3 | 4): Promise<void> {
  if (await hasHook(game.page, 'math.learnFacts')) {
    await game.page.evaluate(([i, t]) => (window as any).__hgram.math.learnFacts(i, t), [[...ids], tier] as const);
    return;
  }
  await game.page.evaluate(([list, t]) => {
    const hg = (window as any).__hgram;
    const st = hg.state();
    const now = Date.now();
    const box = t === 2 ? 1 : t === 3 ? 2 : 4;
    for (const id of list as string[]) {
      const p = st.progress[id] ?? { level: 0, box: 0, due: now, streak: 0, seen: 0, correct: 0, wrong: 0, lastSeen: now };
      st.progress[id] = {
        ...p, level: Math.max(2, p.level), box, due: now + 30 * 86_400_000, streak: 0,
        seen: Math.max(p.seen, 3), correct: Math.max(p.correct, 3), lastSeen: now,
      };
    }
    hg.setState({ progress: st.progress });
  }, [[...ids], tier] as const);
}

export const learnRows = (game: Game, rows: readonly number[], tier: 2 | 3 | 4): Promise<void> =>
  learnFacts(game, [...new Set(rows.flatMap(rowFacts))], tier);

/** Sets the math island's unlocked and beaten biomes (the current island must be the math island). */
export async function setBiomes(game: Game, unlocked: readonly string[], beaten: readonly string[], current?: string): Promise<void> {
  await game.page.evaluate(([u, b, c]) => {
    const hg = (window as any).__hgram;
    hg.setState({ biomes: { unlocked: u, current: c ?? u[u.length - 1], bossesBeaten: b } });
  }, [[...unlocked], [...beaten], current ?? null] as const);
}

/** The citadel setup: opened stations and keys (the hook, else the state). */
export async function setCitadel(game: Game, patch: { opened?: readonly string[]; keys?: number }): Promise<void> {
  const page = game.page;
  if (patch.opened && (await hasHook(page, 'citadel.open'))) await page.evaluate((o) => (window as any).__hgram.citadel.open(o), [...patch.opened]);
  if (patch.keys !== undefined && (await hasHook(page, 'citadel.keys'))) await page.evaluate((n) => (window as any).__hgram.citadel.keys(n), patch.keys);
  if ((patch.opened && !(await hasHook(page, 'citadel.open'))) || (patch.keys !== undefined && !(await hasHook(page, 'citadel.keys')))) {
    await page.evaluate((o) => {
      const hg = (window as any).__hgram;
      const st = hg.state();
      const c = st.citadel;
      if (o.opened) c.opened = [...o.opened];
      if (o.keys !== undefined) c.keys = o.keys;
      hg.setState({ citadel: c });
    }, patch);
  }
}

// ───────────── the level matrix ─────────────

export interface RunResult {
  spec: MathExerciseSpec;
  outcome: MathOutcome;
  before: SaveState;
  after: SaveState;
  /** The testids tapped (taps runs). */
  taps: string[];
}

/** Open the exercise through the full play path, answer through the hook, close it. */
export async function runByHook(game: Game, ref: MathExerciseRef, correct: boolean, o: { context?: string; timed?: boolean } = {}): Promise<RunResult> {
  const before = await game.state();
  const spec = await game.openMath(ref, o);
  expect(await game.answer(correct), 'answerCurrent found no exercise').toBe(true);
  await game.finishExercise(correct);
  if (!correct) await game.dismissAppleIfAny();
  const outcome = await game.mathOutcome();
  return { spec, outcome, before, after: await game.state(), taps: [] };
}

/** Open it, solve it (or miss it) with real touch taps, close it. */
export async function runByTaps(game: Game, ref: MathExerciseRef, o: { wrong?: boolean; context?: string; timed?: boolean } = {}): Promise<RunResult> {
  const before = await game.state();
  const spec = await game.openMath(ref, o);
  const taps: string[] = [];
  if (o.wrong) await game.tapUntilMiss();
  else for (const t of await game.tapSolution()) taps.push(t.testid);
  await game.finishExercise(!o.wrong);
  if (o.wrong) await game.dismissAppleIfAny();
  const outcome = await game.mathOutcome();
  return { spec, outcome, before, after: await game.state(), taps };
}

/** What a settled exercise must have changed, the same for every game. */
export function expectSettled(run: RunResult, kind: 'right' | 'miss', o: { hearts?: boolean } = {}): void {
  const id = run.spec.itemId;
  const b = run.before.progress[id];
  const a = run.after.progress[id];
  expect(a, `${id}: mastery is recorded`).toBeTruthy();
  expect(a!.seen, `${id}: seen +1`).toBe((b?.seen ?? 0) + 1);
  if (kind === 'right') {
    expect(run.outcome.correct, `${id}: outcome.correct`).toBe(true);
    expect(run.outcome.timedOut).toBe(false);
    expect(a!.correct, `${id}: correct +1`).toBe((b?.correct ?? 0) + 1);
    expect(a!.wrong).toBe(b?.wrong ?? 0);
    // a right answer never costs a heart; it may earn one (heart points convert after a streak)
    expect(run.after.hearts, 'no heart lost for a right answer').toBeGreaterThanOrEqual(run.before.hearts);
  } else {
    expect(run.outcome.correct, `${id}: outcome.correct`).toBe(false);
    expect(a!.wrong, `${id}: wrong +1`).toBe((b?.wrong ?? 0) + 1);
    if (o.hearts !== false) expect(run.after.hearts, 'one heart for the miss').toBe(Math.max(0, run.before.hearts - 1));
  }
}

/** partResults of a parts game: one boolean per part, all true for a clean solve. */
export function expectParts(run: RunResult, kind: 'right' | 'miss'): void {
  const spec = run.spec as MathExerciseSpec & { parts?: unknown[] };
  const parts = run.outcome.partResults;
  expect(parts, 'a parts game reports partResults').toBeTruthy();
  expect(parts!.length, 'one partResult per part').toBe(spec.parts!.length);
  if (kind === 'right') expect(parts!.every(Boolean)).toBe(true);
  else expect(parts!.some((x) => !x), 'a miss has a wrong part').toBe(true);
}

// ───────────── DOM probes ─────────────

export const nudgeText = async (page: Page): Promise<string | null> => {
  const el = page.locator(tid(P2_TID.nudge));
  return (await el.count()) ? ((await el.first().textContent()) ?? '') : null;
};
export const feedbackLine = async (page: Page): Promise<string | null> => {
  const el = page.locator(tid(P2_TID.feedbackLine));
  return (await el.count()) ? ((await el.first().textContent()) ?? '') : null;
};
export const missShown = async (page: Page): Promise<boolean> => (await page.locator(tid(P2_TID.feedback)).count()) > 0;

/** Tap by testid (the first match), a real touch tap. */
export const tap = (page: Page, testid: string) => page.locator(tid(testid)).first().tap();

/** A short wait for a CSS transition or a float to settle. */
export const settle = (page: Page, ms = 160) => page.waitForTimeout(ms);

/** Screenshot at rest: waits until the one exercise overlay is fully opaque and no finite animation runs (not mid-crossfade with the world). */
export async function shotAtRest(page: Page, path: string): Promise<void> {
  await page.waitForFunction(() => {
    const ex = Array.from(document.querySelectorAll('[data-testid="exercise"]'));
    if (ex.length !== 1 || ex[0]!.classList.contains('ex-out')) return false;
    return Number(getComputedStyle(ex[0]!).opacity) >= 0.99 && document.getAnimations().every((a) => {
      const t = a.effect?.getComputedTiming();
      return a.playState !== 'running' || !t || t.iterations === Infinity;
    });
  }, null, { timeout: 5000, polling: 50 });
  await page.waitForTimeout(300);
  await page.screenshot({ path });
}

/** The one exercise on screen; scoped locators so the table screen under an overlay never answers a query. */
export const ex = (page: Page, testid: string) => page.locator(`[data-testid="exercise"] ${tid(testid)}`);

/** Closes whatever exercise is open as a miss through the hook (cleanup after a probe). */
export async function closeAsMiss(game: Game): Promise<void> {
  if (!(await missShown(game.page))) await game.answer(false);
  await game.finishExercise(false);
  await game.mathOutcome().catch(() => undefined);
}

/** The screenshot folder the review set uses. */
export const SHOT = 'test-results/screens';

// ───────────── a whole math mining round (real screen) ─────────────

/** Play one math round from the world screen to the summary; returns the specs in the order they came. */
export async function playMathRound(game: Game, o: { answers?: boolean[]; tapFirst?: number } = {}): Promise<MathExerciseSpec[]> {
  const page = game.page;
  await page.locator(tid('btn-mining')).tap();
  await expect(page.locator('#ui')).toHaveAttribute('data-screen', 'math-mining');
  const specs: MathExerciseSpec[] = [];
  for (let i = 0; i < 6; i++) {
    await page.waitForSelector(`${tid('exercise')}:not(.ex-out), ${tid('mining-summary')}`, { timeout: 20_000 });
    if (await page.locator(tid('mining-summary')).count()) break;
    const spec = (await game.waitExercise()) as MathExerciseSpec;
    specs.push(spec);
    const right = o.answers?.[i] ?? true;
    if (i < (o.tapFirst ?? 0)) {
      if (right) await game.tapSolution(); else await game.tapUntilMiss();
    } else {
      expect(await game.answer(right)).toBe(true);
    }
    await game.finishExercise(right);
    if (!right) await game.dismissAppleIfAny();
  }
  await expect(page.locator(tid('mining-summary'))).toBeVisible({ timeout: 20_000 });
  return specs;
}

export interface MatrixOpts {
  /** The game reports partResults (rect, poly, round, word, table). */
  parts?: boolean;
  /** Skip the real-tap runs (a game whose taps are covered by its own tests). */
  noTaps?: boolean;
  /** Skip the timed run. */
  noTimed?: boolean;
  /** Screenshot name (without folder) of the exercise while it is open. */
  shot?: string;
}

/**
 * One level, all the ways in: hook right, hook wrong, real taps right, real taps wrong, and one timed run (the fuse key
 * is the spec's timer key). The same settle assertions for every game (mastery, hearts, fuse, partResults).
 */
export async function levelMatrix(game: Game, ref: MathExerciseRef, o: MatrixOpts = {}): Promise<{ right: RunResult; wrong: RunResult; tapsRight?: RunResult; tapsWrong?: RunResult }> {
  const right = await runByHook(game, ref, true);
  expectSettled(right, 'right');
  if (o.parts) expectParts(right, 'right');
  const wrong = await runByHook(game, ref, false);
  expectSettled(wrong, 'miss');
  if (o.parts) expectParts(wrong, 'miss');
  let tapsRight: RunResult | undefined;
  let tapsWrong: RunResult | undefined;
  if (!o.noTaps) {
    tapsRight = await runByTaps(game, ref);
    expectSettled(tapsRight, 'right');
    expect(tapsRight.taps.length, 'the game offers real taps').toBeGreaterThan(0);
    if (o.parts) expectParts(tapsRight, 'right');
    tapsWrong = await runByTaps(game, ref, { wrong: true });
    expectSettled(tapsWrong, 'miss');
    if (o.parts) expectParts(tapsWrong, 'miss');
  }
  if (!o.noTimed) {
    const spec = await game.openMath(ref, { context: 'warmup', timed: true });
    const fuse = await game.fuse();
    expect(fuse, `${ref.itemId} ${ref.step}: a warm-up is timed`).not.toBeNull();
    expect(fuse!.key, 'the fuse runs on the exercise timer key').toBe(spec.timerKey);
    expect(fuse!.limitMs).toBeGreaterThan(2000);
    expect(await game.answer(true)).toBe(true);
    await game.finishExercise(true);
    await game.mathOutcome();
  }
  return { right, wrong, tapsRight, tapsWrong };
}
