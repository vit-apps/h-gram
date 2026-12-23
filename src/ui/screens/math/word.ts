/**
 * כפר הסיפורים: the word math game (`word` specs, word.1-6; phase 2, plan 2026-12-23 §B and §A.3).
 *
 * A villager tells a story in a speech bubble; every number in the story is a stone number block. A 🔊 button
 * reads the story aloud (ctx.tts; every press calls env.replayed). Below the bubble the child works in the villager's
 * notebook, one part at a time, in the order of spec.parts:
 *   guided  'plan' (pick the exercise from 3 tiles), then each step's result: `a op b = [ ]`; W4 + 'who'
 *   plain   per step 'op-i' (tap the operation tile) and then 'step-i'; W4 + 'who'
 *   solo    'answer' (W3: 'answer-a', 'answer'; W4: 'total-0', 'total-1', 'who')
 * The notebook shows a row for every part reached so far; later rows wait hidden. When every part is right the
 * story comes true (the payoff: little icons of the unit pop up and the villager says thanks).
 *
 * Testids (the stage is dir="ltr"; digits go through the host's keypad, never a focusable input):
 *   mx-word             the root (div). data-template, data-step, data-part = key of the part to answer now (''
 *                       when finished), data-state = playing | right | miss, data-slips
 *   word-bubble         the speech bubble (div). word-story: the story paragraph (the numbers are word-num-<k>, in
 *                       the order of the text, bold blocks); word-ask: the question(s), one word-ask-<k> each
 *                       (data-active on the question being answered now; W3 has two)
 *   word-hear           the 🔊 button (only when ctx.tts is available); data-speaking, data-heard
 *   word-row-<key>      the notebook row of a part: 'plan', 'who', 'step-<i>' (guided/plain: the whole step
 *                       `a op b = box`, with the op tile's slot inside), or 'total-<i>' / 'answer' / 'answer-a'.
 *                       data-state = future (hidden) | active | done | fixed (shown after a miss)
 *   word-op-<i>         the operation slot inside row step-<i> (guided: the sign; plain: '?' until chosen)
 *   word-slot-<key>     the chosen tile in the row of 'plan' and 'who' ('?' until chosen)
 *   word-box-<key>      the number box of a number part (div). data-state = empty | typing | right | wrong | fixed,
 *                       data-value = the digits typed (or the right ones once done)
 *   word-pick           the tile area of the active tile part (div, hidden while a number is asked);
 *                       data-kind = plan | op | who
 *   word-opt-<k>        tile k of the active tile part (buttons). A wrong tile is disabled and marked.
 *   word-hint           the kind line after a slip (div, role=status)
 *   word-payoff         the story coming true (div, after the right answer); word-thanks, word-total
 *
 * Rules: the verdict of every part comes from ctx.math.checkPart, the whole problem from ctx.math.check (this file
 * reads spec.parts only to draw the truth after a miss and to drive the test bridge). A nudge uses no try.
 * Decision (miss policy): guided and plain allow ONE slip (a wrong tile or number; the host counts it through
 * env.entry(false)); the second slip is a miss. Solo is one try: the first wrong part is a miss. The 'who' tile is
 * always one try (two tiles: a retry would be a coin flip). A miss shows the whole solution in the notebook and the
 * misconception goes to env.finish (the host shows its one-line help).
 * A number part is judged when as many digits as the answer has were typed (or on ✔ with any digits).
 */
import type { MathAnswer, MathPart, MathStep, Misconception, PartValue, WordSpec } from '../../../core/types';
import { MATH_WORD as T } from '../../../i18n/math/word';
import { WORD_STORY_NAMES, WORD_UNIT_NAMES, formatStoryNumber, renderStory } from '../../../i18n/math/word-stories';
import { burstFrom, PARTICLE_PALETTES } from '../../components/feedback';
import { h } from '../../dom';
import { keypadTestid } from './game-api';
import type { KeypadKey, MathGameFactory, MathGameMeta, MathGameUi, MathTap } from './game-api';
import './word.css';

