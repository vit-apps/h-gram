/**
 * Shared math-island contracts (lead-owned; changes need an ADR, see ADR-0046/0049).
 * Re-exported from src/core/types.ts. Pure data types: no DOM, no imports of src/math.
 *
 * Plan: design/plans/2026-12-21-math-island-plan.md §A.4.
 */
import type { BlockId, MathBiomeId, SkinId } from './types';

// ───────────────────────── Items ─────────────────────────

export type MathSkill = 'add' | 'sub' | 'mul' | 'cmp' | 'fadd';
/** 'add.3'. The ladder sizes live in src/math/ladders.ts (math-expert), not in the contract. */
export type MathLevelId = `${MathSkill}.${number}`;
export type MathLevelItemId = `m-${MathLevelId}`;      // 'm-add.3'
/** 'f-3x7': smaller factor first, 2..9; the ×10 anchors are 'f-10x2'..'f-10x9'. a×b and b×a are one item. */
export type FactItemId = `f-${number}x${number}`;
export type MathItemId = MathLevelItemId | FactItemId;

export type MathStep = 'guided' | 'plain' | 'solo';
export type FactStep = 'fact-choose' | 'fact-type' | 'fact-missing';
export const MATH_LADDER: readonly MathStep[] = ['guided', 'plain', 'solo'];
export const FACT_LADDER: readonly FactStep[] = ['fact-choose', 'fact-type', 'fact-missing'];
/** A: ×2 ×5 ×10, B: ×3 ×4, C: 6–9. */
export type FactGroup = 'A' | 'B' | 'C';

/** Kind of any progress item (mastery.ts applyOutcomeForKind takes this). */
export type ItemKind = 'word' | 'sentence' | 'math-level' | 'math-fact';
/** Minimal shape the scheduler/night needs; ContentItem and MathItem both satisfy it. */
export interface ItemRef { id: string }

export interface MathLevelItem {
  kind: 'math-level';
  id: MathLevelItemId;
  skill: MathSkill;
  level: MathLevelId;
  biome: MathBiomeId;
  /** 0-based position in its skill's list ("easiest first" ordering, predecessor rule). */
  order: number;
}
export interface MathFactItem { kind: 'math-fact'; id: FactItemId; a: number; b: number; group: FactGroup }
export type MathItem = MathLevelItem | MathFactItem;

export interface MathBiomeDef {
  id: MathBiomeId;
  order: number;
  /** Biomes opened by beating this boss (valley → towers AND wells). */
  unlocks: MathBiomeId[];
  levels: MathLevelId[];
  /** Fact group introduced here (its opening is also triggered by this biome unlocking). */
  factGroup?: FactGroup;
  blocks: BlockId[];
  rewardSkin: SkinId;
  // no BossKind here: core must not import app/contracts; the UI maps biome → boss (BOSS_BY_BIOME), as on the word island
}

/** Pure data handed to core functions (core never imports src/math). */
export interface MathCatalog { items: readonly MathItem[]; biomes: readonly MathBiomeDef[] }

// ───────────────────────── Exercises ─────────────────────────

/** The identity of one generated exercise. Progress is keyed by itemId; the spec is a pure function of this. */
export interface MathExerciseRef {
  itemId: MathItemId;
  step: MathStep | FactStep;
  seed: number;
  /** 'recovery': golden-apple form (one level easier, guided; add.1 → no carries). */
  variant?: 'recovery';
}

export interface Fraction { n: number; d: number }
/** whole + n/d with 0 ≤ n < d. n = 0 means a whole number. */
export interface MixedNumber { whole: number; n: number; d: number }

/** One column of a vertical layout, ones first (col 0 = ones). */
export interface ColumnCell {
  /** Digit of the first operand (0 when the operand is shorter). */
  top: number;
  /** Digit of the second operand, null when it has no digit here. */
  bottom: number | null;
  /** add: carry INTO this column; sub: 1 if this column borrowed from its left neighbour. */
  regroupIn: number;
  /** sub only: the top digit after borrowing (e.g. 0 → 9 in a borrow across zero; 3 → 13). */
  topAfter?: number;
  /** Expected digit of the result row in this column. */
  result: number;
}

export type MathTimerKey = 'fact' | 'vertical-add' | 'vertical-sub' | 'vertical-mul' | 'frac-compare' | 'frac-add';

interface MathSpecBase {
  itemId: MathItemId;
  step: MathStep | FactStep;
  seed: number;
  variant?: 'recovery';
  timerKey: MathTimerKey;
}

