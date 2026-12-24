/**
 * E2 helpers shared by math-layout, rtl, no-latin and screens specs (tester): the cases to open, and the in-page
 * layout probes. Node side only imports the real math registry through ./math-helpers.
 */
import type { Page } from '@playwright/test';
import type { MathExerciseRef, MathExerciseSpec, MathItemId, MathStep, FactStep } from '../../src/core/types';
import { EDGE_OPTS, FACT_IDS, LEVEL_IDS, MATH, levelsOfSkill, mathRef, pickEdge, stepsOf, type EdgeName } from './math-helpers';

/** The screens the math island adds (plan A.6). All of them need the math island to be the current one. */
export const MATH_GAME_SCREENS = ['math-mining', 'math-boss', 'math-ride', 'math-order'] as const;
export const MATH_PARENT_SCREEN = 'parent-math';

export interface GameCase {
  name: string;
  /** Set on stress cases: the labelled edge this ref must (and is asserted to) satisfy at its own step. */
  edge?: EdgeName;
  ref: MathExerciseRef;
  game: MathExerciseSpec['game'];
}

const caseOf = (name: string, ref: MathExerciseRef): GameCase => ({ name, ref, game: MATH.generate(ref).game });

/** One exercise of every level of every skill at the plain step, plus the guided/solo steps of the largest ones. */
export function everyLevelCases(seed = 7): GameCase[] {
  const out: GameCase[] = [];
  for (const id of LEVEL_IDS) out.push(caseOf(`${id} plain`, mathRef(id, { step: 'plain', seed })));
  return out;
}

/** Every game at every step (first and last level of a skill, so both the small and the big layout are seen). */
export function everyStepCases(seed = 5): GameCase[] {
  const out: GameCase[] = [];
  for (const skill of ['add', 'sub', 'mul', 'cmp', 'fadd'] as const) {
    const lv = levelsOfSkill(skill);
    for (const id of [lv[0]!, lv[lv.length - 1]!]) {
      for (const step of stepsOf(id)) out.push(caseOf(`${id} ${step}`, mathRef(id, { step, seed })));
    }
  }
  for (const id of ['f-2x5', 'f-7x8', 'f-10x9'] as MathItemId[]) {
    for (const step of stepsOf(id)) out.push(caseOf(`${id} ${step}`, mathRef(id, { step, seed })));
  }
  return out;
}

/** The layouts that stress 360x640 the most (Review Focus #5) and the answer edge cases, found in the real generators. */
export function stressCases(): GameCase[] {
  const out: GameCase[] = [];
  // The exercise is not the same at every step (the step is in the RNG; sub.4 guided has other params), so the edge is
  // searched once per step and the ref that is replayed is the one found at that very step, never re-stepped.
  const add = (name: string, edge: EdgeName, steps: (MathStep | FactStep)[] = ['plain']) => {
    for (const step of steps) {
      const p = pickEdge(edge, step);
      if (!p) continue;
      if (p.ref.step !== step || !EDGE_OPTS[edge].where(p.spec)) throw new Error(`stress case ${name} ${step}: picked ref does not satisfy ${edge}`);
      out.push({ ...caseOf(`${name} ${step}`, p.ref), edge });
    }
  };
  add('largest subtraction (borrow blocks)', 'columnLargest', ['guided', 'plain', 'solo']);
  add('subtraction with blank leading cells', 'subLeadingZero');
  add('borrow across zero', 'subBorrowAcrossZero', ['guided', 'plain']);
  add('sum of exactly 100000', 'sumExactly100000');
  add('largest tower (3x2 digits, 7 rows)', 'towerLargest', ['guided', 'plain', 'solo']);
  add('mixed number well', 'wellMixed', ['guided', 'plain', 'solo']);
  add('whole well (sum exactly 1)', 'wellWhole');
  add('well below 1', 'wellProper');
  add('equal fractions with different denominators', 'compareEqual', ['plain', 'solo']);
  return out;
}

// ───────────── in-page probes (serialised: no closures) ─────────────