/** Host texts (prompt, the right answer after a miss, scene strip). */
export const wordMeta: MathGameMeta<'word'> = {
  prompt: (spec: WordSpec) => wordPrompt(spec.step as MathStep),
  expected: (spec: WordSpec) => spec.steps.map((s) => `${s.a} ${sign(s.op)} ${s.b} = ${s.result}`).join(', '),
  scene: 'village',
  // the story coming true is the celebration (the host skips its generic praise word)
  ownCelebration: () => true,
};

/** The instruction line by step. */
export function wordPrompt(step: MathStep): string {
  return step === 'plain' ? T.promptPlain : step === 'solo' ? T.promptSolo : T.promptGuided;
}

/** The slip line for a misconception (any other tag reads "other"). */
function slipLine(m: Misconception | undefined): string {
  return T.slip[m && m in T.slip ? (m as keyof typeof T.slip) : 'other'];
}

type Op = WordSpec['steps'][number]['op'];
const sign = (op: Op | string): string => (op === '-' ? '−' : op);

/** Slips (wrong tiles or numbers) the child may make before the exercise is a miss. */
const MAX_SLIPS: Readonly<Record<string, number>> = { guided: 1, plain: 1, solo: 0 };
/** A number box takes this many digits at most. */
const MAX_DIGITS = 8;
/** The pop of a finished row. */
const POP_MS = 420;
/** How many icons the payoff throws. */
const PAYOFF_ICONS = 7;

/** Skin and hair colours of the villagers, by name index (decorative). */
const SKIN = ['#f1c9a0', '#e0ac7c', '#c68642', '#8d5a33', '#f6d5b8', '#a9744b'];
const HAIR = ['#3b2414', '#1c1410', '#7a4a21', '#c9892d', '#2a1a10', '#5a3a1e'];

/** The number blocks of a text: every run of digits and commas becomes a stone block (dir="ltr"). */
function withNumberBlocks(text: string, firstIndex: number): { nodes: (string | HTMLElement)[]; count: number } {
  const nodes: (string | HTMLElement)[] = [];
  let at = 0;
  let k = firstIndex;
  for (const m of text.matchAll(/\d[\d,]*\d|\d/g)) {
    if (m.index > at) nodes.push(text.slice(at, m.index));
    nodes.push(h('b', { class: 'wd-num', dir: 'ltr', testid: `word-num-${k}` }, m[0]));
    k += 1;
    at = m.index + m[0].length;
  }
  if (at < text.length) nodes.push(text.slice(at));
  return { nodes, count: k - firstIndex };
}

/** Digits of ≥ 4 digits get their comma (a tile's text comes from the generator as plain digits). */
const withCommas = (s: string): string => s.replace(/\d{4,}/g, (m) => formatStoryNumber(Number(m)));

/** Which question of the story a part answers (W3 has two: א and ב). */
function askIndexOf(key: string, asks: number): number {
  if (asks < 2) return 0;
  if (key === 'answer') return 1;
  const m = /-(\d+)$/.exec(key);
  return m ? Math.min(asks - 1, Number(m[1])) : 0;
}

