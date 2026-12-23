/**
 * Shared math-island contracts (lead-owned; changes need an ADR, see ADR-0046/0049).
 * Re-exported from src/core/types.ts. Pure data types: no DOM, no imports of src/math.
 *
 * Plan: design/plans/2026-12-21-math-island-plan.md §A.4.
 */
import type { BlockId, MathBiomeId, SkinId } from './types';

// ───────────────────────── Items ─────────────────────────

export type MathSkill = 'add' | 'sub' | 'mul' | 'cmp' | 'fadd'
  /** Phase 2 (math-phase2-pedagogy §3, plan 2026-12-23 §A.2). */
  | 'fsub' | 'fmix' | 'round' | 'rect' | 'poly' | 'ops' | 'word';
/** 'add.3'. The ladder sizes live in src/math/ladders.ts (math-expert), not in the contract. */
export type MathLevelId = `${MathSkill}.${number}`;
export type MathLevelItemId = `m-${MathLevelId}`;      // 'm-add.3'
/** 'f-3x7': smaller factor first, 2..9; the ×10 anchors are 'f-10x2'..'f-10x9' and (phase 2) 'f-10x10'. a×b and b×a are one item. */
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
  /**
   * "All of" rule (phase 2, village): the biome opens when EVERY listed boss is beaten. A biome with `requires`
   * is listed in no `unlocks`; winMathBoss checks every `requires` biome after each win.
   */
  requires?: MathBiomeId[];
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

export type MathTimerKey = 'fact' | 'vertical-add' | 'vertical-sub' | 'vertical-mul' | 'frac-compare' | 'frac-add'
  /** Phase 2. Fraction subtraction stays on 'frac-add' (the same well game). */
  | 'frac-order' | 'frac-convert' | 'rounding' | 'area-perimeter' | 'polygon' | 'order-ops' | 'word-problem' | 'table';

// ───────────────────────── Phase 2 shared pieces ─────────────────────────

/** A unit family: the length unit and its square unit (ס"מ ↔ סמ"ר). The UI names them (i18n), the spec never does. */
export type UnitFamily = 'cm' | 'm' | 'mm' | 'km';
/** A printed unit after a number box: a length, a square (area) unit, or a word-problem unit. */
export type UnitTag = { family: UnitFamily; square: boolean } | { word: WordUnit };
/** Word-problem units (i18n names them: קלפים, ₪, ק"מ, ...). */
export type WordUnit = 'cards' | 'flowers' | 'trees' | 'shekels' | 'km' | 'pages' | 'books' | 'blocks' | 'emeralds' | 'people';

/**
 * A tap tile in a phase-2 game. `math`: digits and math signs only (rendered as is, LTR), e.g. '6 × 2', '56000'.
 * `term`: a key the game's i18n file names (polygon names, reasons, units, yes/no), e.g. 'hexagon', 'is-side', 'unit-sq'.
 */
export type MathTile = { math: string } | { term: string };

/**
 * One answer part of a parts-based game (rect, poly, round, word; plan §A.2 "parts"). Parts are filled in order;
 * the UI may show them one by one. `key` names the part for the UI and for the checker's tags ('area', 'side-2', ...).
 */
export type MathPart =
  /** A keypad number. */
  | { kind: 'number'; key: string; answer: number; unit?: UnitTag }
  /** Pick one tile. `alsoTrue`: tiles that are right but less precise (poly.9: מלבן for a square) → nudge want-precise. */
  | { kind: 'tile'; key: string; options: MathTile[]; answer: number; alsoTrue?: number[] }
  /** Tap every vertex in the set (indices into PolySpec.vertices; order does not matter; a second tap removes one). */
  | { kind: 'vertex-set'; key: string; answer: number[] }
  /** Tap two vertices; any pair in `valid` is right (unordered). */
  | { kind: 'vertex-pair'; key: string; valid: [number, number][] }
  /** Tap two sides (side i joins vertex i and i + 1); any pair in `valid` is right (unordered). */
  | { kind: 'side-pair'; key: string; valid: [number, number][] }
  /** Pick one of PolySpec.shapes. */
  | { kind: 'shape'; key: string; answer: number };

/** The child's value for one part: number → number or tile index or shape index; vertex-set → indices; pairs → a pair. */
export type PartValue = number | number[] | [number, number] | null;

/** An integer grid point (polygon vertices). */
export type GridPoint = [number, number];

/** Kinds of segment in "diagonal or not?" (math-phase2-pedagogy §3.2). */
export type SegmentKind = 'diag-in' | 'diag-out' | 'side' | 'vertex-to-side' | 'side-to-side' | 'curved';

