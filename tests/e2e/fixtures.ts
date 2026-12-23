/**
 * Shared e2e fixtures for the phone suite.
 *
 *  - Stubs speechSynthesis (a Hebrew voice, utterances recorded to window.__spoken)
 *    and webkitSpeechRecognition (answers window.__sttTranscript) before the app boots.
 *  - Helpers to open the game with ?testhooks=1&seed=7, skip onboarding, and drive
 *    exercises either through __hgram.answerCurrent or by real taps.
 */
import { test as base, expect, type Page, type BrowserContext } from '@playwright/test';
import type { Channel, IslandId, IslandState, MathExerciseRef, MathExerciseSpec, MathOutcome, TimerKey } from '../../src/core/types';
import type { FuseDebug } from '../../src/app/contracts';
import type { MathTap } from '../../src/ui/screens/math/game-api';
import { MATH_HOOKS, idbGet, idbKeys, loadV1SaveFixture, type V1LoadOpts } from './math-helpers';
import { loadV2SaveFixture, type V2LoadOpts } from './p2-helpers';

export { expect };
export type { MathTap };

export interface InitOpts {
  /** false => speechSynthesis exists but has NO voices at all (no Hebrew voice). */
  hebrewVoice: boolean;
}

/** Runs in the page before any app script. Kept self-contained: it is serialized. */
function installSpeechStubs(opts: InitOpts): void {
  const w = window as unknown as Record<string, unknown>;
  w.__spoken = [] as string[];
  w.__sttTranscript = '';
  w.__sttCalls = 0;

  const voices = opts.hebrewVoice
    ? [{ name: 'Stub Hebrew', lang: 'he-IL', localService: true, default: true, voiceURI: 'stub-he' }]
    : [];

  class FakeUtterance {
    text: string;
    lang = '';
    voice: unknown = null;
    rate = 1;
    pitch = 1;
    volume = 1;
    onend: (() => void) | null = null;
    onerror: (() => void) | null = null;
    onstart: (() => void) | null = null;
    constructor(text?: string) { this.text = text ?? ''; }
  }
  const synth = {
    speaking: false,
    pending: false,
    paused: false,
    getVoices: () => voices,
    speak(u: FakeUtterance) {
      (w.__spoken as string[]).push(u.text);
      setTimeout(() => { u.onstart?.(); u.onend?.(); }, 20);
    },
    cancel() { /* nothing is ever really playing */ },
    pause() { /* noop */ },
    resume() { /* noop */ },
    addEventListener() { /* noop */ },
    removeEventListener() { /* noop */ },
    onvoiceschanged: null,
  };
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
  Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: FakeUtterance, configurable: true });

  class FakeRecognition {
    lang = '';
    continuous = false;
    interimResults = false;
    maxAlternatives = 1;
    onresult: ((e: unknown) => void) | null = null;
    onerror: (() => void) | null = null;
    onend: (() => void) | null = null;
    start() {
      (w.__sttCalls as number)++;
      setTimeout(() => {
        const transcript = String(w.__sttTranscript ?? '');
        this.onresult?.({ results: [[{ transcript }]] });
        this.onend?.();
      }, 60);
    }
    stop() { /* noop */ }
    abort() { /* noop */ }
  }
  Object.defineProperty(window, 'webkitSpeechRecognition', { value: FakeRecognition, configurable: true });
}

export async function stubSpeech(target: Page | BrowserContext, hebrewVoice = true): Promise<void> {
  await target.addInitScript(installSpeechStubs, { hebrewVoice });
}

export const test = base.extend<{ game: Game }>({
  game: async ({ page }, use) => {
    await stubSpeech(page, true);
    await use(new Game(page));
  },
});

// ───────────── the Game driver ─────────────

export interface UrlOpts {
  seed?: number;
  /** ?fakeclock=1: the game clock is manual (fuses and exercise times); advance it with game.advanceClock. */
  fakeclock?: boolean;
  /** Extra query parameters, appended in order. */
  query?: Record<string, string | number | boolean>;
}

/** The URL every spec opens: `<path>?testhooks=1&seed=<n>[&fakeclock=1][&extra…]`. */
export function gameUrl(path = '/', o: UrlOpts = {}): string {
  const q = new URLSearchParams();
  q.set('testhooks', '1');
  q.set('seed', String(o.seed ?? 7));
  if (o.fakeclock) q.set('fakeclock', '1');
  for (const [k, v] of Object.entries(o.query ?? {})) q.set(k, String(v));
  return `${path}?${q.toString()}`;
}