export const createWordGame: MathGameFactory<'word'> = (env, spec: WordSpec): MathGameUi => {
  const { ctx } = env;
  const parts: readonly MathPart[] = spec.parts;
  const names = spec.story.names;
  const nameOf = (i: number): string => WORD_STORY_NAMES[names[i] ?? -1]?.name ?? '';
  const story = renderStory(spec.story);
  const maxSlips = MAX_SLIPS[spec.step] ?? 1;

  // ── state ──
  let idx = 0;
  let buffer = '';
  /** The typed digits were judged wrong and stay on show until the next key. */
  let stale = false;
  let slips = 0;
  let done = false;
  let disposed = false;
  let lastMis: Misconception | undefined;
  let keypadOn: boolean | null = null;
  const values: PartValue[] = parts.map(() => null);
  const first: boolean[] = parts.map(() => false);
  const tried: boolean[] = parts.map(() => false);
  const wrongOpts = new Set<number>();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const later = (fn: () => void, ms: number): void => {
    const id = setTimeout(() => { timers.delete(id); if (!disposed) fn(); }, ms);
    timers.add(id);
  };

  // ── the speech bubble ──
  let nextNum = 0;
  const storyNodes = withNumberBlocks(story.story, nextNum);
  nextNum += storyNodes.count;
  const storyEl = h('p', { class: 'wd-story', testid: 'word-story' }, ...storyNodes.nodes);
  const askEls = story.ask.map((q, k) => {
    const blocks = withNumberBlocks(q, nextNum);
    nextNum += blocks.count;
    return h('p', { class: 'wd-q', testid: `word-ask-${k}`, 'data-active': k === 0 ? 'true' : 'false' }, ...blocks.nodes);
  });
  const askEl = h('div', { class: 'wd-ask', testid: 'word-ask' }, ...askEls);
  const bubble = h('div', { class: 'wd-bubble', dir: 'rtl', testid: 'word-bubble', role: 'group', 'aria-label': T.bubbleAria },
    storyEl, askEl);

  const face = h('div', {
    class: 'wd-face', 'aria-hidden': 'true',
    style: { '--skin': SKIN[(names[0] ?? 0) % SKIN.length]!, '--hair': HAIR[(names[0] ?? 0) % HAIR.length]! },
  }, h('i', { class: 'wd-eye' }), h('i', { class: 'wd-eye' }), h('i', { class: 'wd-mouth' }));

  let heard = false;
  const canSpeak = ((): boolean => { try { return ctx.tts.available(); } catch { return false; } })();
  const hearLabel = h('span', { class: 'wd-hear-label' }, T.hear);
  const hearBtn = h('button', {
    type: 'button', class: 'wd-hear', tabindex: '-1', testid: 'word-hear',
    'aria-label': T.hearAria, 'data-heard': '0', 'data-speaking': 'false',
    onclick: () => void hear(),
  }, h('span', { class: 'wd-hear-ico', 'aria-hidden': 'true' }, '🔊'), hearLabel);
  hearBtn.hidden = !canSpeak;

  const who = h('div', { class: 'wd-who' }, face, hearBtn);
  const top = h('div', { class: 'wd-top', dir: 'rtl' }, who, bubble);

  // ── the notebook ──
  interface Row {
    key: string;
    el: HTMLElement;
    /** Indices of the parts the row holds. */
    at: number[];
  }
  const rows: Row[] = [];
  const rowOfPart = new Map<number, Row>();
  const boxes = new Map<number, HTMLElement>();
  const slots = new Map<number, HTMLElement>();
  const keyIdx = new Map<string, number>();
  parts.forEach((p, i) => keyIdx.set(p.key, i));

  const unitText = (p: MathPart): string => {
    const u = p.kind === 'number' ? p.unit : undefined;
    return u && 'word' in u ? WORD_UNIT_NAMES[u.word] : '';
  };

  const makeBox = (i: number): HTMLElement => {
    const p = parts[i]!;
    const el = h('div', {
      class: 'wd-box', dir: 'ltr', role: 'img', testid: `word-box-${p.key}`,
      'data-state': 'empty', 'data-value': '', 'aria-label': T.boxAria,
      style: { '--len': formatStoryNumber(p.kind === 'number' ? p.answer : 0).length },
    }, h('span', { class: 'wd-digits' }), h('i', { class: 'wd-caret', 'aria-hidden': 'true' }));
    boxes.set(i, el);
    return el;
  };
  const makeSlot = (i: number): HTMLElement => {
    const p = parts[i]!;
    const el = h('div', { class: 'wd-slot', dir: 'ltr', testid: `word-slot-${p.key}`, 'data-state': 'empty' }, '?');
    slots.set(i, el);
    return el;
  };
  const unitEl = (i: number): HTMLElement | null => {
    const t = unitText(parts[i]!);
    return t ? h('span', { class: 'wd-unit', dir: 'rtl' }, t) : null;
  };
  const addRow = (key: string, at: number[], cls: string, ...kids: (HTMLElement | null)[]): Row => {
    const el = h('div', { class: ['wd-row', cls], dir: 'ltr', testid: `word-row-${key}`, 'data-state': 'future', hidden: true },
      ...kids.filter((k): k is HTMLElement => k !== null));
    const row: Row = { key, el, at };
    rows.push(row);
    at.forEach((i) => rowOfPart.set(i, row));
    return row;
  };
  const stepRows = new Map<number, Row>();
  const stepIndexOf = (key: string): number | null => {
    const m = /^(?:step|op)-(\d+)$/.exec(key);
    return m ? Number(m[1]) : null;
  };

  parts.forEach((p, i) => {
    const si = stepIndexOf(p.key);
    if (si !== null) {
      if (stepRows.has(si)) return;
      const st = spec.steps[si];
      const opIdx = keyIdx.get(`op-${si}`);
      const boxIdx = keyIdx.get(`step-${si}`);
      const at = [opIdx, boxIdx].filter((v): v is number => v !== undefined);
      const opSlot = h('span', { class: 'wd-op', dir: 'ltr', testid: `word-op-${si}`, 'data-state': opIdx === undefined ? 'given' : 'empty',
        'aria-label': T.opSlotAria }, opIdx === undefined ? sign(st?.op ?? '') : '?');
      if (opIdx !== undefined) slots.set(opIdx, opSlot);
      const tag = spec.story.template === 'W4' ? h('span', { class: 'wd-tag', dir: 'rtl' }, nameOf(si)) : null;
      const row = addRow(`step-${si}`, at, 'is-step',
        tag,
        h('b', { class: 'wd-n', dir: 'ltr' }, formatStoryNumber(st?.a ?? 0)),
        opSlot,
        h('b', { class: 'wd-n', dir: 'ltr' }, formatStoryNumber(st?.b ?? 0)),
        h('span', { class: 'wd-eq', 'aria-hidden': 'true' }, '='),
        boxIdx === undefined ? null : makeBox(boxIdx),
        boxIdx === undefined ? null : unitEl(boxIdx));
      stepRows.set(si, row);
      return;
    }
    if (p.key === 'plan') {
      addRow('plan', [i], 'is-plan', h('span', { class: 'wd-lab', dir: 'rtl' }, T.rowPlan), makeSlot(i));
    } else if (p.key === 'who') {
      addRow('who', [i], 'is-who', h('span', { class: 'wd-lab', dir: 'rtl' }, T.rowWho), makeSlot(i));
    } else if (p.kind === 'number') {
      // solo rows: W3 marks its two questions (א, ב), W4 names the villager of each total
      let lab: HTMLElement | null = null;
      if (spec.story.template === 'W3') lab = h('span', { class: 'wd-lab wd-mark', dir: 'rtl' }, T.questionMark[askIndexOf(p.key, 2)] ?? '');
      else if (spec.story.template === 'W4') lab = h('span', { class: 'wd-tag', dir: 'rtl' }, nameOf(/(\d+)$/.test(p.key) ? Number(/(\d+)$/.exec(p.key)![1]) : 0));
      addRow(p.key, [i], 'is-solo', lab, makeBox(i), unitEl(i));
    }
  });

  const pickEl = h('div', { class: 'wd-pick', dir: 'ltr', testid: 'word-pick', role: 'group', 'aria-label': T.pickAria, hidden: true });
  const hintEl = h('div', { class: 'wd-hint', dir: 'rtl', testid: 'word-hint', role: 'status', 'aria-live': 'polite' });
  const payoffHost = h('div', { class: 'wd-payoff-host' });
  const work = h('div', { class: 'wd-work', testid: 'word-work', role: 'group', 'aria-label': T.workAria },
    ...rows.map((r) => r.el), pickEl, hintEl, payoffHost);

  const root = h('div', {
    class: 'mx-word', testid: 'mx-word', dir: 'ltr', 'data-item': spec.itemId,
    'data-template': spec.story.template, 'data-step': spec.step, 'data-part': parts[0]?.key ?? '',
    'data-state': 'playing', 'data-slips': '0',
  }, top, work);
  env.stage.appendChild(root);

  // ── what a tile or a number shows ──
  function tileText(part: Extract<MathPart, { kind: 'tile' }>, k: number): string {
    const o = part.options[k];
    if (!o) return '';
    if ('math' in o) return withCommas(o.math);
    const m = /^name(\d+)$/.exec(o.term);
    return m ? nameOf(Number(m[1])) : '';
  }
  const answerOf = (i: number): number => {
    const p = parts[i]!;
    return p.kind === 'number' || p.kind === 'tile' || p.kind === 'shape' ? p.answer : 0;
  };

  // ── drawing (synchronous: a tap reacts within the same frame) ──
  function setBox(i: number, state: 'empty' | 'typing' | 'right' | 'wrong' | 'fixed', digits: string): void {
    const el = boxes.get(i);
    if (!el) return;
    el.dataset.state = state;
    el.dataset.value = digits;
    const shown = digits === '' ? '' : formatStoryNumber(Number(digits));
    el.querySelector('.wd-digits')!.textContent = shown;
    el.setAttribute('aria-label', digits === '' ? T.boxAria : T.boxFilledAria(shown));
  }

  function setSlot(i: number, state: 'empty' | 'right' | 'fixed', text: string): void {
    const el = slots.get(i);
    if (!el) return;
    el.dataset.state = state;
    el.textContent = text === '' ? '?' : text;
    const p = parts[i]!;
    if (p.kind === 'tile' && p.key.startsWith('op-') && text !== '') {
      const op = text === '−' ? '-' : text;
      el.setAttribute('aria-label', T.opAria[op as keyof typeof T.opAria] ?? T.opSlotAria);
    }
  }

  function renderOptions(): void {
    const p = parts[idx];
    if (done || !p || p.kind !== 'tile') {
      pickEl.hidden = true;
      pickEl.replaceChildren();
      return;
    }
    pickEl.hidden = false;
    pickEl.dataset.kind = p.key === 'plan' ? 'plan' : p.key === 'who' ? 'who' : 'op';
    pickEl.dataset.part = p.key;
    pickEl.replaceChildren(...p.options.map((o, k) => {
      const isOp = p.key.startsWith('op-');
      const text = tileText(p, k);
      const btn = h('button', {
        type: 'button', class: ['wd-opt', wrongOpts.has(k) && 'is-wrong'], tabindex: '-1', testid: `word-opt-${k}`,
        'data-part': p.key, 'data-k': String(k), 'data-state': wrongOpts.has(k) ? 'wrong' : 'free',
        'aria-label': isOp && 'math' in o ? (T.opAria[(o.math === '−' ? '-' : o.math) as keyof typeof T.opAria] ?? undefined) : undefined,
        disabled: wrongOpts.has(k),
        onclick: () => pick(k),
      }, h('span', { class: 'wd-opt-text', dir: 'ltr' }, text));
      return btn;
    }));
  }

  function render(): void {
    const activeKey = done ? '' : parts[idx]?.key ?? '';
    root.dataset.part = activeKey;
    root.dataset.slips = String(slips);
    const miss = root.dataset.state === 'miss';
    const right = root.dataset.state === 'right';
    for (const row of rows) {
      const from = Math.min(...row.at);
      const to = Math.max(...row.at);
      const state = miss ? 'fixed' : right || to < idx ? 'done' : from <= idx ? 'active' : 'future';
      row.el.dataset.state = state;
      row.el.hidden = state === 'future';
    }
    const activeAsk = askIndexOf(activeKey || parts[parts.length - 1]?.key || '', askEls.length);
    askEls.forEach((el, k) => { el.dataset.active = k === activeAsk ? 'true' : 'false'; });
    // the active number box shows what is typed
    const live = !done && parts[idx]?.kind === 'number' ? idx : -1;
    if (live >= 0) setBox(live, stale ? 'wrong' : buffer === '' ? 'empty' : 'typing', buffer);
    renderOptions();
    if (!done) {
      // the digits keypad only while a number is asked (the finished board keeps the layout still)
      const wantKeypad = parts[idx]?.kind === 'number';
      if (keypadOn !== wantKeypad) { keypadOn = wantKeypad; env.keypad(wantKeypad); }
    }
    const rowEl = (rowOfPart.get(idx) ?? rows[rows.length - 1])?.el;
    if (!done && rowEl && typeof rowEl.scrollIntoView === 'function') rowEl.scrollIntoView({ block: 'nearest' });
  }

  function popRow(i: number): void {
    const el = rowOfPart.get(i)?.el;
    if (!el) return;
    el.classList.remove('is-pop');
    void el.offsetWidth; // restart the animation when a row pops twice
    el.classList.add('is-pop');
    later(() => el.classList.remove('is-pop'), POP_MS);
  }

  function shake(el: HTMLElement | undefined | null): void {
    if (!el) return;
    el.classList.remove('is-shake');
    void el.offsetWidth;
    el.classList.add('is-shake');
    later(() => el.classList.remove('is-shake'), 520);
  }

  // ── judging ──
  function accept(value: number): void {
    const p = parts[idx]!;
    values[idx] = value;
    if (!tried[idx]) first[idx] = true;
    tried[idx] = true;
    if (p.kind === 'number') setBox(idx, 'right', String(value));
    else if (p.kind === 'tile') setSlot(idx, 'right', tileText(p, value));
    ctx.audio.sfx('crack-step'); // one semitone up for each part within a few seconds: the notebook climbs
    popRow(idx);
    hintEl.textContent = '';
    idx += 1;
    buffer = '';
    stale = false;
    wrongOpts.clear();
    if (idx >= parts.length) {
      judgeWhole();
      return;
    }
    render();
  }

  /** A wrong part. `strict`: the exercise ends now (solo, and the two-tile 'who'). */
  function slip(res: { misconception?: Misconception }, strict: boolean): void {
    const p = parts[idx]!;
    tried[idx] = true;
    first[idx] = false;
    slips += 1;
    lastMis = res.misconception ?? lastMis;
    env.entry(false);
    if (p.kind === 'number') {
      stale = true;
      setBox(idx, 'wrong', buffer);
      shake(boxes.get(idx));
    }
    if (strict || slips > maxSlips) {
      finishMiss();
      return;
    }
    hintEl.textContent = slipLine(res.misconception);
    render();
  }

  function pick(k: number): void {
    if (done || disposed) return;
    const p = parts[idx];
    if (!p || p.kind !== 'tile' || wrongOpts.has(k) || k < 0 || k >= p.options.length) return;
    ctx.audio.sfx('tap');
    const res = ctx.math.checkPart(spec, idx, k);
    if (res.verdict === 'correct') { accept(k); return; }
    if (res.verdict === 'nudge') { env.nudge(res.reason); return; }
    wrongOpts.add(k);
    slip(res, p.key === 'who');
    if (!done) shake(pickEl.querySelector<HTMLElement>(`[data-testid="word-opt-${k}"]`));
  }

  function judgeNumber(): void {
    const p = parts[idx];
    if (done || disposed || !p || p.kind !== 'number' || buffer === '' || stale) return;
    const value = Number(buffer);
    const res = ctx.math.checkPart(spec, idx, value);
    if (res.verdict === 'correct') { accept(value); return; }
    if (res.verdict === 'nudge') {
      env.nudge(res.reason);
      buffer = '';
      render();
      return;
    }
    slip(res, spec.step === 'solo');
  }

  function judgeWhole(): void {
    const verdict = ctx.math.check(spec, { game: 'word', parts: [...values] } as MathAnswer);
    if (verdict.verdict !== 'correct') { finishMiss(); return; }
    done = true;
    root.dataset.state = 'right';
    render();
    showPayoff();
    ctx.audio.sfx('high-five');
    env.finish({ correct: true, revealed: false, partResults: [...first] });
  }

  function finishMiss(): void {
    if (done) return;
    done = true;
    root.dataset.state = 'miss';
    const verdict = ctx.math.check(spec, { game: 'word', parts: [...values] } as MathAnswer);
    // the truth lands in the notebook; the parts the child had wrong are marked
    parts.forEach((p, i) => {
      const right = first[i] === true && values[i] !== null;
      if (p.kind === 'number') {
        setBox(i, right ? 'right' : 'fixed', String(p.answer));
        if (!right) boxes.get(i)?.classList.add('is-fixed');
      } else if (p.kind === 'tile') {
        setSlot(i, right ? 'right' : 'fixed', tileText(p, p.answer));
      }
    });
    hintEl.textContent = T.missNote;
    render();
    const misconception = lastMis ?? (verdict.verdict === 'wrong' ? verdict.misconception : undefined);
    env.finish({
      correct: false,
      revealed: false,
      expected: verdict.verdict === 'wrong' ? verdict.expected : '',
      partResults: [...first],
      ...(misconception ? { misconception } : {}),
    });
  }

  /** The story comes true: the unit's icons pop up and the villager says thanks. */
  function showPayoff(): void {
    const whoPart = parts.findIndex((p) => p.key === 'who');
    const villager = whoPart >= 0 ? nameOf(answerOf(whoPart)) : nameOf(0);
    const icon = T.icons[spec.unit] ?? '';
    const icons = Array.from({ length: PAYOFF_ICONS }, (_, k) =>
      h('i', { class: 'wd-ic', 'aria-hidden': 'true', style: { '--i': k } }, icon));
    const payoff = h('div', { class: 'wd-payoff', testid: 'word-payoff', role: 'status', 'data-unit': spec.unit, 'aria-label': T.payoffAria },
      h('div', { class: 'wd-icons', 'aria-hidden': 'true' }, ...icons),
      h('div', { class: 'wd-thanks-row' },
        h('span', { class: 'wd-thanks', testid: 'word-thanks', dir: 'rtl' }, T.thanks(villager)),
        h('b', { class: 'wd-total', testid: 'word-total', dir: 'ltr' }, formatStoryNumber(spec.answer)),
        h('span', { class: 'wd-unit', dir: 'rtl' }, WORD_UNIT_NAMES[spec.unit] ?? '')));
    hintEl.textContent = '';
    payoffHost.replaceChildren(payoff);
    face.classList.add('is-happy');
    void burstFrom(root, payoff, { count: 24, palette: PARTICLE_PALETTES.gold, spread: 140 });
  }

  // ── read aloud ──
  async function hear(): Promise<void> {
    if (disposed) return;
    env.replayed?.(); // every use of the button counts (MathOutcome.replayed)
    ctx.audio.sfx('tap');
    const text = [story.story, ...story.ask].join(' ');
    hearBtn.dataset.speaking = 'true';
    face.classList.add('is-talking');
    try {
      ctx.tts.cancel();
      await ctx.tts.say(text);
      heard = true;
    } catch {
      /* a failing voice never blocks the exercise */
    }
    if (disposed) return;
    hearBtn.dataset.speaking = 'false';
    face.classList.remove('is-talking');
    if (heard) {
      hearBtn.dataset.heard = '1';
      hearLabel.textContent = T.hearAgain;
      hearBtn.setAttribute('aria-label', T.hearAgainAria);
    }
  }

  // ── keys from the host's keypad ──
  function onKey(k: KeypadKey): void {
    if (done || disposed) return;
    const p = parts[idx];
    if (!p || p.kind !== 'number') return;
    if (k === 'ok') { judgeNumber(); return; }
    if (stale) { buffer = ''; stale = false; }
    if (k === 'back') {
      buffer = buffer.slice(0, -1);
      render();
      return;
    }
    if (buffer.length >= MAX_DIGITS) return;
    buffer = buffer === '0' ? k : buffer + k;
    render();
    if (buffer.length === String(p.answer).length) judgeNumber();
  }

  // ── test bridge ──
  const optTap = (k: number): MathTap => ({ testid: `word-opt-${k}` });
  const keyTap = (k: KeypadKey): MathTap => ({ testid: keypadTestid(k) });

  /** The taps that solve the exercise from the current state. */
  function solution(): MathTap[] {
    if (done || disposed) return [];
    const taps: MathTap[] = [];
    for (let i = idx; i < parts.length; i += 1) {
      const p = parts[i]!;
      if (p.kind === 'tile') {
        taps.push(optTap(p.answer));
      } else if (p.kind === 'number') {
        const want = String(p.answer);
        let have = i === idx && !stale ? buffer : '';
        if (!want.startsWith(have)) {
          for (let b = 0; b < have.length; b += 1) taps.push(keyTap('back'));
          have = '';
        } else if (i === idx && stale) {
          have = '';
        }
        for (const d of want.slice(have.length)) taps.push(keyTap(d as KeypadKey));
      }
    }
    return taps;
  }

  /** One tap that is wrong for the next expected entry (null when none applies). */
  function wrongTap(): MathTap | null {
    if (done || disposed) return null;
    const p = parts[idx];
    if (!p) return null;
    if (p.kind === 'tile') {
      for (let k = 0; k < p.options.length; k += 1) {
        if (k !== p.answer && !wrongOpts.has(k)) return optTap(k);
      }
      return null;
    }
    if (p.kind !== 'number') return null;
    const want = String(p.answer);
    const have = stale ? '' : buffer;
    const next = want.startsWith(have) ? want[have.length] : undefined;
    const wrong = next === undefined ? '1' : String((Number(next) + 1) % 10);
    return have.length >= MAX_DIGITS ? null : keyTap(wrong as KeypadKey);
  }

  function apply(t: MathTap): void {
    const opt = /^word-opt-(\d+)$/.exec(t.testid);
    if (opt) { pick(Number(opt[1])); return; }
    const key = /^mkey-(.+)$/.exec(t.testid);
    if (key) onKey(key[1] as KeypadKey);
  }

  /** Reach a finish through the same handlers as real taps. */
  function autoAnswer(correct: boolean): void {
    if (done || disposed) return;
    if (correct) {
      for (const t of solution()) {
        if (done) break;
        apply(t);
      }
      return;
    }
    // wrong: a wrong entry for each part until the exercise ends (at most slips + 1 of them)
    for (let guard = 0; guard < 12 && !done; guard += 1) {
      const p = parts[idx];
      if (!p) break;
      if (p.kind === 'tile') {
        const k = [...p.options.keys()].find((x) => x !== p.answer && !wrongOpts.has(x));
        if (k === undefined) break;
        pick(k);
      } else if (p.kind === 'number') {
        const want = String(p.answer);
        if (stale) onKey('back');
        else for (let b = 0; b < buffer.length; b += 1) onKey('back');
        const bad = want.slice(0, -1) + String((Number(want.slice(-1)) + 1) % 10);
        for (const d of bad) { if (!done) onKey(d as KeypadKey); }
      } else break;
    }
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    for (const id of timers) clearTimeout(id);
    timers.clear();
    try { ctx.tts.cancel(); } catch { /* no voice */ }
    root.remove();
  }

  render();
  return { onKey, autoAnswer, solution, wrongTap, dispose };
};