/** One node of an order-of-operations tree. A ref is a leaf number or another node. */
export type OpsRef = { leaf: number } | { node: number };
export interface OpsNode { id: number; op: '+' | '-' | '×' | ':'; left: OpsRef; right: OpsRef; value: number }
/** Display tokens, left to right. An operator token points at its node. */
export type OpsToken = { t: 'num'; v: number } | { t: 'op'; node: number } | { t: '(' } | { t: ')' };

/** The table challenge request: core/fact-table.ts picks the cells, math/table.ts builds the exercise. */
export interface TableChallengeReq {
  form: 'row' | 'window';
  /** Row headers shown (row form: one row; window: 3 rows). 1..10. */
  rows: number[];
  /** Column headers shown (row form: 1..10; window: 3 columns). */
  cols: number[];
  /** The blank cells [row, col]; every blank has row, col ≥ 2 (a real fact item). */
  blanks: [number, number][];
  seed: number;
  /** guided → tiles (options), plain/solo → keypad. */
  step: MathStep;
}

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
      /**
       * Missing digits (add.8, sub.8): the operand cells left blank, ones first. When present the result row is
       * pre-filled and the child enters exactly these digits, in this order (MathAnswer.digits = the blanks).
       */
      blanks?: { row: 'top' | 'bottom'; col: number; digit: number }[];
      /** Sign attention (solo, ≥ add.5/sub.5): the sign is not colour-coded and rounds mix + and −. */
      plainSign?: boolean;
    })
  | (MathSpecBase & {
      game: 'fact';
      /** Display order (randomized per exercise). */
      a: number;
      b: number;
      /** divide (phase 2, at the fact-missing step): `product : shown = ?`, the answer is the hidden factor. */
      form: 'choose' | 'type' | 'missing' | 'divide';
      /** missing / divide: which factor is hidden; the answer is that factor (divide shows the other as the divisor). */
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
      /**
       * mul.6 (phase 2): pick the estimate first. value = factors[0] × factors[1] (each factor rounded to its highest
       * place); options: 3 distinct values, one is `value`. A wrong estimate is never a miss (gameplay §2.5).
       */
      estimate?: { value: number; factors: [number, number]; options: number[] };
    })
  | (MathSpecBase & {
      game: 'compare';
      left: Fraction;
      right: Fraction;
      /** Visual sides of an LTR row. */
      answer: 'left' | 'right' | 'equal';
      view: 'picture' | 'picture+symbols' | 'symbols';
      /**
       * pick (absent): tap the bigger side or "equal". sign (phase 2, cmp.7): tap `<` `=` `>` between the two
       * fractions; `>` ⇔ 'left', `<` ⇔ 'right', `=` ⇔ 'equal'. The row is an isolated LTR run (bidi, ADR-0056).
       */
      form?: 'pick' | 'sign';
      /** cmp.6 at guided/plain: the ½ line is drawn across both bars (compare to a half). */
      halfLine?: boolean;
    })
  | (MathSpecBase & {
      game: 'well';
      /**
       * '+' (absent, phase 1), '-' (fsub: draining the well) or 'convert' (fmix: improper → mixed, one operand:
       * `a` is the improper fraction, `b` is {n: 0, d: a.d} and `sum` equals `a`).
       */
      op?: '+' | '-' | 'convert';
      /** Same denominator. */
      a: Fraction;
      b: Fraction;
      /** Whole part of a mixed first operand (fadd.6, fsub.3): the operand is aWhole + a.n/a.d. Absent = 0. */
      aWhole?: number;
      /** fadd.4: read the picture (no symbols); the addends are fields too ('an', 'ad', 'bn', 'bd' in `fields`). */
      ask?: 'picture';
      /** The raw result (a ± b, as an improper fraction over d, unreduced; convert: a). Phase-1 name kept. */
      sum: Fraction;
      /** Answer form the level asks for. */
      form: 'fraction' | 'fraction-or-whole' | 'mixed';
      reduce: boolean;
      /** Canonical expected value in the asked form. */
      expected: MixedNumber;
      /** Boxes the child fills, in entry order (e.g. ['n','d'] or ['whole','n','d']; fadd.4 starts with 'an','ad','bn','bd'). */
      fields: WellField[];
    })
  // ───── phase 2 games (plan 2026-12-23 §A.2) ─────
  | (MathSpecBase & {
      /** cmp.8: tap 4 fractions from the smallest to the largest. */
      game: 'order';
      /** Display order (shuffled), all values distinct. */
      items: Fraction[];
      /** Indices into items, smallest first. */
      answer: number[];
    })
  | (MathSpecBase & {
      /** The multiplication-table challenge (crafting a row: skip counting with blanks; the final window). Untimed. */
      game: 'table';
      form: 'row' | 'window';
      rows: number[];
      cols: number[];
      blanks: [number, number][];
      /** answers[i] = blanks[i][0] × blanks[i][1]. */
      answers: number[];
      /** guided: 3 distinct options per blank (the answer included). */
      options?: number[][];
    })
  | (MathSpecBase & {
      /** rect.1–8: area and perimeter (fences outside, floor tiles inside). */
      game: 'rect';
      shape: 'rect' | 'square';
      /** Side lengths in units; w ≥ h; a square has w = h. */
      w: number;
      h: number;
      unit: UnitFamily;
      /** Drawn on a unit grid (rect.1–2): the child can count. */
      grid: boolean;
      /** Which side labels are printed: indices 0 top, 1 right, 2 bottom, 3 left. */
      labels: number[];
      /** Given quantities of reverse and "times" problems (rendered by the game's i18n sentence for `ask`). */
      given: { area?: number; perimeter?: number; side?: number; factor?: number };
      ask: 'area' | 'perimeter' | 'sides' | 'both' | 'reverse-square' | 'reverse-rect' | 'times';
      parts: MathPart[];
    })
  | (MathSpecBase & {
      /** poly.1–9: sides, vertices and diagonals (crystals and light beams). */
      game: 'poly';
      ask: 'count-name' | 'sides-relation' | 'is-diagonal' | 'no-diagonal' | 'diagonals-from' | 'rule' | 'split' | 'convex' | 'quad-name';
      /** The polygon, vertices in order, integer grid points (empty for 'rule' and 'no-diagonal'). */
      vertices: GridPoint[];
      /** is-diagonal: the segment shown. Endpoints are grid points or (side points) rational midpoints ×2 scaled. */
      segment?: { from: GridPoint; to: GridPoint; kind: SegmentKind };
      /** diagonals-from: the marked vertex. */
      marked?: number;
      /** sides-relation: the two highlighted sides (side i = vertex i → i + 1). */
      sides?: [number, number];
      /** no-diagonal: the 4 shapes. */
      shapes?: GridPoint[][];
      /** quad-name: only the two diagonals are drawn; marks shown at guided/plain. */
      diagonals?: { d1: [GridPoint, GridPoint]; d2: [GridPoint, GridPoint]; marks: boolean };
      /** rule: n (forward: how many diagonals from each vertex) or k (reverse: how many sides). */
      given?: { n?: number; k?: number };
      /** split: the two polygons to make (vertex counts). */
      split?: [number, number];
      parts: MathPart[];
    })
  | (MathSpecBase & {
      /** ops.1–5: order of operations (the merge machine). */
      game: 'ops';
      tokens: OpsToken[];
      nodes: OpsNode[];
      /** The root node id. */
      root: number;
      answer: number;
      /** step: tap the operation to do now, then type its value (guided, plain). final: type the answer (solo). */
      mode: 'step' | 'final';
    })
  | (MathSpecBase & {
      /** round.1–4: rounding on the hill line, and the product estimate. */
      game: 'round';
      n: number;
      /** One part per place, in this order (round.3: 10, 100, 1000, 10000). */
      places: (10 | 100 | 1000 | 10000)[];
      /** round.4: the product estimated. */
      product?: [number, number];
      parts: MathPart[];
    })
  | (MathSpecBase & {
      /** word.1–6: multi-step word problems (villager stories). */
      game: 'word';
      /** The story template (i18n text by template and variant; slots {n0} {n1} … and {name0} …). */
      story: { template: WordTemplate; variant: number; nums: number[]; names: number[] };
      /** The solution steps in order (for the plan tiles and the step boxes). */
      steps: { op: '+' | '-' | '×' | ':'; a: number; b: number; result: number }[];
      answer: number;
      unit: WordUnit;
      /** guided: an exercise tile, then the steps; plain: per step an operation tile and its number; solo: the answer. */
      parts: MathPart[];
    });