export interface MathPlayOpts {
  /** ExerciseContext of the run (default 'mining'). */
  context?: string;
  /**
   * The hook's `timed` flag (default false). `false` forces the fuse off. A fuse appears only when this is true AND
   * the context is timed in the real rules: 'boss' or 'warmup' (a 'mob' only when the item is in night.fast).
   */
  timed?: boolean;
}

export const ALL_SCREENS = [
  'splash', 'onboarding', 'world', 'mining', 'crafting', 'inventory', 'night', 'boss',
  'recovery', 'quest', 'achievements', 'skins', 'share', 'map',
  'parent-gate', 'parent-home', 'parent-lists', 'parent-list-edit', 'parent-progress',
  'parent-settings', 'parent-guide',
] as const;

export const tid = (id: string) => `[data-testid="${id}"]`;

export class Game {
  constructor(readonly page: Page) {}

  /** Open the game. onboarded=true skips the 3 onboarding steps through the state hook. */
  async open(opts: { seed?: number; onboarded?: boolean; path?: string; fakeclock?: boolean; query?: UrlOpts['query'] } = {}): Promise<void> {
    const { seed = 7, onboarded = true, path = '/', fakeclock, query } = opts;
    await this.page.goto(gameUrl(path, { seed, fakeclock, query }));
    await this.page.waitForFunction(() => !!(window as unknown as { __hgram?: unknown }).__hgram, null, { timeout: 30_000 });
    await this.page.waitForSelector('#ui [data-testid^="screen-"], #ui .screen', { timeout: 30_000 });
    if (onboarded) {
      await this.setState((st) => { st.profile = { ...st.profile, name: 'דנה', onboarded: true }; });
      await this.go('world');
    }
  }

  async reopen(opts: { seed?: number; path?: string; fakeclock?: boolean; query?: UrlOpts['query'] } = {}): Promise<void> {
    const { seed = 7, path = '/', fakeclock, query } = opts;
    await this.page.goto(gameUrl(path, { seed, fakeclock, query }));
    await this.page.waitForFunction(() => !!(window as unknown as { __hgram?: unknown }).__hgram, null, { timeout: 30_000 });
    await this.page.waitForSelector('#ui .screen', { timeout: 30_000 });
    await this.tapSplashIfShown();
  }

  /** Returning players land on the splash first: tap it (also unlocks audio) to reach the world. */
  async tapSplashIfShown(): Promise<void> {
    const splash = this.page.locator(tid('splash-start'));
    if (await splash.count()) {
      await splash.click();
      await expect(this.page.locator('#ui')).not.toHaveAttribute('data-screen', 'splash');
    }
  }

  state(): Promise<any> {
    return this.page.evaluate(() => (window as any).__hgram.state());
  }

  /** Mutate the state through a function (serialized into the page). */
  async setState(fn: (st: any) => void): Promise<void> {
    await this.page.evaluate((src) => {
      const hg = (window as any).__hgram;
      const st = hg.state();
      // eslint-disable-next-line no-new-func
      new Function('st', src)(st);
      const patch: Record<string, unknown> = {};
      for (const k of Object.keys(st)) patch[k] = st[k];
      hg.setState(patch);
    }, `(${fn.toString()})(st)`);
  }

  async go(id: string, params?: Record<string, string>): Promise<void> {
    await this.page.evaluate(([i, p]) => (window as any).__hgram.go(i, p), [id, params] as const);
    await expect(this.page.locator('#ui')).toHaveAttribute('data-screen', id);
  }

  screen(): Promise<string> {
    return this.page.evaluate(() => (window as any).__hgram.screen());
  }

  spoken(): Promise<string[]> {
    return this.page.evaluate(() => (window as any).__spoken as string[]);
  }

  currentExercise(): Promise<any | null> {
    return this.page.evaluate(() => (window as any).__hgram.currentExercise());
  }

  private overlay: import('@playwright/test').ElementHandle | null = null;

  /** Wait for a (new, not fading out) exercise overlay and return its spec. */
  async waitExercise(timeout = 15_000): Promise<any> {
    const sel = `${tid('exercise')}:not(.ex-out)`;
    this.overlay = await this.page.waitForSelector(sel, { timeout });
    await this.page.waitForFunction(() => (window as any).__hgram.currentExercise() !== null, null, { timeout });
    return this.currentExercise();
  }

