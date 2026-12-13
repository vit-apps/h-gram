/**
 * Shared e2e fixtures for the phone suite.
 *
 *  - Stubs speechSynthesis (a Hebrew voice, utterances recorded to window.__spoken)
 *    and webkitSpeechRecognition (answers window.__sttTranscript) before the app boots.
 *  - Helpers to open the game with ?testhooks=1&seed=7, skip onboarding, and drive
 *    exercises either through __hgram.answerCurrent or by real taps.
 */
import { test as base, expect, type Page, type BrowserContext } from '@playwright/test';

export { expect };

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
  async open(opts: { seed?: number; onboarded?: boolean; path?: string } = {}): Promise<void> {
    const { seed = 7, onboarded = true, path = '/' } = opts;
    await this.page.goto(`${path}?testhooks=1&seed=${seed}`);
    await this.page.waitForFunction(() => !!(window as unknown as { __hgram?: unknown }).__hgram, null, { timeout: 30_000 });
    await this.page.waitForSelector('#ui [data-testid^="screen-"], #ui .screen', { timeout: 30_000 });
    if (onboarded) {
      await this.setState((st) => { st.profile = { ...st.profile, name: 'דנה', onboarded: true }; });
      await this.go('world');
    }
  }

  async reopen(opts: { seed?: number; path?: string } = {}): Promise<void> {
    const { seed = 7, path = '/' } = opts;
    await this.page.goto(`${path}?testhooks=1&seed=${seed}`);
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