/** Well boxes: the result (whole, n, d) and, for the picture level fadd.4, the addends (an/ad, bn/bd). */
export type WellField = 'whole' | 'n' | 'd' | 'an' | 'ad' | 'bn' | 'bd';
/** W1 give-and-get … W6 two groups (math-phase2-pedagogy §3.5). */
export type WordTemplate = 'W1' | 'W2' | 'W3' | 'W4' | 'W5' | 'W6';

export type MathGameKind = MathExerciseSpec['game'];
export type ColumnSpec = Extract<MathExerciseSpec, { game: 'column' }>;
export type FactSpec = Extract<MathExerciseSpec, { game: 'fact' }>;
export type TowerSpec = Extract<MathExerciseSpec, { game: 'tower' }>;
export type CompareSpec = Extract<MathExerciseSpec, { game: 'compare' }>;
export type WellSpec = Extract<MathExerciseSpec, { game: 'well' }>;
export type OrderSpec = Extract<MathExerciseSpec, { game: 'order' }>;
export type TableSpec = Extract<MathExerciseSpec, { game: 'table' }>;
export type RectSpec = Extract<MathExerciseSpec, { game: 'rect' }>;
export type PolySpec = Extract<MathExerciseSpec, { game: 'poly' }>;
export type OpsSpec = Extract<MathExerciseSpec, { game: 'ops' }>;
export type RoundSpec = Extract<MathExerciseSpec, { game: 'round' }>;
export type WordSpec = Extract<MathExerciseSpec, { game: 'word' }>;
/** The parts-based games: one generic answer shape (MathAnswer `parts`) and MathRegistry.checkPart. */
export type PartsSpec = RectSpec | PolySpec | RoundSpec | WordSpec;
export type PartsGameKind = PartsSpec['game'];
/** The vertical games (digit-by-digit entry, MathRegistry.entries). */
export type VerticalSpec = ColumnSpec | TowerSpec;