  /** Wait until the overlay returned by the last waitExercise() has left the DOM (the next one may already be up). */
  async overlayGone(timeout = 10_000): Promise<void> {
    const h = this.overlay;
    if (!h) return;
    await this.page.waitForFunction((el) => !el.isConnected, h, { timeout });
    this.overlay = null;
  }

  /** Answer the visible exercise through the hook (same code path as a real submit). */
  answer(correct: boolean): Promise<boolean> {
    return this.page.evaluate((c) => (window as any).__hgram.answerCurrent(c), correct);
  }

  /** Close the feedback panel of a wrong answer, or wait for the success flash to end. */
  async finishExercise(correct: boolean): Promise<void> {
    if (!correct) {
      await this.page.locator(tid('exercise-continue')).click();
    }
    await this.overlayGone();
  }

  /** Answer + dismiss. Returns the spec that was answered. */
  async answerAndClose(correct: boolean): Promise<any> {
    const spec = await this.waitExercise();
    expect(await this.answer(correct)).toBe(true);
    await this.finishExercise(correct);
    return spec;
  }

  /**
   * Solve the open exercise by REAL taps on its UI (options, tiles, our keyboard).
   * wrong=true picks/types something wrong instead.
   */
  async solveByTaps(wrong = false): Promise<any> {
    const p = this.page;
    const spec = await this.waitExercise();
    if (spec.game !== undefined) { await this.driveMath(wrong); return spec; } // a math game: keypad and tiles
    const answer: string = spec.answer;
    const wrongLetter = (not: string) => ['ק', 'ז', 'צ', 'ם'].find((c) => !not.includes(c)) ?? 'ק';
    switch (spec.type) {
      case 'missing-letter':
      case 'sound-alike': {
        const opt = wrong
          ? spec.options.find((o: string) => o !== answer)
          : answer;
        await p.locator(`${tid('options')} [data-option="${opt}"]`).click();
        await p.locator(tid('exercise-submit')).click();
        break;
      }
      case 'pick-correct': {
        const opt = wrong ? spec.options.find((o: string) => o !== answer) : answer;
        await p.locator(`${tid('options')} [data-option="${opt}"]`).click();
        await p.locator(tid('exercise-submit')).click();
        break;
      }
      case 'scramble':
      case 'hear-tiles': {
        const letters: string[] = Array.from(wrong ? Array.from(answer).reverse().join('') : answer);
        const used = new Set<string>();
        for (const ch of letters) {
          const tiles = p.locator(`${tid('tile-pool')} .tile:not([disabled])[data-letter="${ch}"]`);
          // choose a tile not yet placed
          const n = await tiles.count();
          let clicked = false;
          for (let i = 0; i < n; i++) {
            const t = tiles.nth(i);
            const id = await t.getAttribute('data-testid');
            if (id && !used.has(id)) { used.add(id); await t.click(); clicked = true; break; }
          }
          expect(clicked, `tile for ${ch}`).toBe(true);
        }
        if (wrong && answer.length > 1 && letters.join('') === answer) {
          // palindrome: nothing wrong to show; fall through (caller may retry)
        }
        await p.locator(tid('exercise-submit')).click();
        break;
      }
      case 'hear-type':
      case 'dictation': {
        const typed = wrong ? wrongLetter(answer) : answer;
        await this.typeOnKeyboard(typed);
        await p.locator(tid('key-submit')).click();
        break;
      }
      case 'find-mob': {
        await p.locator(tid(`word-${spec.wrongIndex}`)).click();
        await this.clearTypedLine('edit-line');
        const fixed: string = wrong ? 'ק' : (await this.findMobCorrect(spec));
        await this.typeOnKeyboard(fixed);
        await p.locator(tid('key-submit')).click();
        break;
      }
      case 'missing-word': {
        await this.typeOnKeyboard(wrong ? 'ק' : answer);
        await p.locator(tid('key-submit')).click();
        break;
      }
      case 'broken-ai': {
        await p.locator(tid('robot-skip')).click();
        await p.locator(tid('key-submit')).waitFor({ state: 'visible' });
        await expect(p.locator(`${tid('key-submit')}:not([disabled])`)).toBeVisible({ timeout: 15_000 });
        await this.clearTypedLine('robot-line');
        await this.typeOnKeyboard(wrong ? 'ק' : answer);
        await p.locator(tid('key-submit')).click();
        break;
      }
      default:
        throw new Error(`unknown exercise type ${spec.type}`);
    }
    return spec;
  }

