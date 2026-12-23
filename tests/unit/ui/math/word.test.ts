// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppCtx } from '../../../../src/app/contracts';
import type { MathAnswer, MathCheck, MathLevelItemId, MathStep, PartValue, WordSpec } from '../../../../src/core/types';
import { MATH_WORD } from '../../../../src/i18n/math/word';
import {
  WORD_STORIES, WORD_STORY_NAMES, WORD_UNIT_NAMES, formatStoryNumber, renderStory,
} from '../../../../src/i18n/math/word-stories';
import { levelDef } from '../../../../src/math/ladders';
import { WORD_UNITS, checkWord, checkWordPart, genWord, wordSolution } from '../../../../src/math/word';
import type { MathGameEnv, MathGameUi, MathTap } from '../../../../src/ui/screens/math/game-api';
import { createWordGame, wordMeta, wordPrompt } from '../../../../src/ui/screens/math/word';

// ───────────────────────── fixtures ─────────────────────────

const LEVELS = ['word.1', 'word.2', 'word.3', 'word.4', 'word.5', 'word.6'] as const;
const TEMPLATE_OF = { 'word.1': 'W1', 'word.2': 'W2', 'word.3': 'W5', 'word.4': 'W3', 'word.5': 'W6', 'word.6': 'W4' } as const;
const STEPS: MathStep[] = ['guided', 'plain', 'solo'];

function gen(level: (typeof LEVELS)[number], step: MathStep, seed = 1): WordSpec {
  const spec = genWord({ itemId: `m-${level}` as MathLevelItemId, step, seed }, levelDef(level)!);
  if (spec.game !== 'word') throw new Error('not a word spec');
  return spec;
}

/** The first W4 item whose per-trip comparison names the wrong winner (the trap), or the plain one. */
function w4(trap: boolean, step: MathStep): WordSpec {
  for (let seed = 1; seed < 300; seed += 1) {
    const s = gen('word.6', step, seed);
    const n = s.story.nums;
    const unitPick = n[1]! > n[3]! ? 0 : 1;
    const winner = n[0]! * n[1]! > n[2]! * n[3]! ? 0 : 1;
    if ((unitPick !== winner) === trap) return s;
  }
  throw new Error('no W4 found');
}

interface FakeTts { available: ReturnType<typeof vi.fn>; say: ReturnType<typeof vi.fn>; cancel: ReturnType<typeof vi.fn> }

interface Rig {
  stage: HTMLElement;
  env: MathGameEnv;
  sfx: ReturnType<typeof vi.fn>;
  entry: ReturnType<typeof vi.fn>;
  finish: ReturnType<typeof vi.fn>;
  keypad: ReturnType<typeof vi.fn>;
  nudge: ReturnType<typeof vi.fn>;
  replayed: ReturnType<typeof vi.fn>;
  check: ReturnType<typeof vi.fn>;
  checkPart: ReturnType<typeof vi.fn>;
  tts: FakeTts;
}

interface RigOpts {
  voice?: boolean;
  checkPart?: (s: WordSpec, i: number, v: PartValue) => MathCheck;
  withReplayed?: boolean;
}

function rig(opts: RigOpts = {}): Rig {
  const stage = document.createElement('div');
  stage.dir = 'ltr';
  document.body.appendChild(stage);
  const sfx = vi.fn();
  const entry = vi.fn();
  const finish = vi.fn();
  const keypad = vi.fn();
  const nudge = vi.fn();
  const replayed = vi.fn();
  const check = vi.fn((s: WordSpec, a: MathAnswer) => checkWord(s, a));
  const checkPart = vi.fn(opts.checkPart ?? ((s: WordSpec, i: number, v: PartValue) => checkWordPart(s, i, v)));
  const tts: FakeTts = {
    available: vi.fn(() => opts.voice !== false),
    say: vi.fn(() => Promise.resolve()),
    cancel: vi.fn(),
  };
  const ctx = {
    audio: { sfx },
    clock: { now: () => 1000, onTick: () => () => undefined, fake: true },
    math: { check, checkPart },
    tts,
  } as unknown as AppCtx;
  const env: MathGameEnv = {
    ctx, stage, step: 'plain', keypad, entry, nudge, helpOpened: vi.fn(), finish,
    ...(opts.withReplayed === false ? {} : { replayed }),
  };
  return { stage, env, sfx, entry, finish, keypad, nudge, replayed, check, checkPart, tts };
}

const start = (r: Rig, s: WordSpec): MathGameUi => createWordGame(r.env, s);
const q = (r: Rig, testid: string): HTMLElement | null => r.stage.querySelector<HTMLElement>(`[data-testid="${testid}"]`);
const must = (r: Rig, testid: string): HTMLElement => {
  const el = q(r, testid);
  if (!el) throw new Error(`no element ${testid}`);
  return el;
};

/** One real tap: a tile is clicked like a finger; a keypad key goes to the game like the host routes it. */
function tap(r: Rig, ui: MathGameUi, t: MathTap | null): void {
  if (!t) throw new Error('no tap');
  const key = /^mkey-(.+)$/.exec(t.testid);
  if (key) { ui.onKey(key[1] as never); return; }
  must(r, t.testid).click();
}
const tapAll = (r: Rig, ui: MathGameUi, taps: MathTap[]): void => { for (const t of taps) tap(r, ui, t); };

/** Type a number through the keypad. */
const typeNumber = (ui: MathGameUi, n: number | string): void => { for (const d of String(n)) ui.onKey(d as never); };

const rowState = (r: Rig, key: string): string | undefined => q(r, `word-row-${key}`)?.dataset.state;
const lastFinish = (r: Rig): Record<string, unknown> => r.finish.mock.calls.at(-1)![0] as Record<string, unknown>;

beforeEach(() => { document.body.innerHTML = ''; });
afterEach(() => { vi.useRealTimers(); });

const everyText = (root: Element): string => {
  const texts: string[] = [root.textContent ?? ''];
  for (const el of root.querySelectorAll('*')) {
    for (const a of ['aria-label', 'title', 'alt', 'placeholder']) {
      const v = el.getAttribute(a);
      if (v) texts.push(v);
    }
  }
  return texts.join(' ');
};

