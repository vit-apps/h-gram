/**
 * מי גדול יותר? (`compare` specs) as a math game plug-in (screens-dev U4; gameplay §7.4).
 *
 * Two block bars stand side by side in an LTR row; the child taps the bigger one, or "שווה" in the middle.
 * One try: a wrong tap is a miss at once (gameplay §0.1). No keypad (tile game), no help, no nudge.
 *
 * Three views (spec.view, one change per ladder step):
 *   picture           bars only (parts counted, no numerals)
 *   picture+symbols   bars and numerals
 *   symbols           numerals only; the bars are covered, and flip in after the answer, always, as proof
 * The bars fill part by part before the question (a CSS stagger of about 0.4 s; taps are never blocked).
 *
 * The answer: the bigger bar grows a crown and bounces, the smaller one squishes, equal bars bump together
 * (a "high-five" chime), and the middle button turns into the sign > < =. A wrong tap shakes softly in red
 * and shows the truth the same way; choosing the fraction with the bigger מכנה adds a kind one-line reminder.
 *
 * Phase 2 (cmp.6, cmp.7):
 *   halfLine  (cmp.6 at guided/plain) a glowing ½ line is drawn across both bars, and the bars are visible from
 *             the start (a covered bar would make the line meaningless); at solo the line is gone and the bars are covered.
 *   form 'sign' (cmp.7) the two fractions are display only, and the child taps one of three sign tiles < = >
 *             that sit between them. The whole row is an isolated LTR run (dir="ltr" + unicode-bidi: isolate, on the row,
 *             the tile group and every glyph), because < and > are mirrored characters in an RTL run. `>` is
 *             'left' (the left fraction is bigger), `<` is 'right', `=` is 'equal' (SIGN_CHOICE). After the answer an
 *             equation line "3/4 > 5/8" proves it. A miss shows the one generic line of MATH_FEEDBACK_EXTRA.signHelp.
 *
 * Testids: cmp-left cmp-right cmp-equal (pick) | cmp-left cmp-right (display) cmp-sign-lt cmp-sign-eq cmp-sign-gt
 *   cmp-signs cmp-equation (sign) | cmp-bar-left cmp-bar-right cmp-crown-* cmp-sign cmp-note cmp-half-left cmp-half-right.
 *
 * The right/wrong verdict always comes from ctx.math.check; this file never decides what the answer is
 * (it only reads spec.answer to know what to show after a miss). Never a focusable input; the row is dir="ltr".
 */
import type { CompareSpec, Fraction } from '../../../core/types';
import { MATH_COMPARE as T } from '../../../i18n/math/compare';
import { burstFrom, PARTICLE_PALETTES } from '../../components/feedback';
import { h, markup } from '../../dom';
import type { KeypadKey, MathGameFactory, MathGameUi, MathTap } from './game-api';
import './compare.css';

type Side = 'left' | 'right';
type Choice = Side | 'equal';

const SIGN: Record<Choice, string> = { left: '>', right: '<', equal: '=' };
/** The sign form's mapping: `>` means the left fraction is bigger, `<` the right one, `=` they are equal. */
export const SIGN_CHOICE = { '>': 'left', '<': 'right', '=': 'equal' } as const satisfies Record<string, Choice>;
export type SignGlyph = keyof typeof SIGN_CHOICE;
export const signToChoice = (sign: SignGlyph): Choice => SIGN_CHOICE[sign];
export const choiceToSign = (choice: Choice): SignGlyph => SIGN[choice] as SignGlyph;
/** The tiles from left to right, as printed (and as laid out in the LTR row). */
export const SIGN_TILES: readonly { sign: SignGlyph; key: 'lt' | 'eq' | 'gt' }[] = [
  { sign: '<', key: 'lt' }, { sign: '=', key: 'eq' }, { sign: '>', key: 'gt' },
];
const TILE_KEY: Record<Choice, 'lt' | 'eq' | 'gt'> = { right: 'lt', equal: 'eq', left: 'gt' };
const OTHER: Record<Side, Side> = { left: 'right', right: 'left' };
/** How long the "flipping in" class stays on a revealed picture. */
const FLIP_MS = 400;
/** Bars hold at most this many parts (the ladders stop at 10; this only guards a broken spec). */
const MAX_PARTS = 24;