  /** The corrected word for a find-mob exercise (sentence word list with the wrong word replaced). */
  private async findMobCorrect(spec: any): Promise<string> {
    // spec.answer is the corrected word itself (generate.ts); tolerate a full sentence too.
    const answer = String(spec.answer).trim();
    return /\s/.test(answer) ? (answer.split(/\s+/)[spec.wrongIndex] ?? '') : answer;
  }

  async typeOnKeyboard(text: string): Promise<void> {
    for (const ch of Array.from(text)) {
      if (ch === ' ') await this.page.locator(tid('key-space')).click();
      else await this.page.locator(`${tid('keyboard')} [data-key="${ch}"]`).click();
    }
  }

  async clearTypedLine(lineId: string): Promise<void> {
    const line = this.page.locator(tid(lineId));
    for (let i = 0; i < 40; i++) {
      const v = await line.getAttribute('data-value');
      if (!v) break;
      await this.page.locator(tid('key-backspace')).click();
    }
  }

  /** Whole mining round: real taps for the first `tapRounds` exercises, the hook for the rest. */
  async playRoundViaHook(correct: boolean | boolean[]): Promise<boolean[]> {
    const results: boolean[] = [];
    for (let i = 0; i < 5; i++) {
      const c = Array.isArray(correct) ? (correct[i] ?? true) : correct;
      await this.answerAndClose(c);
      results.push(c);
      // successive exercises are separated by the drop banner (~850 ms); the next exercise waits for it
      if (!c) await this.dismissAppleIfAny();
    }
    return results;
  }

  /** After a wrong answer the golden apple dialog may appear: decline it. */
  async dismissAppleIfAny(): Promise<void> {
    const decline = this.page.locator(tid('apple-decline'));
    try {
      await decline.waitFor({ state: 'visible', timeout: 1500 });
      await decline.click();
    } catch { /* no dialog */ }
  }

  // ───────────── math island (E0) ─────────────
  // Everything below drives window.__hgram hooks of plan section D (A1) and the real math UI.

  /** Dotted hook paths (MATH_HOOKS) that are not functions on this build. Empty = the contract is complete. */
  async missingHooks(names: readonly string[] = MATH_HOOKS): Promise<string[]> {
    return this.page.evaluate((list) => {
      const hg = (window as any).__hgram;
      return list.filter((path) => {
        let o = hg;
        for (const part of path.split('.')) { o = o?.[part]; }
        return typeof o !== 'function';
      });
    }, [...names]);
  }

  /** Throws a clear error naming the missing hook(s) instead of a bare "x is not a function". */
  async requireHooks(...names: string[]): Promise<void> {
    const missing = await this.missingHooks(names);
    if (missing.length) throw new Error(`test hook missing on window.__hgram: ${missing.join(', ')} (A1, src/app/testhooks.ts, plan section D)`);
  }

  /** The island the child is on. */
  async island(): Promise<IslandId> {
    await this.requireHooks('island');
    return this.page.evaluate(() => (window as any).__hgram.island());
  }

  /** A clone of one island's state (works for the parked island); null when it was never visited. */
  async islandState(id: IslandId): Promise<IslandState | null> {
    await this.requireHooks('islandState');
    return this.page.evaluate((i) => (window as any).__hgram.islandState(i), id);
  }

  /** The WorldView debug snapshot (blocks, mobs, island, fastMobs, …). */
  world(): Promise<any> {
    return this.page.evaluate(() => (window as any).__hgram.world());
  }