/** Where a digit goes in a vertical game. */
export type CellRef =
  | { row: 'result'; col: number }
  | { row: 'floor'; floor: number; col: number }
  | { row: 'roof'; col: number }
  /** Phase 2: a missing operand digit (add.8, sub.8). */
  | { row: 'top' | 'bottom'; col: number }
  /** Phase 2: the i-th blank / part / slot of a table, order, ops or parts game. */
  | { row: 'part'; col: number };

/** One expected entry, in the order the child enters them (ones first; floors, then the roof). */
export interface EntryStep { cell: CellRef; digit: number; optional: boolean }

export type MathAnswer =
  /** Result row, ones first. */
  /** Result row, ones first. With ColumnSpec.blanks: the blank digits, in the blanks' order. */
  | { game: 'column'; digits: (number | null)[] }
  /** estimate: the picked estimate value (mul.6); never decides correctness. */
  | { game: 'tower'; floors: (number | null)[][]; roof: (number | null)[] | null; estimate?: number | null }
  | { game: 'fact'; value: number }
  | { game: 'compare'; choice: 'left' | 'right' | 'equal' }
  /** addends: fadd.4's picture fields. */
  | { game: 'well'; whole: number | null; n: number | null; d: number | null;
      addends?: { an: number | null; ad: number | null; bn: number | null; bd: number | null } }
  /** Indices into items, in the order tapped. */
  | { game: 'order'; order: number[] }
  /** One value per blank. */
  | { game: 'table'; values: (number | null)[] }
  /** Step mode: the nodes in the order resolved with the typed values; final: only `final`. */
  | { game: 'ops'; steps: { node: number; value: number | null }[]; final: number | null }
  | { game: PartsGameKind; parts: PartValue[] };

export type Misconception =
  | 'forgot-carry' | 'smaller-from-larger' | 'misaligned' | 'forgot-placeholder'
  | 'bigger-denominator-bigger' | 'added-denominators' | 'other'
  // phase 2 (math-phase2-pedagogy §2–§5); the feedback lines are in src/i18n/math/feedback.ts
  | 'wrong-operation' | 'zero-times' | 'zero-numerator' | 'reversed-order'
  | 'subtracted-denominators' | 'added-instead' | 'dropped-whole' | 'swapped-quotient-remainder' | 'counted-empty'
  | 'area-perimeter-swap' | 'half-perimeter' | 'doubled-side' | 'counted-border-squares' | 'stopped-at-side'
  | 'divided-area-by-4' | 'times-vs-more' | 'length-only'
  | 'named-by-look' | 'outside-not-diagonal' | 'side-is-diagonal' | 'not-vertex-is-diagonal' | 'curve-is-diagonal'
  | 'drew-side' | 'missed-outside' | 'counted-all-others' | 'excluded-one-neighbour' | 'counted-all' | 'subtracted-instead'
  | 'outside-cannot-split' | 'wrong-split' | 'rectangle-perpendicular'
  | 'left-to-right' | 'mul-before-div' | 'ignored-parentheses'
  | 'wrong-place' | 'truncated' | 'double-rounding' | 'not-zeroed'
  | 'one-step-only' | 'compared-unit-values' | 'missed-group'
  | 'skip-count-slip' | 'added';
export type NudgeReason = 'want-mixed' | 'want-reduced' | 'want-whole'
  /** Phase 2: a right number with the wrong unit; a mixed number whose fraction part is ≥ 1; a true but less precise name. */
  | 'want-unit' | 'want-proper' | 'want-precise';

/** The live check of one tapped operation in the ops step mode (MathRegistry.opsStep). */
export type OpsStepCheck = { valid: true; value: number } | { valid: false; misconception: Misconception };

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
  /** The read-aloud button was used (word problems, phase 2). False elsewhere. */
  replayed: boolean;
  /**
   * Phase 2: per-part results where one exercise covers several facts or parts (table: one per blank; parts games:
   * one per part). The table flow records each blank as a practice of its fact. Absent for the phase-1 games.
   */
  partResults?: boolean[];
}