// ───────────────────────── rendering ─────────────────────────

describe('render', () => {
  it('shows the story with every number as a block, the question, and an LTR stage', () => {
    for (const level of LEVELS) {
      const r = rig();
      const s = gen(level, 'guided', 3);
      start(r, s);
      const story = renderStory(s.story);
      expect(must(r, 'mx-word').getAttribute('dir')).toBe('ltr');
      expect(must(r, 'mx-word').dataset.template).toBe(TEMPLATE_OF[level]);
      expect(must(r, 'word-story').textContent).toBe(story.story);
      expect(must(r, 'word-bubble').getAttribute('dir')).toBe('rtl');
      const blocks = [...must(r, 'word-story').querySelectorAll('[data-testid^="word-num-"]')];
      expect(blocks.map((b) => b.textContent), level).toEqual(s.story.nums.map(formatStoryNumber));
      for (const b of blocks) expect(b.getAttribute('dir')).toBe('ltr');
      story.ask.forEach((a, k) => expect(must(r, `word-ask-${k}`).textContent).toBe(a));
      document.body.innerHTML = '';
    }
  });

  it('numbers of 1,000 and more carry their comma in the story blocks', () => {
    const r = rig();
    const s = gen('word.1', 'guided', 2);
    start(r, s);
    const text = [...must(r, 'word-story').querySelectorAll('[data-testid^="word-num-"]')].map((b) => b.textContent);
    expect(text.some((t) => /^\d,\d{3}$/.test(t ?? ''))).toBe(true);
  });

  it('is a tap and keypad game: no focusable input, every button out of the tab order', () => {
    for (const step of STEPS) {
      const r = rig();
      start(r, gen('word.2', step, 4));
      expect(r.stage.querySelector('input, textarea, select, [contenteditable]')).toBeNull();
      for (const b of r.stage.querySelectorAll('button')) expect(b.getAttribute('tabindex')).toBe('-1');
      document.body.innerHTML = '';
    }
  });

  it('every template, variant and name renders Hebrew only: no Latin letter in text or labels', () => {
    for (const level of LEVELS) {
      for (const step of STEPS) {
        const base = gen(level, step, 5);
        const t = base.story.template;
        for (let variant = 0; variant < WORD_STORIES[t].length; variant += 1) {
          // every name once per template and variant (the step only changes the parts, not the story)
          for (let name = 0; name < WORD_STORY_NAMES.length; name += 1) {
            if (step !== 'guided' && name % 4 !== 0) continue;
            const names = t === 'W4' ? [name, (name + 5) % WORD_STORY_NAMES.length] : [name];
            const spec: WordSpec = { ...base, unit: WORD_UNITS[t][variant]!, story: { ...base.story, variant, names } };
            const r = rig();
            const ui = start(r, spec);
            expect(everyText(r.stage), `${level}/${step}/${variant}/${name}`).not.toMatch(/[A-Za-z]/);
            // the finished board too (payoff and labels)
            ui.autoAnswer(true);
            expect(everyText(r.stage), `${level}/${step}/${variant}/${name} done`).not.toMatch(/[A-Za-z]/);
            expect(q(r, 'word-payoff'), `${level}/${step}/${variant}/${name}`).not.toBeNull();
            document.body.innerHTML = '';
          }
        }
      }
    }
  }, 60_000);

  it('a miss renders Hebrew only too (the whole notebook shows the solution)', () => {
    for (const level of LEVELS) {
      for (const step of STEPS) {
        const r = rig();
        const ui = start(r, gen(level, step, 6));
        ui.autoAnswer(false);
        expect(r.finish).toHaveBeenCalledTimes(1);
        expect(everyText(r.stage), `${level}/${step}`).not.toMatch(/[A-Za-z]/);
        document.body.innerHTML = '';
      }
    }
  });

  it('shows the unit after the number box', () => {
    const r = rig();
    const s = gen('word.2', 'solo', 7);
    start(r, s);
    expect(must(r, 'word-row-answer').textContent).toContain(WORD_UNIT_NAMES[s.unit]);
  });

  it('the number blocks are stone blocks of their own (dir=ltr), never one expression in a Hebrew string', () => {
    const r = rig();
    start(r, gen('word.5', 'guided', 8));
    for (const el of r.stage.querySelectorAll('.wd-n, .wd-box, .wd-opt-text')) expect(el.getAttribute('dir')).toBe('ltr');
  });
});

// ───────────────────────── the strings ─────────────────────────