  /**
   * Switch islands and wait until the new island shows on the world screen.
   * viaUi=false: the hook (the same ctx.switchIsland as the map button, without the portal animation).
   * viaUi=true: world → map button → island tab → switch-island, with real taps.
   */
  async switchIsland(to: IslandId, o: { viaUi?: boolean } = {}): Promise<void> {
    const p = this.page;
    if ((await this.island()) !== to) {
      if (o.viaUi) {
        if ((await this.screen()) !== 'map') {
          if ((await this.screen()) !== 'world') await this.go('world');
          await p.locator(tid('btn-map')).tap();
          await expect(p.locator('#ui')).toHaveAttribute('data-screen', 'map');
        }
        await p.locator(tid(`island-tab-${to}`)).tap();
        await p.locator(tid('switch-island')).tap();
      } else {
        await this.requireHooks('switchIsland');
        await p.evaluate((i) => (window as any).__hgram.switchIsland(i), to);
      }
    }
    await expect(p.locator('#ui')).toHaveAttribute('data-screen', 'world', { timeout: 15_000 });
    await p.waitForFunction((i) => (window as any).__hgram.world().island === i, to, { timeout: 15_000 });
  }

  /** Per-key timer adaptation state (SaveState.timers). */
  timers(): Promise<Partial<Record<TimerKey, { factor: number; ratios: number[]; timeoutsInRow: number }>>> {
    return this.page.evaluate(() => (window as any).__hgram.timers());
  }

  /** Mark math items as learned (correct ≥ 2, box 1, not due): boss-readiness setups. */
  async learnMath(ids: readonly string[], level = 2): Promise<void> {
    await this.requireHooks('math.learn');
    await this.page.evaluate(([i, l]) => (window as any).__hgram.math.learn(i, l), [[...ids], level] as const);
  }

  /** Set the current island's night: mobs (item ids) and which of them are fast. */
  async forceNight(mobs: readonly string[], fast: readonly string[] = []): Promise<void> {
    await this.requireHooks('forceNight');
    await this.page.evaluate(([m, f]) => (window as any).__hgram.forceNight(m, f), [[...mobs], [...fast]] as const);
  }

  /** The spec of a ref, generated in the page (what the running app would generate). */
  async generateMath(ref: MathExerciseRef): Promise<MathExerciseSpec> {
    await this.requireHooks('math.generate');
    return this.page.evaluate((r) => (window as any).__hgram.math.generate(r), ref);
  }

  /**
   * Open one math exercise through the full play path (mastery, drops, hearts are settled when it ends) and wait
   * until it is on screen. Its outcome arrives later: `await game.mathOutcome()` after the exercise was finished.
   */
  async openMath(ref: MathExerciseRef, o: MathPlayOpts = {}): Promise<MathExerciseSpec> {
    await this.requireHooks('math.play');
    await this.page.evaluate(([r, context, timed]) => {
      const w = window as any;
      w.__mathResult = null;
      w.__mathPlay = w.__hgram.math.play(r, context, timed).then(
        (ok: unknown) => { w.__mathResult = { ok }; },
        (e: any) => { w.__mathResult = { err: String(e?.stack ?? e) }; },
      );
    }, [ref, o.context ?? 'mining', o.timed ?? false] as const);
    await this.page.waitForFunction(() => {
      const w = window as any;
      return w.__hgram.currentExercise() !== null || !!w.__mathResult?.err;
    }, null, { timeout: 15_000 });
    const failed = await this.page.evaluate(() => (window as any).__mathResult?.err as string | undefined);
    if (failed) throw new Error(`math.play rejected: ${failed}`);
    return this.waitExercise();
  }

  /** The MathOutcome of the exercise started by openMath, once it has been finished. */
  async mathOutcome(timeout = 15_000): Promise<MathOutcome> {
    const h = await this.page.waitForFunction(() => (window as any).__mathResult ?? false, null, { timeout });
    const r = (await h.jsonValue()) as { ok?: any; err?: string };
    if (r.err) throw new Error(`math.play rejected: ${r.err}`);
    // math.play may resolve with the outcome itself or a settle result that carries it
    return (r.ok?.outcome ?? r.ok) as MathOutcome;
  }

  /** The taps that solve the current math exercise from its state now; null when none is open. */
  async mathTaps(): Promise<MathTap[] | null> {
    await this.requireHooks('mathTaps');
    return this.page.evaluate(() => (window as any).__hgram.mathTaps());
  }

  /** One tap that is wrong for the next expected entry; null if none applies. */
  async mathWrongTap(): Promise<MathTap | null> {
    await this.requireHooks('mathWrongTap');
    return this.page.evaluate(() => (window as any).__hgram.mathWrongTap());
  }

  /** One real touch tap on a testid. */
  async tapTestid(testid: string): Promise<void> {
    await this.page.locator(tid(testid)).first().tap();
  }