export interface FitOpts {
  /** The game shows the digit keypad. */
  keypad: boolean;
}

/**
 * Layout problems of the math overlay that is on screen, as readable strings (empty = fine):
 * sideways overflow, a page that scrolls, content clipped by a clipping ancestor, content that is below the fold or
 * under the keypad, keypad keys under 48 px, the digit font under 40 px, a focusable text input, rows not LTR.
 */
export function fitProblems(page: Page, o: FitOpts): Promise<string[]> {
  return page.evaluate((opts) => {
    const out: string[] = [];
    const vw = innerWidth;
    const vh = innerHeight;
    const ov = document.querySelector('[data-testid="exercise"]:not(.ex-out)') as HTMLElement | null;
    if (!ov) return ['no exercise overlay on screen'];
    const label = (el: Element) => `${el.tagName.toLowerCase()}[${el.getAttribute('data-testid') ?? (el as HTMLElement).className?.toString().slice(0, 28)}]`;
    const visible = (el: Element) => {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };

    const de = document.documentElement;
    if (Math.max(de.scrollWidth, document.body.scrollWidth) > vw + 1) out.push(`page scrolls sideways (${de.scrollWidth} > ${vw})`);
    if (Math.max(de.scrollHeight, document.body.scrollHeight) > vh + 1) out.push(`page scrolls vertically (${de.scrollHeight} > ${vh})`);
    if (ov.scrollHeight > ov.clientHeight + 1) out.push(`overlay scrolls vertically (${ov.scrollHeight} > ${ov.clientHeight})`);
    if (ov.scrollWidth > ov.clientWidth + 1) out.push(`overlay scrolls sideways (${ov.scrollWidth} > ${ov.clientWidth})`);
    const stage = ov.querySelector('[data-testid="exercise-stage"]') as HTMLElement | null;
    if (!stage) return [...out, 'no stage'];
    if (stage.scrollHeight > stage.clientHeight + 1) out.push(`stage scrolls vertically (${stage.scrollHeight} > ${stage.clientHeight})`);
    if (stage.scrollWidth > stage.clientWidth + 1) out.push(`stage scrolls sideways (${stage.scrollWidth} > ${stage.clientWidth})`);
    if (getComputedStyle(stage).direction !== 'ltr') out.push('stage is not direction:ltr');

    // everything the child sees is inside the screen, and not cut off by a clipping ancestor
    const keypad = ov.querySelector('[data-testid="math-keypad"]') as HTMLElement | null;
    const kpTop = keypad && !keypad.hidden && visible(keypad) ? keypad.getBoundingClientRect().top : null;
    const flagged = new Set<string>();
    for (const el of Array.from(ov.querySelectorAll('*'))) {
      if (!visible(el)) continue;
      if (el.closest('svg') && el.tagName !== 'svg') continue;
      const r = el.getBoundingClientRect();
      const hasText = Array.from(el.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim() !== '');
      const interesting = hasText || el.hasAttribute('data-testid') || el.matches('button');
      if (!interesting) continue;
      if (r.right > vw + 1 || r.left < -1) flagged.add(`${label(el)} outside the screen [${Math.round(r.left)}..${Math.round(r.right)}] of ${vw}`);
      if (r.bottom > vh + 1) flagged.add(`${label(el)} below the fold (${Math.round(r.bottom)} > ${vh})`);
      for (let a = el.parentElement; a && a !== ov.parentElement; a = a.parentElement) {
        const cs = getComputedStyle(a);
        const clips = (cs.overflowX !== 'visible' && cs.overflowX !== 'auto' && cs.overflowX !== 'scroll') ||
          (cs.overflowY !== 'visible' && cs.overflowY !== 'auto' && cs.overflowY !== 'scroll');
        if (!clips || a === ov) continue;
        const ar = a.getBoundingClientRect();
        const cx = cs.overflowX !== 'visible' && cs.overflowX !== 'auto' && cs.overflowX !== 'scroll';
        const cy = cs.overflowY !== 'visible' && cs.overflowY !== 'auto' && cs.overflowY !== 'scroll';
        if (cx && (r.right > ar.right + 1.5 || r.left < ar.left - 1.5)) flagged.add(`${label(el)} is cut off by ${label(a)} (x ${Math.round(r.left)}..${Math.round(r.right)} vs ${Math.round(ar.left)}..${Math.round(ar.right)})`);
        if (cy && (r.bottom > ar.bottom + 1.5 || r.top < ar.top - 1.5)) flagged.add(`${label(el)} is cut off by ${label(a)} (y ${Math.round(r.top)}..${Math.round(r.bottom)} vs ${Math.round(ar.top)}..${Math.round(ar.bottom)})`);
      }
      // the stage's content never sits under the keypad
      if (kpTop !== null && el !== keypad && !keypad!.contains(el) && stage.contains(el) && r.bottom > kpTop + 1) {
        flagged.add(`${label(el)} is under the keypad (${Math.round(r.bottom)} > ${Math.round(kpTop)})`);
      }
    }
    out.push(...flagged);

    if (opts.keypad) {
      if (!keypad || keypad.hidden || !visible(keypad)) out.push('the keypad is not visible');
      else {
        if (keypad.getBoundingClientRect().bottom > vh + 1) out.push(`the keypad is below the fold (${Math.round(keypad.getBoundingClientRect().bottom)} > ${vh})`);
        const keys = Array.from(keypad.querySelectorAll('button'));
        if (keys.length !== 12) out.push(`keypad has ${keys.length} keys, expected 12`);
        for (const k of keys) {
          const kr = k.getBoundingClientRect();
          if (kr.width < 48 || kr.height < 48) out.push(`keypad key ${k.getAttribute('data-testid')} is ${Math.round(kr.width)}x${Math.round(kr.height)} (< 48)`);
        }
        if (getComputedStyle(keypad).direction !== 'ltr') out.push('keypad is not direction:ltr');
      }
    }

    // other tap targets in the stage (tiles, options, equal) are at least 44 px; the 🔦 help is allowed to be a small icon
    for (const b of Array.from(stage.querySelectorAll('button'))) {
      if (!visible(b) || (b as HTMLButtonElement).disabled) continue;
      const id = b.getAttribute('data-testid') ?? '';
      if (/^(col-help|tower-help|well-help)/.test(id)) continue;
      const br = b.getBoundingClientRect();
      if (br.width < 44 || br.height < 44) out.push(`tap target ${label(b)} is ${Math.round(br.width)}x${Math.round(br.height)} (< 44)`);
    }

    // the keyboard never opens: no text input anywhere in the exercise
    if (ov.querySelector('input, textarea, [contenteditable="true"], [contenteditable=""]')) out.push('there is a focusable text field in the exercise');
    return out;
  }, o);
}