export type MathExerciseSpec =
  | (MathSpecBase & {
      game: 'column';
      op: '+' | '-';
      operands: [number, number];
      answer: number;
      cols: ColumnCell[];
      /** High result columns that may be left empty or 0 (sub: minuend longer than the difference). */
      leadingOptional: number;
      /** For expected time and drops (core/timer.ts, core/math-economy.ts). */
      digitsWritten: number;
      regroupings: number;
    })
  | (MathSpecBase & {
      game: 'fact';
      /** Display order (randomized per exercise). */
      a: number;
      b: number;
      form: 'choose' | 'type' | 'missing';
      /** missing: which factor is hidden; the answer is that factor. */
      hidden?: 'a' | 'b';
      product: number;
      answer: number;
      /** choose: exactly 3 distinct positive options, one is `answer`. */
      options?: number[];
    })
  | (MathSpecBase & {
      game: 'tower';
      /** a: multi-digit, b: 1–2 digits. */
      a: number;
      b: number;
      answer: number;
      /** One floor per digit of b, ones digit first. shift = 1 → a pre-laid grey 0 in the ones column (not entered). */
      floors: { value: number; shift: number; cols: ColumnCell[] }[];
      /** Sum of the floors (the roof); null when b has one digit (the single floor is the answer). */
      roof: ColumnCell[] | null;
      digitsWritten: number;
      regroupings: number;
    })
  | (MathSpecBase & {
      game: 'compare';
      left: Fraction;
      right: Fraction;
      /** Visual sides of an LTR row. */
      answer: 'left' | 'right' | 'equal';
      view: 'picture' | 'picture+symbols' | 'symbols';
    })
  | (MathSpecBase & {
      game: 'well';
      /** Same denominator. */
      a: Fraction;
      b: Fraction;
      /** The raw sum (a.n + b.n)/d, unreduced. */
      sum: Fraction;
      /** Answer form the level asks for. */
      form: 'fraction' | 'fraction-or-whole' | 'mixed';
      reduce: boolean;
      /** Canonical expected value in the asked form. */
      expected: MixedNumber;
      /** Boxes the child fills, in entry order (e.g. ['n','d'] or ['whole','n','d']). */
      fields: ('whole' | 'n' | 'd')[];
    });

export type MathGameKind = MathExerciseSpec['game'];
export type ColumnSpec = Extract<MathExerciseSpec, { game: 'column' }>;
export type FactSpec = Extract<MathExerciseSpec, { game: 'fact' }>;
export type TowerSpec = Extract<MathExerciseSpec, { game: 'tower' }>;
export type CompareSpec = Extract<MathExerciseSpec, { game: 'compare' }>;
export type WellSpec = Extract<MathExerciseSpec, { game: 'well' }>;
/** The vertical games (digit-by-digit entry, MathRegistry.entries). */
export type VerticalSpec = ColumnSpec | TowerSpec;

/** Where a digit goes in a vertical game. */
export type CellRef =
  | { row: 'result'; col: number }
  | { row: 'floor'; floor: number; col: number }
  | { row: 'roof'; col: number };

/** One expected entry, in the order the child enters them (ones first; floors, then the roof). */
export interface EntryStep { cell: CellRef; digit: number; optional: boolean }

export type MathAnswer =
  /** Result row, ones first. */
  | { game: 'column'; digits: (number | null)[] }
  | { game: 'tower'; floors: (number | null)[][]; roof: (number | null)[] | null }
  | { game: 'fact'; value: number }
  | { game: 'compare'; choice: 'left' | 'right' | 'equal' }
  | { game: 'well'; whole: number | null; n: number | null; d: number | null };

export type Misconception =
  | 'forgot-carry' | 'smaller-from-larger' | 'misaligned' | 'forgot-placeholder'
  | 'bigger-denominator-bigger' | 'added-denominators' | 'other';
export type NudgeReason = 'want-mixed' | 'want-reduced' | 'want-whole';

export type MathCheck =
  | { verdict: 'correct' }
  /** Right value in the wrong form: no try used (gameplay §0.1). */
  | { verdict: 'nudge'; reason: NudgeReason }
  /** expected: LTR display, e.g. '1 3/8', '54321'. */
  | { verdict: 'wrong'; expected: string; cells?: CellRef[]; misconception?: Misconception };

export interface MathOutcome {
  spec: MathExerciseSpec;
  correct: boolean;
  /** ms from the fuse/exercise start to finish (= limit on a timeout). From ctx.clock. */
  timeMs: number;
  timedOut: boolean;
  /** Wrong digits/taps in total (vertical: ≤ 1 still correct). */
  wrongEntries: number;
  /** A digit was revealed (2nd wrong in the same cell) → miss. */
  revealed: boolean;
  /** Help (🔦) was opened: correct still counts, but no fast-track and no Leitner box advance. */
  helpUsed: boolean;
  /** Always false in phase 1 (no TTS in math games); kept for ExerciseOutcome parity. */
  replayed: boolean;
}