  /**
   * Solve the open math exercise with real touch taps on its keypad and tiles.
   * upTo: stop after that many taps (to look at a mid-state). onTap: called after every tap (assert carry blocks etc.).
   * requery: ask the game for the solution again before every tap (it is then always "from the current state").
   */
  async tapSolution(o: { upTo?: number; requery?: boolean; onTap?: (tap: MathTap, index: number) => Promise<void> } = {}): Promise<MathTap[]> {
    const first = await this.mathTaps();
    expect(first, 'no math exercise is open (mathTaps() is null)').not.toBeNull();
    const done: MathTap[] = [];
    const total = first!.length;
    const n = Math.min(o.upTo ?? total, total);
    for (let i = 0; i < n; i++) {
      const tap = o.requery ? (await this.mathTaps())?.[0] : first![i];
      if (!tap) break;
      await this.tapTestid(tap.testid);
      done.push(tap);
      if (o.onTap) await o.onTap(tap, i);
    }
    return done;
  }

  /** One wrong real tap for the next expected entry. Returns the tap, or null when the game offers none. */
  async tapWrong(): Promise<MathTap | null> {
    const tap = await this.mathWrongTap();
    if (tap) await this.tapTestid(tap.testid);
    return tap;
  }

  /**
   * Make the open math exercise a miss with real taps: wrong taps until the feedback panel shows.
   * Vertical games reveal a cell after two wrong digits in it; a choice or tile game ends on one wrong tile;
   * a field game (the well, fact typing) needs its entry confirmed, so from the second wrong tap on the
   * enabled ✔ key is tapped too.
   */
  async tapUntilMiss(maxTaps = 8): Promise<void> {
    const feedback = this.page.locator(tid('exercise-feedback'));
    const ok = this.page.locator(`${tid('mkey-ok')}:not([disabled])`);
    for (let i = 0; i < maxTaps; i++) {
      if (await feedback.count()) return;
      const tap = await this.tapWrong();
      if (!tap) break;
      await this.page.waitForTimeout(80);
      if (i >= 1 && !(await feedback.count()) && (await ok.count()) && (await ok.first().isVisible())) await ok.first().tap();
      await this.page.waitForTimeout(80);
    }
    await expect(feedback, 'wrong taps never produced the miss feedback').toBeVisible({ timeout: 5000 });
  }

  /** Solve (or fail) the math exercise that is open, with real taps. Does not close the overlay. */
  async driveMath(wrong = false): Promise<void> {
    if (wrong) await this.tapUntilMiss();
    else await this.tapSolution();
  }

  /** waitExercise + real taps (correct or wrong). Returns the spec. */
  async solveMathByTaps(wrong = false): Promise<MathExerciseSpec> {
    const spec = await this.waitExercise();
    await this.driveMath(wrong);
    return spec;
  }

  /** The fuse of the current exercise (word or math); null when untimed. */
  async fuse(): Promise<FuseDebug | null> {
    await this.requireHooks('fuse');
    return this.page.evaluate(() => (window as any).__hgram.fuse());
  }

  /** Wait until the current exercise has a fuse and return it. */
  async waitFuse(timeout = 10_000): Promise<FuseDebug> {
    await this.requireHooks('fuse');
    const h = await this.page.waitForFunction(() => (window as any).__hgram.fuse() ?? false, null, { timeout });
    return (await h.jsonValue()) as FuseDebug;
  }

  /** True under ?fakeclock=1. */
  async clockIsFake(): Promise<boolean> {
    await this.requireHooks('clock.fake');
    return this.page.evaluate(() => (window as any).__hgram.clock.fake());
  }

  /**
   * Advance the manual game clock (runs the fuse and exercise-time ticks).
   * step: advance in chunks of that many ms, so ticks and pauses happen in order (default: one jump).
   */
  async advanceClock(ms: number, o: { step?: number } = {}): Promise<void> {
    if (!(await this.clockIsFake())) throw new Error('advanceClock needs the manual clock: open the game with { fakeclock: true } (?fakeclock=1)');
    const step = o.step && o.step > 0 ? o.step : ms;
    let left = ms;
    while (left > 0) {
      const d = Math.min(step, left);
      await this.page.evaluate((x) => (window as any).__hgram.clock.advance(x), d);
      left -= d;
    }
  }