/**
 * Smallest font size (px) among the PRIMARY digits of the stage (operands, entry cells, answer boxes, option tiles),
 * with its element; null when there is none. Small helpers (carry chips, help sub-sums, svg labels) are not primary.
 */
export function smallestDigitFont(page: Page): Promise<{ px: number; where: string } | null> {
  return page.evaluate(() => {
    const stage = document.querySelector('[data-testid="exercise"]:not(.ex-out) [data-testid="exercise-stage"]');
    if (!stage) return null;
    const primary = [
      '[data-testid^="col-top-"]', '[data-testid^="col-bottom-"]', '[data-testid^="col-cell-"]',
      '.tw-digit', '[data-testid^="tower-cell-"]', '[data-testid^="roof-cell-"]', '[data-testid^="well-field-"]',
      '.cart-num', '[data-testid="cart-answer"]', '[data-testid^="fact-opt-"]',
    ].join(',');
    let min: { px: number; where: string } | null = null;
    for (const host of Array.from(stage.querySelectorAll(primary))) {
      const t = (host.textContent ?? '').trim();
      if (!/^\d+$/.test(t)) continue;
      // the element that really holds the digit text (a cell may wrap it in a span with its own size)
      const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (!/\d/.test(n.textContent ?? '')) continue;
        const el = n.parentElement!;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        const px = parseFloat(cs.fontSize);
        if (!min || px < min.px) min = { px, where: `${el.tagName.toLowerCase()}[${el.getAttribute('data-testid') ?? el.className}] in ${host.getAttribute('data-testid') ?? host.className} "${t}"` };
      }
    }
    return min;
  });
}