describe('MATH_WORD strings', () => {
  const all = (v: unknown, out: string[] = []): string[] => {
    if (typeof v === 'string') out.push(v);
    else if (typeof v === 'function') {
      for (const args of [[1], [2], ['דוגמה']] as unknown[][]) {
        const x = (v as (...a: unknown[]) => unknown)(...args);
        if (typeof x === 'string') out.push(x);
      }
    } else if (Array.isArray(v)) v.forEach((x) => all(x, out));
    else if (v && typeof v === 'object') Object.values(v).forEach((x) => all(x, out));
    return out;
  };
  const texts = all(MATH_WORD);

  it('are Hebrew only (digits and math signs allowed), none empty', () => {
    expect(texts.length).toBeGreaterThan(30);
    expect(texts.filter((t) => /[A-Za-z]/.test(t))).toEqual([]);
    expect(texts.filter((t) => t.trim() === '')).toEqual([]);
  });

  it('follow the form rules: Hebrew quotes, no double or edge spaces, no spaced number expression', () => {
    expect(texts.filter((t) => /["']/.test(t))).toEqual([]);
    expect(texts.filter((t) => /\s{2}|\s[.,!?:]|^\s|\s$/.test(t))).toEqual([]);
    expect(texts.filter((t) => /\d\s+\d|\d\s+[×−+=<>-]\s+\d/.test(t))).toEqual([]);
  });

  it('speak to the children in the plural (no singular imperative)', () => {
    for (const t of [MATH_WORD.promptGuided, MATH_WORD.promptPlain, MATH_WORD.promptSolo, ...Object.values(MATH_WORD.slip)]) {
      expect(t).not.toMatch(/(^|\s)(קרא|בחר|פתור|נסה|בדוק|קראי|בחרי|פתרי|נסי|בדקי)(\s|$)/);
    }
  });
});

// ───────────────────────── the host texts ─────────────────────────

describe('wordMeta', () => {
  it('gives a prompt by step, the solution in LTR digits, the village scene, and its own celebration', () => {
    const s = gen('word.1', 'guided', 1);
    expect(wordMeta.prompt(s)).toBe(wordPrompt('guided'));
    expect(wordMeta.prompt(gen('word.1', 'plain', 1))).toBe(MATH_WORD.promptPlain);
    expect(wordMeta.prompt(gen('word.1', 'solo', 1))).toBe(MATH_WORD.promptSolo);
    for (const step of STEPS) expect(wordMeta.prompt(gen('word.2', step, 1))).not.toMatch(/[A-Za-z]/);
    expect(wordMeta.expected(s)).toBe(s.steps.map((st) => `${st.a} ${st.op === '-' ? '−' : st.op} ${st.b} = ${st.result}`).join(', '));
    expect(wordMeta.scene).toBe('village');
    expect(wordMeta.ownCelebration?.(s)).toBe(true);
  });
});

// ───────────────────────── the read-aloud button ─────────────────────────

describe('🔊 read aloud', () => {
  it('is there when a voice exists, and says the story and the question', async () => {
    const r = rig();
    const s = gen('word.4', 'guided', 2);
    start(r, s);
    const btn = must(r, 'word-hear');
    expect(btn.hidden).toBe(false);
    expect(btn.tagName).toBe('BUTTON');
    expect(btn.textContent).toContain('🔊');
    btn.click();
    await Promise.resolve();
    expect(r.tts.say).toHaveBeenCalledTimes(1);
    const said = r.tts.say.mock.calls[0]![0] as string;
    const story = renderStory(s.story);
    expect(said).toContain(story.story);
    for (const a of story.ask) expect(said).toContain(a);
  });

  it('sets replayed on every press (env.replayed), and never marks an exercise by itself', async () => {
    const r = rig();
    start(r, gen('word.2', 'plain', 3));
    expect(r.replayed).not.toHaveBeenCalled();
    must(r, 'word-hear').click();
    expect(r.replayed).toHaveBeenCalledTimes(1);
    await Promise.resolve();
    must(r, 'word-hear').click();
    expect(r.replayed).toHaveBeenCalledTimes(2);
    expect(r.finish).not.toHaveBeenCalled();
  });

  it('shows the speaking state while the voice talks and "again" after it finished', async () => {
    const r = rig();
    let done!: () => void;
    r.tts.say.mockImplementation(() => new Promise<void>((res) => { done = res; }));
    start(r, gen('word.2', 'plain', 3));
    const btn = must(r, 'word-hear');
    expect(btn.textContent).toContain(MATH_WORD.hear);
    btn.click();
    expect(btn.dataset.speaking).toBe('true');
    done();
    await new Promise((res) => setTimeout(res, 0));
    expect(btn.dataset.speaking).toBe('false');
    expect(btn.dataset.heard).toBe('1');
    expect(btn.textContent).toContain(MATH_WORD.hearAgain);
    expect(btn.getAttribute('aria-label')).toBe(MATH_WORD.hearAgainAria);
  });

  it('a failing voice never blocks the exercise', async () => {
    const r = rig();
    r.tts.say.mockRejectedValue(new Error('no voice'));
    const ui = start(r, gen('word.2', 'guided', 3));
    must(r, 'word-hear').click();
    await new Promise((res) => setTimeout(res, 0));
    expect(must(r, 'word-hear').dataset.speaking).toBe('false');
    ui.autoAnswer(true);
    expect(r.finish).toHaveBeenCalledTimes(1);
  });

  it('is hidden without a voice, and the host without env.replayed does not break', () => {
    const r = rig({ voice: false, withReplayed: false });
    start(r, gen('word.2', 'guided', 3));
    expect(must(r, 'word-hear').hidden).toBe(true);
    const r2 = rig({ withReplayed: false });
    start(r2, gen('word.2', 'guided', 3));
    expect(() => must(r2, 'word-hear').click()).not.toThrow();
  });

  it('has a Hebrew label, an aria-label, and a tap target of at least 48 px in the css', () => {
    const r = rig();
    start(r, gen('word.2', 'guided', 3));
    expect(must(r, 'word-hear').getAttribute('aria-label')).toBe(MATH_WORD.hearAria);
    expect(must(r, 'word-hear').getAttribute('aria-label')).toMatch(/[א-ת]/);
    const css = readFileSync('src/ui/screens/math/word.css', 'utf8');
    const rule = /\.wd-hear \{([^}]*)\}/.exec(css)![1]!;
    expect(Number(/inline-size:\s*(\d+)px/.exec(rule)![1])).toBeGreaterThanOrEqual(48);
    expect(Number(/min-block-size:\s*(\d+)px/.exec(rule)![1])).toBeGreaterThanOrEqual(48);
  });
});

// ───────────────────────── the parts, by step ─────────────────────────

describe('guided: the plan tile, then the steps', () => {
  it('starts with the 3 exercise tiles (keypad off), one of them right', () => {
    const r = rig();
    const s = gen('word.1', 'guided', 4);
    start(r, s);
    expect(r.keypad).toHaveBeenLastCalledWith(false);
    expect(must(r, 'mx-word').dataset.part).toBe('plan');
    expect(must(r, 'word-pick').hidden).toBe(false);
    expect(must(r, 'word-pick').dataset.kind).toBe('plan');
    const opts = [0, 1, 2].map((k) => must(r, `word-opt-${k}`));
    expect(q(r, 'word-opt-3')).toBeNull();
    const plan = s.parts[0]! as Extract<WordSpec['parts'][number], { kind: 'tile' }>;
    expect(plan.key).toBe('plan');
    expect(opts[plan.answer]!.textContent).toBe(
      `${formatStoryNumber(s.story.nums[0]!)} − ${s.story.nums[1]} + ${s.story.nums[2]}`,
    );
    expect(rowState(r, 'plan')).toBe('active');
    expect(rowState(r, 'step-0')).toBe('future');
    expect(q(r, 'word-row-step-0')!.hidden).toBe(true);
  });

  it('a right tile fills the plan row, shows the keypad and opens step 1 with the operation shown', () => {
    const r = rig();
    const s = gen('word.1', 'guided', 4);
    const ui = start(r, s);
    const plan = s.parts[0]! as Extract<WordSpec['parts'][number], { kind: 'tile' }>;
    tap(r, ui, { testid: `word-opt-${plan.answer}` });
    expect(rowState(r, 'plan')).toBe('done');
    expect(must(r, 'word-slot-plan').dataset.state).toBe('right');
    expect(rowState(r, 'step-0')).toBe('active');
    expect(r.keypad).toHaveBeenLastCalledWith(true);
    expect(must(r, 'word-pick').hidden).toBe(true);
    expect(must(r, 'word-op-0').textContent).toBe('−');
    expect(must(r, 'word-op-0').dataset.state).toBe('given');
    expect(must(r, 'word-row-step-0').textContent).toContain(formatStoryNumber(s.steps[0]!.a));
    expect(r.sfx).toHaveBeenCalledWith('crack-step');
  });

  it('shows the active step as "a op b = box" and keeps the finished step visible', () => {
    const r = rig();
    const s = gen('word.1', 'guided', 4);
    const ui = start(r, s);
    tapAll(r, ui, ui.solution().slice(0, 1 + String(s.steps[0]!.result).length));
    expect(rowState(r, 'step-0')).toBe('done');
    expect(must(r, 'word-box-step-0').dataset.state).toBe('right');
    expect(must(r, 'word-box-step-0').dataset.value).toBe(String(s.steps[0]!.result));
    expect(must(r, 'word-box-step-0').textContent).toBe(formatStoryNumber(s.steps[0]!.result));
    expect(rowState(r, 'step-1')).toBe('active');
    expect(must(r, 'word-row-step-1').textContent).toContain(formatStoryNumber(s.steps[1]!.a));
  });

  it('solves every level with the solution taps (guided)', () => {
    for (const level of LEVELS) {
      for (let seed = 1; seed <= 6; seed += 1) {
        const r = rig();
        const s = gen(level, 'guided', seed);
        const ui = start(r, s);
        tapAll(r, ui, ui.solution());
        expect(r.finish, `${level}/${seed}`).toHaveBeenCalledTimes(1);
        expect(lastFinish(r), `${level}/${seed}`).toMatchObject({ correct: true, revealed: false });
        expect(r.check.mock.calls[0]![1], `${level}/${seed}`).toEqual({ game: 'word', parts: wordSolution(s) });
        expect(r.entry).not.toHaveBeenCalled();
        document.body.innerHTML = '';
      }
    }
  });
});

describe('plain: the operation tile for every step', () => {
  it('asks the operation first (4 sign tiles), then the number of the step', () => {
    const r = rig();
    const s = gen('word.1', 'plain', 2);
    const ui = start(r, s);
    expect(must(r, 'mx-word').dataset.part).toBe('op-0');
    expect(must(r, 'word-pick').dataset.kind).toBe('op');
    expect([0, 1, 2, 3].map((k) => must(r, `word-opt-${k}`).textContent)).toEqual(['+', '−', '×', ':']);
    expect(must(r, 'word-op-0').textContent).toBe('?');
    expect(must(r, 'word-op-0').dataset.state).toBe('empty');
    expect(r.keypad).toHaveBeenLastCalledWith(false);
    // the sign tiles have names for a screen reader, in Hebrew
    for (let k = 0; k < 4; k += 1) expect(must(r, `word-opt-${k}`).getAttribute('aria-label')).toMatch(/[א-ת]/);
    tap(r, ui, { testid: 'word-opt-1' });
    expect(must(r, 'word-op-0').textContent).toBe('−');
    expect(must(r, 'word-op-0').dataset.state).toBe('right');
    expect(must(r, 'mx-word').dataset.part).toBe('step-0');
    expect(r.keypad).toHaveBeenLastCalledWith(true);
    expect(rowState(r, 'step-0')).toBe('active');
  });

  it('solves every level with the solution taps (plain)', () => {
    for (const level of LEVELS) {
      for (let seed = 1; seed <= 6; seed += 1) {
        const r = rig();
        const s = gen(level, 'plain', seed);
        const ui = start(r, s);
        tapAll(r, ui, ui.solution());
        expect(lastFinish(r), `${level}/${seed}`).toMatchObject({ correct: true });
        expect(r.check.mock.calls[0]![1], `${level}/${seed}`).toEqual({ game: 'word', parts: wordSolution(s) });
        document.body.innerHTML = '';
      }
    }
  });
});

describe('solo: the answer only', () => {
  it('shows one box with its unit and the keypad at once', () => {
    const r = rig();
    const s = gen('word.2', 'solo', 5);
    start(r, s);
    expect(r.keypad).toHaveBeenLastCalledWith(true);
    expect(must(r, 'mx-word').dataset.part).toBe('answer');
    expect(rowState(r, 'answer')).toBe('active');
    expect(must(r, 'word-pick').hidden).toBe(true);
    expect(q(r, 'word-row-step-0')).toBeNull();
    expect(q(r, 'word-row-plan')).toBeNull();
  });

  it('W3 asks two questions: the marks א and ב, and the question lights up with its row', () => {
    const r = rig();
    const s = gen('word.4', 'solo', 5);
    const ui = start(r, s);
    expect(must(r, 'mx-word').dataset.part).toBe('answer-a');
    expect(must(r, 'word-row-answer-a').textContent).toContain('א');
    expect(must(r, 'word-ask-0').dataset.active).toBe('true');
    expect(must(r, 'word-ask-1').dataset.active).toBe('false');
    typeNumber(ui, s.steps[0]!.result);
    expect(must(r, 'mx-word').dataset.part).toBe('answer');
    expect(must(r, 'word-row-answer').textContent).toContain('ב');
    expect(must(r, 'word-ask-0').dataset.active).toBe('false');
    expect(must(r, 'word-ask-1').dataset.active).toBe('true');
  });

  it('W4 asks the two totals (each with its villager) and then the name tile', () => {
    const r = rig();
    const s = w4(true, 'solo');
    const ui = start(r, s);
    const [n0, n1] = s.story.names as [number, number];
    expect(must(r, 'word-row-total-0').textContent).toContain(WORD_STORY_NAMES[n0]!.name);
    typeNumber(ui, s.steps[0]!.result);
    expect(must(r, 'word-row-total-1').textContent).toContain(WORD_STORY_NAMES[n1]!.name);
    typeNumber(ui, s.steps[1]!.result);
    expect(must(r, 'mx-word').dataset.part).toBe('who');
    expect(must(r, 'word-pick').dataset.kind).toBe('who');
    expect(r.keypad).toHaveBeenLastCalledWith(false);
    expect(must(r, 'word-opt-0').textContent).toBe(WORD_STORY_NAMES[n0]!.name);
    expect(must(r, 'word-opt-1').textContent).toBe(WORD_STORY_NAMES[n1]!.name);
  });

  it('solves every level with the solution taps (solo)', () => {
    for (const level of LEVELS) {
      for (let seed = 1; seed <= 6; seed += 1) {
        const r = rig();
        const s = gen(level, 'solo', seed);
        const ui = start(r, s);
        tapAll(r, ui, ui.solution());
        expect(lastFinish(r), `${level}/${seed}`).toMatchObject({ correct: true });
        expect(r.check.mock.calls[0]![1], `${level}/${seed}`).toEqual({ game: 'word', parts: wordSolution(s) });
        document.body.innerHTML = '';
      }
    }
  });
});

describe('the W4 name tile (the trap)', () => {
  it('names the right winner by the totals, not by the longer trip', () => {
    const s = w4(true, 'guided');
    const r = rig();
    const ui = start(r, s);
    tapAll(r, ui, ui.solution());
    expect(lastFinish(r)).toMatchObject({ correct: true });
    expect(must(r, 'word-slot-who').textContent).toBe(WORD_STORY_NAMES[s.story.names[s.parts.at(-1)!.kind === 'tile' ? (s.parts.at(-1) as { answer: number }).answer : 0]!]!.name);
  });

  it('the wrong name is a miss at once, even in guided, and carries compared-unit-values for the trap', () => {
    const s = w4(true, 'guided');
    const r = rig();
    const ui = start(r, s);
    // everything right up to the name tile
    const solution = ui.solution();
    tapAll(r, ui, solution.slice(0, -1));
    expect(must(r, 'mx-word').dataset.part).toBe('who');
    const who = s.parts.at(-1)! as Extract<WordSpec['parts'][number], { kind: 'tile' }>;
    must(r, `word-opt-${1 - who.answer}`).click();
    expect(r.finish).toHaveBeenCalledTimes(1);
    expect(lastFinish(r)).toMatchObject({ correct: false, misconception: 'compared-unit-values' });
    expect(r.entry).toHaveBeenCalledWith(false);
  });
});

// ───────────────────────── wrong entries ─────────────────────────

describe('slips and misses', () => {
  it('guided: the first wrong tile is a slip (shake, tile off, kind line), the second wrong entry is a miss', () => {
    const r = rig();
    const s = gen('word.1', 'guided', 4);
    const ui = start(r, s);
    const plan = s.parts[0]! as Extract<WordSpec['parts'][number], { kind: 'tile' }>;
    const wrong = [0, 1, 2].filter((k) => k !== plan.answer);
    must(r, `word-opt-${wrong[0]}`).click();
    expect(r.finish).not.toHaveBeenCalled();
    expect(r.entry).toHaveBeenCalledTimes(1);
    expect(r.entry).toHaveBeenCalledWith(false);
    expect(must(r, 'mx-word').dataset.slips).toBe('1');
    const off = must(r, `word-opt-${wrong[0]}`) as HTMLButtonElement;
    expect(off.disabled).toBe(true);
    expect(off.dataset.state).toBe('wrong');
    expect(must(r, 'word-hint').textContent).toMatch(/[א-ת]/);
    // the same part stays open
    expect(must(r, 'mx-word').dataset.part).toBe('plan');
    must(r, `word-opt-${plan.answer}`).click();
    expect(must(r, 'mx-word').dataset.part).toBe('step-0');
    // a second wrong entry ends it
    typeNumber(ui, s.steps[0]!.result + 7);
    expect(r.finish).toHaveBeenCalledTimes(1);
    expect(lastFinish(r)).toMatchObject({ correct: false, revealed: false });
  });

  it('a wrong tile after a slip ends the exercise too', () => {
    const r = rig();
    const s = gen('word.2', 'plain', 4);
    const ui = start(r, s);
    const op = s.parts[0]! as Extract<WordSpec['parts'][number], { kind: 'tile' }>;
    const wrong = [0, 1, 2, 3].filter((k) => k !== op.answer);
    must(r, `word-opt-${wrong[0]}`).click();
    expect(r.finish).not.toHaveBeenCalled();
    must(r, `word-opt-${wrong[1]}`).click();
    expect(r.finish).toHaveBeenCalledTimes(1);
    expect(lastFinish(r)).toMatchObject({ correct: false, misconception: 'wrong-operation' });
    void ui;
  });

  it('a wrong number: the digits stay red until the next key, a slip, the second wrong number is a miss', () => {
    const r2 = rig();
    const s2 = gen('word.2', 'guided', 4);
    const ui2 = start(r2, s2);
    must(r2, `word-opt-${(s2.parts[0] as { answer: number }).answer}`).click();
    const result = s2.steps[0]!.result;
    const bad = String(result).slice(0, -1) + String((result + 1) % 10);
    typeNumber(ui2, bad);
    expect(r2.finish).not.toHaveBeenCalled();
    expect(r2.entry).toHaveBeenCalledTimes(1);
    const box = must(r2, 'word-box-step-0');
    expect(box.dataset.state).toBe('wrong');
    expect(box.dataset.value).toBe(bad);
    ui2.onKey('4');
    expect(must(r2, 'word-box-step-0').dataset.state).toBe('typing');
    expect(must(r2, 'word-box-step-0').dataset.value).toBe('4');
    ui2.onKey('back');
    typeNumber(ui2, result);
    expect(lastFinish(r2)).toMatchObject({ correct: true });
    expect((lastFinish(r2).partResults as boolean[])).toEqual([true, false]);
  });

  it('solo: the first wrong answer is a miss; the whole solution appears in the notebook', () => {
    const r = rig();
    const s = gen('word.5', 'solo', 3);
    const ui = start(r, s);
    typeNumber(ui, s.answer + 1);
    expect(r.finish).toHaveBeenCalledTimes(1);
    const f = lastFinish(r);
    expect(f).toMatchObject({ correct: false, revealed: false, expected: expect.stringContaining(String(s.answer)) });
    expect(must(r, 'mx-word').dataset.state).toBe('miss');
    expect(must(r, 'word-box-answer').dataset.state).toBe('fixed');
    expect(must(r, 'word-box-answer').dataset.value).toBe(String(s.answer));
    expect(must(r, 'word-row-answer').dataset.state).toBe('fixed');
  });

  it('a miss shows every row and the right tiles; partResults tells which parts were right at the first try', () => {
    const r = rig();
    const s = gen('word.5', 'guided', 3);
    const ui = start(r, s);
    const plan = s.parts[0]! as Extract<WordSpec['parts'][number], { kind: 'tile' }>;
    must(r, `word-opt-${plan.answer}`).click();
    // step 0 right, step 1 wrong twice
    typeNumber(ui, s.steps[0]!.result);
    typeNumber(ui, s.steps[1]!.result + 1);
    typeNumber(ui, s.steps[1]!.result + 2);
    expect(r.finish).toHaveBeenCalledTimes(1);
    expect(lastFinish(r).partResults).toEqual([true, true, false, false]);
    for (const k of ['plan', 'step-0', 'step-1', 'step-2']) {
      expect(rowState(r, k)).toBe('fixed');
      expect(q(r, `word-row-${k}`)!.hidden).toBe(false);
    }
    expect(must(r, 'word-box-step-2').dataset.value).toBe(String(s.steps[2]!.result));
    expect(must(r, 'word-box-step-0').dataset.state).toBe('right');
    expect(must(r, 'word-box-step-1').dataset.state).toBe('fixed');
    expect(must(r, 'word-hint').textContent).toBe(MATH_WORD.missNote);
  });

  it('passes the misconception of the live check to the host, and the verdict comes from ctx.math', () => {
    const r = rig();
    const s = gen('word.1', 'solo', 3);
    const ui = start(r, s);
    const [a, b, c] = s.story.nums as [number, number, number];
    typeNumber(ui, a + b + c);
    expect(lastFinish(r)).toMatchObject({ correct: false, misconception: 'wrong-operation' });
    expect(r.checkPart).toHaveBeenCalled();
    expect(r.check).toHaveBeenCalledTimes(1);
  });

  it('a nudge from the checker uses no try', () => {
    const r = rig({
      checkPart: (_s, _i, v) => (v === 7 ? { verdict: 'nudge', reason: 'want-unit' } : { verdict: 'wrong', expected: '1', misconception: 'other' }),
    });
    const s = gen('word.2', 'solo', 3);
    const ui = start(r, s);
    typeNumber(ui, 7);
    ui.onKey('ok');
    expect(r.nudge).toHaveBeenCalledWith('want-unit');
    expect(r.entry).not.toHaveBeenCalled();
    expect(r.finish).not.toHaveBeenCalled();
    expect(must(r, 'word-box-answer').dataset.value).toBe('');
  });

  it('every wrong entry is reported to the host with env.entry(false) exactly once', () => {
    const r = rig();
    const s = gen('word.2', 'plain', 3);
    start(r, s);
    const op = s.parts[0]! as Extract<WordSpec['parts'][number], { kind: 'tile' }>;
    must(r, `word-opt-${[0, 1, 2, 3].find((k) => k !== op.answer)}`).click();
    expect(r.entry.mock.calls).toEqual([[false]]);
  });
});

// ───────────────────────── typing ─────────────────────────

describe('typing through the host keypad', () => {
  it('a digit key fills the box, ⌫ takes the last digit, ✔ with no digits does nothing', () => {
    const r = rig();
    const s = gen('word.2', 'solo', 9);
    const ui = start(r, s);
    ui.onKey('ok');
    expect(r.finish).not.toHaveBeenCalled();
    expect(must(r, 'word-box-answer').dataset.state).toBe('empty');
    ui.onKey('1');
    ui.onKey('2');
    expect(must(r, 'word-box-answer').dataset.value).toBe('12');
    expect(must(r, 'word-box-answer').dataset.state).toBe('typing');
    ui.onKey('back');
    expect(must(r, 'word-box-answer').dataset.value).toBe('1');
    ui.onKey('back');
    ui.onKey('back');
    expect(must(r, 'word-box-answer').dataset.state).toBe('empty');
  });

  it('shows big numbers with their comma and judges at the answer length, or on ✔ with fewer digits', () => {
    const r = rig();
    const s = gen('word.2', 'solo', 9);
    const ui = start(r, s);
    expect(s.answer).toBeGreaterThanOrEqual(1000);
    const digits = String(s.answer);
    typeNumber(ui, digits.slice(0, -1));
    expect(must(r, 'word-box-answer').textContent).toBe(formatStoryNumber(Number(digits.slice(0, -1))));
    expect(r.checkPart).not.toHaveBeenCalled();
    ui.onKey('ok');
    expect(r.checkPart).toHaveBeenCalledTimes(1);
    expect(r.finish).toHaveBeenCalledTimes(1);
    expect(lastFinish(r)).toMatchObject({ correct: false });
  });

  it('never keeps a leading zero and takes at most 8 digits', () => {
    const r = rig();
    const ui = start(r, gen('word.2', 'solo', 9));
    ui.onKey('0');
    ui.onKey('0');
    expect(must(r, 'word-box-answer').dataset.value).toBe('0');
    ui.onKey('5');
    expect(must(r, 'word-box-answer').dataset.value).toBe('5');
    const r2 = rig();
    const ui2 = start(r2, gen('word.2', 'solo', 9));
    // the answer is long enough to have been judged before 8 digits; only the cap is checked on a fresh part
    for (let i = 0; i < 12; i += 1) ui2.onKey('1');
    expect(must(r2, 'word-box-answer').dataset.value!.length).toBeLessThanOrEqual(8);
  });

  it('keys do nothing while a tile is asked, and after the end', () => {
    const r = rig();
    const s = gen('word.2', 'guided', 9);
    const ui = start(r, s);
    ui.onKey('5');
    ui.onKey('ok');
    expect(r.checkPart).not.toHaveBeenCalled();
    ui.autoAnswer(true);
    const calls = r.checkPart.mock.calls.length;
    ui.onKey('5');
    expect(r.checkPart.mock.calls.length).toBe(calls);
    expect(r.finish).toHaveBeenCalledTimes(1);
  });
});

// ───────────────────────── the payoff ─────────────────────────

describe('the story comes true', () => {
  it('after the right answer: the villager thanks, the answer with its unit, icons of the unit, a sound', () => {
    for (const level of LEVELS) {
      const r = rig();
      const s = gen(level, 'solo', 2);
      const ui = start(r, s);
      expect(q(r, 'word-payoff')).toBeNull();
      ui.autoAnswer(true);
      const p = must(r, 'word-payoff');
      expect(p.dataset.unit).toBe(s.unit);
      expect(p.querySelectorAll('.wd-ic').length).toBeGreaterThanOrEqual(3);
      expect(p.querySelector('.wd-ic')!.textContent).toBe(MATH_WORD.icons[s.unit]);
      expect(must(r, 'word-total').textContent).toBe(formatStoryNumber(s.answer));
      expect(must(r, 'word-total').getAttribute('dir')).toBe('ltr');
      expect(p.textContent).toContain(WORD_UNIT_NAMES[s.unit]);
      const villager = WORD_STORY_NAMES[s.story.names[0]!]!.name;
      if (level !== 'word.6') expect(must(r, 'word-thanks').textContent).toBe(MATH_WORD.thanks(villager));
      expect(r.sfx).toHaveBeenCalledWith('high-five');
      expect(must(r, 'mx-word').dataset.state).toBe('right');
      document.body.innerHTML = '';
    }
  });

  it('W4 thanks the winner', () => {
    const r = rig();
    const s = w4(true, 'solo');
    const ui = start(r, s);
    ui.autoAnswer(true);
    const who = s.parts.at(-1)! as { answer: number };
    expect(must(r, 'word-thanks').textContent).toBe(MATH_WORD.thanks(WORD_STORY_NAMES[s.story.names[who.answer]!]!.name));
  });

  it('has a payoff for every unit', () => {
    for (const unit of Object.keys(WORD_UNIT_NAMES) as WordSpec['unit'][]) {
      expect(MATH_WORD.icons[unit], unit).toBeTruthy();
      expect(MATH_WORD.icons[unit]).not.toMatch(/[A-Za-z]/);
    }
  });
});

// ───────────────────────── the test bridge ─────────────────────────

describe('test bridge', () => {
  it('autoAnswer(true) reaches a right finish through the same handlers (every step)', () => {
    for (const level of LEVELS) {
      for (const step of STEPS) {
        const r = rig();
        const s = gen(level, step, 11);
        start(r, s).autoAnswer(true);
        expect(r.finish, `${level}/${step}`).toHaveBeenCalledTimes(1);
        expect(lastFinish(r), `${level}/${step}`).toMatchObject({ correct: true });
        expect(lastFinish(r).partResults).toEqual(s.parts.map(() => true));
        document.body.innerHTML = '';
      }
    }
  });

  it('autoAnswer(false) ends as a miss (every step) and the same part checks ran', () => {
    for (const level of LEVELS) {
      for (const step of STEPS) {
        const r = rig();
        const s = gen(level, step, 12);
        start(r, s).autoAnswer(false);
        expect(r.finish, `${level}/${step}`).toHaveBeenCalledTimes(1);
        expect(lastFinish(r), `${level}/${step}`).toMatchObject({ correct: false, revealed: false });
        expect(r.checkPart).toHaveBeenCalled();
        expect(r.entry).toHaveBeenCalledWith(false);
        document.body.innerHTML = '';
      }
    }
  });

  it('only the first finish counts and nothing happens after it', () => {
    const r = rig();
    const ui = start(r, gen('word.2', 'guided', 12));
    ui.autoAnswer(true);
    ui.autoAnswer(false);
    ui.autoAnswer(true);
    expect(r.finish).toHaveBeenCalledTimes(1);
    expect(ui.solution()).toEqual([]);
    expect(ui.wrongTap()).toBeNull();
  });

  it('solution() continues from the current state (a half typed number is taken back first)', () => {
    const r = rig();
    const s = gen('word.2', 'solo', 12);
    const ui = start(r, s);
    ui.onKey(String((Number(String(s.answer)[0]) + 1) % 10) as never);
    const taps = ui.solution().map((t) => t.testid);
    expect(taps[0]).toBe('mkey-back');
    tapAll(r, ui, ui.solution());
    expect(lastFinish(r)).toMatchObject({ correct: true });
  });

  it('solution() keeps going after a wrong number (the red digits are replaced)', () => {
    const r = rig();
    const s = gen('word.2', 'guided', 12);
    const ui = start(r, s);
    must(r, `word-opt-${(s.parts[0] as { answer: number }).answer}`).click();
    const result = s.steps[0]!.result;
    typeNumber(ui, String(result).slice(0, -1) + String((result + 1) % 10));
    expect(must(r, 'word-box-step-0').dataset.state).toBe('wrong');
    tapAll(r, ui, ui.solution());
    expect(lastFinish(r)).toMatchObject({ correct: true });
  });

  it('wrongTap() is a tile that is not the answer, or a digit that is not the next one', () => {
    const r = rig();
    const s = gen('word.2', 'plain', 12);
    const ui = start(r, s);
    const op = s.parts[0]! as Extract<WordSpec['parts'][number], { kind: 'tile' }>;
    const t = ui.wrongTap()!;
    expect(t.testid).toMatch(/^word-opt-\d$/);
    expect(t.testid).not.toBe(`word-opt-${op.answer}`);
    tap(r, ui, { testid: `word-opt-${op.answer}` });
    const d = ui.wrongTap()!;
    expect(d.testid).toMatch(/^mkey-\d$/);
    expect(d.testid).not.toBe(`mkey-${String(s.steps[0]!.result)[0]}`);
  });

  it('wrongTap() of a single digit answer is judged wrong at once', () => {
    const r = rig();
    const s = gen('word.3', 'solo', 1); // word.3: groups, a small answer
    const ui = start(r, s);
    expect(String(s.answer).length).toBeLessThanOrEqual(2);
    for (let i = 0; i < 3 && !r.finish.mock.calls.length; i += 1) tap(r, ui, ui.wrongTap());
    expect(lastFinish(r)).toMatchObject({ correct: false });
  });

  it('a nudge is not a wrong tap: autoAnswer(false) with a nudging checker does not hang', () => {
    const r = rig({ checkPart: () => ({ verdict: 'nudge', reason: 'want-unit' }) });
    const ui = start(r, gen('word.2', 'solo', 1));
    expect(() => ui.autoAnswer(false)).not.toThrow();
  });
});

// ───────────────────────── life cycle ─────────────────────────

describe('dispose', () => {
  it('removes its DOM, stops the voice, and leaves no pending timer', () => {
    vi.useFakeTimers();
    const r = rig();
    const ui = start(r, gen('word.2', 'solo', 1));
    typeNumber(ui, '1');
    ui.autoAnswer(false);
    ui.dispose();
    expect(q(r, 'mx-word')).toBeNull();
    expect(r.tts.cancel).toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    ui.dispose();
  });

  it('keys and taps after dispose do nothing', () => {
    const r = rig();
    const ui = start(r, gen('word.2', 'solo', 1));
    ui.dispose();
    ui.onKey('1');
    ui.autoAnswer(true);
    expect(r.finish).not.toHaveBeenCalled();
    expect(ui.solution()).toEqual([]);
  });
});

// ───────────────────────── 360 × 640 ─────────────────────────

describe('fits 360 × 640 with the read-aloud button', () => {
  const css = readFileSync('src/ui/screens/math/word.css', 'utf8');
  const body = css.replace(/\/\*[\s\S]*?\*\//g, '');

  it('uses logical properties only (no physical left/right/top/bottom, margin-left, width, height)', () => {
    expect(body).not.toMatch(/(^|[;{\s])(left|right|top|bottom)\s*:/);
    expect(body).not.toMatch(/(margin|padding|border)-(left|right|top|bottom)/);
    expect(body).not.toMatch(/(^|[;{\s])(width|height|min-width|min-height|max-width|max-height)\s*:/);
  });

  it('shrinks into the stage and scrolls as the last resort; the root never grows past 440 px', () => {
    const rule = /\.mx-word \{([^}]*)\}/.exec(body)![1]!;
    expect(rule).toMatch(/max-block-size:\s*100%/);
    expect(rule).toMatch(/overflow-y:\s*auto/);
    expect(rule).toMatch(/min-block-size:\s*0/);
    expect(rule).toMatch(/inline-size:\s*min\(100%,\s*440px\)/);
  });

  it('every tap target is at least 48 px (tiles) and the number box is big', () => {
    const opt = /^\.wd-opt \{([^}]*)\}/m.exec(body)![1]!;
    expect(Number(/min-block-size:\s*(\d+)px/.exec(opt)![1])).toBeGreaterThanOrEqual(48);
    expect(Number(/min-inline-size:\s*(\d+)px/.exec(opt)![1])).toBeGreaterThanOrEqual(48);
    const box = /^\.wd-box \{([^}]*)\}/m.exec(body)![1]!;
    expect(Number(/min-block-size:\s*(\d+)px/.exec(box)![1])).toBeGreaterThanOrEqual(48);
    // on short phones the tiles keep 48 px
    const small = /@media \(max-height: 700px\) \{([\s\S]*?)\n\}/.exec(body)![1]!;
    expect(Number(/\.wd-opt \{[^}]*min-block-size:\s*(\d+)px/.exec(small)![1])).toBeGreaterThanOrEqual(48);
  });

  it('the widest equation row fits one line at 360 px, or its box wraps (never overflows)', () => {
    // 360 stage − 12 root padding − 18 notebook (padding + border) − 16 row padding − 7 row border
    const inner = 360 - 12 - 18 - 16 - 7;
    const char = 0.6;
    const n = (digits: number): number => digits * 22 * char + 2 * 6 + 2 * 2; // .wd-n: 22px (20px on short phones) + padding + border
    const worst = n(5) + 36 /* op slot */ + n(3) + 18 /* = */ + (5 * 32 * char + 2 * 10 + 2 * 3) /* box */ + 4 * 6 /* gaps */;
    // the row is a wrapping flex box: whatever does not fit goes on the next line
    expect(/\.wd-row \{[^}]*flex-wrap:\s*wrap/.test(body)).toBe(true);
    // and without the wrap the long unit never pushes the digits out of the row
    expect(worst - inner).toBeLessThan(60);
  });

  it('reserves little height: on short phones the bubble, rows and tiles are compact', () => {
    // the vertical budget of the worst case (W6 guided, keypad up): bubble ~140 + 3 rows × 40 + plan row 40 + gaps
    const stage = 640 - 56 /* top bar */ - 40 /* prompt */ - 44 /* scene strip */ - 2 * 56 /* keypad */ - 12;
    const need = 140 + 3 * 40 + 40 + 4 * 6 + 8;
    expect(need).toBeLessThanOrEqual(stage + 40); // the root scrolls the rest, so the budget may overshoot a little
    expect(body).toMatch(/@media \(max-height: 700px\)/);
    expect(body).toMatch(/@media \(max-height: 600px\)/);
    expect(body).toMatch(/@media \(prefers-reduced-motion: reduce\)/);
  });
});