  /** Advance the fake clock to limit + 1 ms on the current fuse; false when there is none. */
  async expireFuse(): Promise<boolean> {
    await this.requireHooks('expireFuse');
    return this.page.evaluate(() => (window as any).__hgram.expireFuse());
  }

  // ───────────── IndexedDB and the v1 fixture ─────────────

  /** Raw record of `hgram-<channel>` (default dev, store 'state'); undefined when absent. */
  idbGet(key: string, store: 'state' | 'audio' = 'state', channel: Channel = 'dev'): Promise<unknown> {
    return idbGet(this.page, channel, store, key);
  }
  idbKeys(store: 'state' | 'audio' = 'state', channel: Channel = 'dev'): Promise<string[]> {
    return idbKeys(this.page, channel, store);
  }

  /**
   * Boot the real app on the T2 v1 fixture (a months-old word-island save): seeds IndexedDB first, then opens the
   * game, taps through the splash and lands on the world. Returns the fixture record that was seeded.
   */
  async openWithV1Fixture(o: V1LoadOpts & { seed?: number; fakeclock?: boolean } = {}): Promise<any> {
    const record = await loadV1SaveFixture(this.page, o);
    await this.reopen({ seed: o.seed, path: o.path, fakeclock: o.fakeclock });
    await expect(this.page.locator('#ui')).toHaveAttribute('data-screen', 'world');
    return record;
  }

  /**
   * Boot the real app on the v2 fixture (tests/e2e/fixtures/v2-save.json: a phase-1 save with both islands, the math one
   * parked): seeds IndexedDB first, opens the game, taps through the splash and lands on the world. Returns the record
   * that was seeded. The phase-2 drivers (table, jump, citadel, new games) live in p2-helpers.ts (`p2(game)`).
   */
  async openWithV2Fixture(o: V2LoadOpts & { seed?: number; fakeclock?: boolean } = {}): Promise<any> {
    const record = await loadV2SaveFixture(this.page, o);
    await this.reopen({ seed: o.seed, path: o.path, fakeclock: o.fakeclock });
    await expect(this.page.locator('#ui')).toHaveAttribute('data-screen', 'world');
    return record;
  }
}

/** Collect console errors and page errors; tests can assert none occurred. */
export function trackErrors(page: Page): { errors: string[] } {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  return { errors };
}

/** Text of the visible app + its attributes that must never contain Latin letters. */
export async function latinLeaks(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const latin = /[A-Za-z]/;
    const roots = [document.getElementById('ui'), document.getElementById('overlay')].filter(Boolean) as HTMLElement[];
    const hidden = (el: Element) => {
      const cs = getComputedStyle(el);
      return cs.display === 'none' || cs.visibility === 'hidden';
    };
    for (const root of roots) {
      const walk = (el: Element) => {
        if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE') return;
        for (const a of ['aria-label', 'title', 'alt', 'placeholder']) {
          const v = el.getAttribute(a);
          if (v && latin.test(v)) out.push(`[${a}] ${el.tagName.toLowerCase()}: ${v}`);
        }
        for (const n of Array.from(el.childNodes)) {
          if (n.nodeType === Node.TEXT_NODE) {
            const t = n.textContent ?? '';
            if (latin.test(t) && !hidden(el)) out.push(`[text] ${el.tagName.toLowerCase()}.${(el as HTMLElement).className}: ${t.trim()}`);
          }
        }
        for (const c of Array.from(el.children)) walk(c);
      };
      walk(root);
    }
    if (latin.test(document.title)) out.push(`[title] ${document.title}`);
    return out;
  });
}

/** True when the page scrolls horizontally. */
export async function horizontalOverflow(page: Page): Promise<{ overflow: boolean; sw: number; cw: number; culprits: string[] }> {
  return page.evaluate(() => {
    const de = document.documentElement;
    const vw = window.innerWidth;
    const culprits: string[] = [];
    document.querySelectorAll('#ui *, #overlay *').forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') return;
      if (r.right > vw + 1 || r.left < -1) {
        const cls = (el as HTMLElement).className?.toString().slice(0, 40);
        culprits.push(`${el.tagName.toLowerCase()}.${cls} [${Math.round(r.left)}..${Math.round(r.right)}]`);
      }
    });
    const sw = Math.max(de.scrollWidth, document.body.scrollWidth);
    return { overflow: sw > vw + 1, sw, cw: vw, culprits: culprits.slice(0, 8) };
  });
}