/** Wait until the floating praise words ("float-word") are gone: they are animated and wider than the stage on purpose. */
export async function settleFloats(page: Page): Promise<void> {
  await page.waitForFunction(() => document.querySelectorAll('.float-word').length === 0, null, { timeout: 5000 }).catch(() => { /* measure anyway */ });
}

/**
 * Visual left-to-right checks of the math rows (what a notebook reader sees). Returns problems (empty = fine).
 * The checks use positions, not the DOM order, so an RTL leak flips them.
 */
export function ltrProblems(page: Page, spec: MathExerciseSpec, o: { operands?: boolean } = { operands: true }): Promise<string[]> {
  return page.evaluate(([sp, opts]: [any, { operands?: boolean }]) => {
    const out: string[] = [];
    const q = (id: string) => document.querySelector(`[data-testid="exercise"]:not(.ex-out) [data-testid="${id}"]`) as HTMLElement | null;
    const left = (el: Element) => el.getBoundingClientRect().left;
    const descending = (ids: string[], what: string) => {
      const els = ids.map(q);
      if (els.some((e) => !e)) { out.push(`${what}: a cell is missing (${ids.filter((_, i) => !els[i]).join(',')})`); return; }
      const xs = els.map((e) => left(e!));
      for (let i = 1; i < xs.length; i++) if (!(xs[i]! < xs[i - 1]!)) out.push(`${what}: ${ids[i]} (x=${Math.round(xs[i]!)}) is not left of ${ids[i - 1]} (x=${Math.round(xs[i - 1]!)})`);
    };
    const readDigits = (ids: string[]) => ids.map(q).filter(Boolean).sort((a, b) => left(a!) - left(b!)).map((e) => (e!.textContent ?? '').replace(/\D/g, '')).join('');
    // a cell that is on screen (the phase-2 steps keep the parts of a later step hidden, at x = 0)
    const shown = (id: string) => { const e = q(id); if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    // phase 2 games (table, rect, poly, ops, round, word, order) are not number rows: they have their own layout specs
    if (!['column', 'tower', 'fact', 'compare', 'well'].includes(sp.game)) return out;
    if (sp.game === 'column') {
      const n = sp.cols.length;
      const idx = Array.from({ length: n }, (_, i) => i);
      descending(idx.map((i) => `col-cell-${i}`), 'result row (ones is the rightmost)');
      descending(idx.map((i) => `col-top-${i}`), 'top row');
      // after a borrow the top row shows the crumbled digits (0 -> 9), so the operands are compared only on request
      if (opts.operands) {
        // missing digits (add.8, sub.8): the blank cells are drawn empty, so the row reads the operand without them
        const blanked = (row: 'top' | 'bottom') => new Set<number>((sp.blanks ?? []).filter((b: any) => b.row === row).map((b: any) => b.col));
        const expectRow = (row: 'top' | 'bottom', operand: number) => {
          const gone = blanked(row);
          const digits = String(operand).padStart(n, '0').split('').reverse(); // ones first = column 0
          return digits.map((d, c) => (gone.has(c) ? '' : d)).reverse().join('').replace(/^0+(?=\d)/, '');
        };
        for (const [row, operand] of [['top', sp.operands[0]], ['bottom', sp.operands[1]]] as Array<['top' | 'bottom', number]>) {
          const got = readDigits(idx.map((i) => `col-${row}-${i}`)).replace(/^0+(?=\d)/, '');
          if (got !== expectRow(row, operand)) out.push(`${row} row reads "${got}" left to right, expected ${expectRow(row, operand)}${(sp.blanks ?? []).length ? ' (with its blanks)' : ''}`);
        }
        // every missing digit is really drawn as an empty, visible cell the child can see and fill
        for (const b of sp.blanks ?? []) {
          const id = `col-${b.row}-${b.col}`;
          const el = q(id);
          if (!el) out.push(`missing digit cell ${id} is not on screen`);
          else {
            const r = el.getBoundingClientRect();
            if (r.width < 20 || r.height < 20) out.push(`missing digit cell ${id} is only ${Math.round(r.width)}x${Math.round(r.height)}`);
            if ((el.textContent ?? '').replace(/\D/g, '') !== '') out.push(`missing digit cell ${id} shows "${el.textContent}" (the answer) instead of a blank`);
          }
        }
      }
    } else if (sp.game === 'tower') {
      // mul.6 opens with the estimate step: the floors are not drawn yet (hidden cells have no box)
      sp.floors.forEach((f: any, fi: number) => descending(f.cols.map((_: unknown, c: number) => `tower-cell-${fi}-${c}`).filter((id: string) => shown(id)), `floor ${fi}`));
      if (sp.roof) descending(sp.roof.map((_: unknown, c: number) => `roof-cell-${c}`).filter((id: string) => shown(id)), 'roof');
      const a = q('tower-row-a');
      const b = q('tower-row-b');
      if (a && (a.textContent ?? '').replace(/\D/g, '') !== String(sp.a)) out.push(`first factor reads "${(a.textContent ?? '').replace(/\D/g, '')}", expected ${sp.a}`);
      if (b && (b.textContent ?? '').replace(/\D/g, '') !== String(sp.b)) out.push(`second factor reads "${(b.textContent ?? '').replace(/\D/g, '')}", expected ${sp.b}`);
    } else if (sp.game === 'fact') {
      const eq = q('cart-eq');
      if (!eq) out.push('no equation (cart-eq)');
      else {
        if (getComputedStyle(eq).direction !== 'ltr') out.push('equation is not direction:ltr');
        const order = ['a', 'times', 'b', 'eq', 'product'];
        const parts = order.map((k) => eq.querySelector(`[data-part="${k}"]`) as HTMLElement | null);
        if (parts.some((x) => !x)) out.push('equation is missing a part');
        else {
          const xs = parts.map((x) => left(x!));
          for (let i = 1; i < xs.length; i++) if (!(xs[i]! > xs[i - 1]!)) out.push(`equation part ${order[i]} is not right of ${order[i - 1]}`);
          const num = (k: string) => (eq.querySelector(`[data-part="${k}"]`)!.textContent ?? '').replace(/\D/g, '');
          if (sp.hidden !== 'a' && num('a') !== String(sp.a)) out.push(`first factor reads "${num('a')}", expected ${sp.a}`);
          if (sp.hidden !== 'b' && num('b') !== String(sp.b)) out.push(`second factor reads "${num('b')}", expected ${sp.b}`);
          if (sp.form === 'missing' && num('product') !== String(sp.product)) out.push(`product reads "${num('product')}", expected ${sp.product}`);
        }
      }
    } else if (sp.game === 'compare') {
      const l = q('cmp-left');
      const r = q('cmp-right');
      if (!l || !r) out.push('compare sides missing');
      else if (!(left(l) < left(r))) out.push('cmp-left is not left of cmp-right');
      const eq = q('cmp-equal');
      if (eq && l && r && !(left(eq) > left(l) - 1 || left(eq) < left(r))) out.push('equal button is not between the sides');
    } else if (sp.game === 'well') {
      const w = q('well-field-whole');
      const n = q('well-field-n');
      const d = q('well-field-d');
      if (n && d && !(n.getBoundingClientRect().top < d.getBoundingClientRect().top)) out.push('numerator is not above the denominator');
      if (w && n && !(left(w) < left(n))) out.push('whole number box is not left of the fraction');
    }
    return out;
  }, [spec as unknown, o] as [any, { operands?: boolean }]);
}