/** A blocky gold crown, drawn as crisp rectangles (code-generated, no assets). Decorative. */
const CROWN_SVG = `<svg viewBox="0 0 10 6" shape-rendering="crispEdges" aria-hidden="true" focusable="false">
<rect x="0" y="1" width="2" height="2" fill="#ffd24a"/><rect x="4" y="0" width="2" height="3" fill="#ffd24a"/><rect x="8" y="1" width="2" height="2" fill="#ffd24a"/>
<rect x="0" y="3" width="10" height="3" fill="#f4b400"/><rect x="0" y="3" width="10" height="1" fill="#fff0a0"/>
<rect x="2" y="4" width="1" height="1" fill="#ff6a5a"/><rect x="4" y="4" width="2" height="1" fill="#6ab4f0"/><rect x="7" y="4" width="1" height="1" fill="#7fe05a"/>
</svg>`;

/** The parts of a bar: d parts (clamped), n of them filled. */
function partsOf(f: Fraction): { total: number; on: number } {
  const total = Math.max(1, Math.min(MAX_PARTS, Math.floor(Number.isFinite(f.d) ? f.d : 1)));
  const on = Math.max(0, Math.min(total, Math.floor(Number.isFinite(f.n) ? f.n : 0)));
  return { total, on };
}

export const createCompareGame: MathGameFactory<'compare'> = (env, spec: CompareSpec): MathGameUi => {
  const { ctx } = env;
  const signForm = spec.form === 'sign';
  /** The ½ line needs visible bars, so a half-line exercise never covers them. */
  const symbols = spec.view === 'symbols' && !spec.halfLine;
  const numerals = spec.view !== 'picture';

  let done = false;
  let disposed = false;
  const timers = new Set<ReturnType<typeof setTimeout>>();
  /** A timer the game owns: dispose() cancels all of them, so nothing touches a removed DOM later. */
  const later = (fn: () => void, ms: number): void => {
    const id = setTimeout(() => { timers.delete(id); if (!disposed) fn(); }, ms);
    timers.add(id);
  };

  // ── DOM ──

  interface SideView { btn: HTMLElement; wrap: HTMLElement; crown: HTMLElement }

  function buildSide(side: Side, f: Fraction): SideView {
    const { total, on } = partsOf(f);
    const bar = h('div', { class: 'cmp-bar', role: 'img', 'aria-label': T.barAria(f.n, f.d) });
    for (let k = 0; k < total; k += 1) {
      bar.appendChild(h('i', { class: ['cmp-part', k < on && 'on'], style: k < on ? { '--k': k, '--of': total } : undefined }));
    }
    const wrap = h('div', { class: 'cmp-bar-wrap', testid: `cmp-bar-${side}`, 'data-covered': symbols ? 'true' : 'false' },
      bar,
      spec.halfLine
        ? h('div', { class: 'cmp-half', testid: `cmp-half-${side}`, role: 'img', 'aria-label': T.halfAria },
          h('span', { class: 'cmp-half-tag', dir: 'ltr', 'aria-hidden': 'true' }, T.halfLabel))
        : null,
      symbols ? h('div', { class: 'cmp-cover', role: 'img', 'aria-label': T.coverAria }, '?') : null,
    );
    const crown = h('span', { class: 'cmp-crown', testid: `cmp-crown-${side}`, hidden: true, role: 'img', 'aria-label': T.crownAria }, markup(CROWN_SVG));
    // the sign form shows the fractions only; the child taps the sign tiles between them
    const btn = h(signForm ? 'div' : 'button', {
      ...(signForm ? { role: 'group' } : { type: 'button', tabindex: '-1', onclick: () => choose(side) }),
      class: ['cmp-side', signForm && 'cmp-static'],
      testid: `cmp-${side}`,
      'data-side': side,
      'aria-label': T.sideAria(f.n, f.d),
    },
      crown,
      wrap,
      numerals
        ? h('div', { class: 'cmp-frac', dir: 'ltr', 'aria-hidden': 'true' },
          h('span', { class: 'cmp-n' }, String(f.n)),
          h('span', { class: 'cmp-line' }),
          h('span', { class: 'cmp-d' }, String(f.d)))
        : null,
    );
    return { btn, wrap, crown };
  }

  const views: Record<Side, SideView> = { left: buildSide('left', spec.left), right: buildSide('right', spec.right) };
  const equalBtn = h('button', {
    type: 'button',
    class: 'cmp-equal',
    tabindex: '-1',
    testid: 'cmp-equal',
    'aria-label': T.equalAria,
    onclick: () => choose('equal'),
  }, h('span', { class: 'cmp-equal-label' }, T.equalButton));

  // The sign form: < = > in an isolated LTR group (the glyphs are mirrored characters; an RTL run would flip them)
  const signBtns = {} as Record<Choice, HTMLButtonElement>;
  const signsGroup = h('div', { class: 'cmp-signs', testid: 'cmp-signs', dir: 'ltr', role: 'group', 'aria-label': T.signsAria },
    ...SIGN_TILES.map(({ sign, key }) => {
      const choice = signToChoice(sign);
      const btn = h('button', {
        type: 'button',
        class: 'cmp-sign-tile',
        tabindex: '-1',
        dir: 'ltr',
        testid: `cmp-sign-${key}`,
        'data-sign': sign,
        'data-choice': choice,
        'aria-label': T.signAria[choice],
        onclick: () => choose(choice),
      }, h('span', { class: 'cmp-sign-glyph', dir: 'ltr', 'aria-hidden': 'true' }, sign));
      signBtns[choice] = btn;
      return btn;
    }));
  const equationEl = h('div', { class: 'cmp-eq-line', testid: 'cmp-equation', dir: 'ltr' });
  // Hebrew sentences (with ! and ?) keep their own RTL direction inside the LTR stage; only the numbers and signs are LTR
  const noteEl = h('div', { class: 'cmp-note', testid: 'cmp-note', dir: 'rtl', role: 'status', 'aria-live': 'polite' });

  const hintText = signForm ? T.signHint : spec.halfLine ? T.halfHint : T.hint[spec.view];
  const root = h('div', { class: 'cmp-game', dir: 'ltr', 'data-view': spec.view, 'data-form': signForm ? 'sign' : 'pick', 'data-half': spec.halfLine ? 'true' : 'false' },
    h('div', { class: 'cmp-hint', dir: 'rtl' }, hintText),
    h('div', { class: 'cmp-row', dir: 'ltr' }, views.left.btn, signForm ? signsGroup : equalBtn, views.right.btn),
    signForm ? equationEl : null,
    noteEl,
  );
  env.stage.appendChild(root);
  env.keypad(false);

  const buttons: HTMLButtonElement[] = signForm
    ? SIGN_TILES.map(({ sign }) => signBtns[signToChoice(sign)])
    : [views.left.btn as HTMLButtonElement, equalBtn, views.right.btn as HTMLButtonElement];
  const tileOf = (c: Choice): HTMLElement => (signForm ? signBtns[c] : c === 'equal' ? equalBtn : views[c].btn);

  // ── the answer (all synchronous: a tap reacts within the same frame) ──

  function showTruth(truth: Choice): void {
    for (const side of ['left', 'right'] as const) {
      const v = views[side];
      if (truth === 'equal') {
        v.btn.classList.add('is-equal');
      } else if (side === truth) {
        v.btn.classList.add('is-bigger');
        v.crown.removeAttribute('hidden');
      } else {
        v.btn.classList.add('is-smaller');
      }
      // symbols only: the picture flips in after the answer, always, as proof
      if (v.wrap.getAttribute('data-covered') === 'true') {
        v.wrap.setAttribute('data-covered', 'false');
        v.wrap.classList.add('is-flipping');
        later(() => v.wrap.classList.remove('is-flipping'), FLIP_MS);
      }
    }
    if (signForm) {
      // the tiles stay; the right one glows, and the equation line proves it (read left to right, one isolated run)
      signBtns[truth].classList.add('is-truth');
      equationEl.textContent = `${spec.left.n}/${spec.left.d} ${SIGN[truth]} ${spec.right.n}/${spec.right.d}`;
      return;
    }
    // the middle button becomes the sign of the relation
    equalBtn.replaceChildren(h('span', { class: 'cmp-sign', testid: 'cmp-sign', dir: 'ltr' }, SIGN[truth]));
    equalBtn.setAttribute('aria-label', T.signAria[truth]);
  }

  function caption(truth: Choice, right: boolean, misconception: string | undefined): string {
    if (signForm) {
      if (!right) return T.caption.signHelp;
      return truth === 'equal' ? T.caption.equal : T.caption.signRight;
    }
    if (truth === 'equal') return right ? T.caption.equal : T.caption.truthEqual;
    if (right) return T.caption.bigger;
    return misconception === 'bigger-denominator-bigger' ? T.caption.biggerDenominator : T.caption.truthBigger;
  }

  /** The one place an answer is judged and the exercise ends. Everything visual is done before finish(). */
  function choose(choice: Choice): void {
    if (done || disposed) return;
    done = true;
    buttons.forEach((b) => { b.disabled = true; });
    const verdict = ctx.math.check(spec, { game: 'compare', choice });
    if (verdict.verdict === 'nudge') {
      // not part of this game's rules, but a nudge never uses the try
      done = false;
      buttons.forEach((b) => { b.disabled = false; });
      env.nudge(verdict.reason);
      return;
    }
    const right = verdict.verdict === 'correct';
    const truth: Choice = right ? choice : spec.answer;
    const misconception = verdict.verdict === 'wrong' ? verdict.misconception : undefined;

    root.classList.add('is-answered');
    root.dataset.result = right ? 'correct' : 'wrong';
    tileOf(choice).classList.add(right ? 'is-correct' : 'is-wrong');
    showTruth(truth);
    noteEl.textContent = caption(truth, right, misconception);

    if (right) {
      if (truth === 'equal') ctx.audio.sfx('high-five');
      void burstFrom(root, truth === 'equal' ? equalBtn : views[truth].btn, { count: truth === 'equal' ? 22 : 16, palette: PARTICLE_PALETTES.gold, spread: 120 });
    }
    env.entry(right);
    env.finish(right
      ? { correct: true, revealed: false }
      : { correct: false, revealed: false, expected: verdict.verdict === 'wrong' ? verdict.expected : '', ...(misconception ? { misconception } : {}) });
  }

  // ── test bridge ──

  /** A choice that is wrong: the other side (the bigger-denominator trap on the "traps" pairs); on equal, the left. */
  function wrongChoice(): Choice {
    return spec.answer === 'equal' ? 'left' : OTHER[spec.answer];
  }

  /** The testid that makes this choice: the sign tile in the sign form, the side or "equal" otherwise. */
  const tapId = (c: Choice): string => (signForm ? `cmp-sign-${TILE_KEY[c]}` : `cmp-${c}`);

  function solution(): MathTap[] {
    if (done || disposed) return [];
    return [{ testid: tapId(spec.answer) }];
  }

  function wrongTap(): MathTap | null {
    if (done || disposed) return null;
    return { testid: tapId(wrongChoice()) };
  }

  function autoAnswer(correct: boolean): void {
    if (done || disposed) return;
    choose(correct ? spec.answer : wrongChoice());
  }

  /** Tile game: the host's keypad keys do nothing. */
  function onKey(k: KeypadKey): void {
    void k;
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    for (const id of timers) clearTimeout(id);
    timers.clear();
    root.remove();
  }

  return { onKey, autoAnswer, solution, wrongTap, dispose };
};
