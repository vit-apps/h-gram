# Math island: ladders, answer formats and misconceptions (math-expert)

Status: written for M1 (2026-12-21). It is the source for `src/math/**` (M1, M2, M3), and the math rows the game-designer, screens-dev and hebrew-expert need.
Phase 2 (school-level questions from `input/`, new skills, the multiplication-table block): see `design/specs/math-phase2-pedagogy.md` (draft, 2026-12-23). Nothing in this file changes; phase-2 levels are appended.
Builds on: `design/specs/2026-12-21-math-island-design.md` (approved), `design/specs/math-island-gameplay.md` (biomes, rounds, timer), `design/plans/2026-12-21-math-island-plan.md` §A.4 (contract types).

The level ids and their order match gameplay §1 exactly, so no core or i18n table has to change. Code: `src/math/ladders.ts` holds one `LevelDef` per row below, and its `params` are the generator's only input besides the seed.

## 0. Principles

1. **Correctness first.** Every generator is constructive (it builds the exercise digit by digit to satisfy the level) and is property-tested over ≥ 2,000 seeds per level and step against an independent oracle (§9). A wrong answer key teaches a child a mistake.
2. **One new thing per level.** Each level changes one thing against the level before it: more digits, the first carry, several carries, a zero in the minuend, a second factor digit, a new fraction relation, a sum that passes 1.
3. **Start below grade.** `add.1` and `sub.1` are 2nd–3rd grade (2-digit with no regrouping). The ladder reaches the 4th-grade curriculum: addition and subtraction up to 100,000, a multi-digit number × a 2-digit number, comparing fractions, and adding fractions with the same denominator including mixed numbers.
4. **The step is help, not content.** `guided`, `plain` and `solo` show the same kind of exercise. Only the help and highlights change (gameplay §0, §2.4). One exception: `sub.4` at `guided` (§2).
5. **Determinism.** An exercise is a pure function of `(itemId, step, seed, variant)`. The RNG is `createRng(hashSeed(itemId + '|' + seed + '|' + (variant ?? '')))`. The step is left out of the RNG, so the same seed at a lower step gives the same numbers (a gentle second chance on a copy). The spec still records the step.
6. **Notation.** Numbers, columns, fractions and the compare row are laid out left to right, as in a Hebrew math notebook, inside the RTL screen. In a vertical exercise the ones column is on the right, and the child enters the result from the ones column. In code, column 0 is the ones column.

## 1. Hebrew terms (standard school terms; for every string the child or parent sees)

| Concept | Term | Example |
|---|---|---|
| addend / sum | מחובר / סכום | מחובר + מחובר = סכום |
| minuend / subtrahend / difference | מחוסר / מחסר / הפרש | מחוסר − מחסר = הפרש (the מחוסר is the number we subtract from) |
| factor / product | גורם / מכפלה | גורם × גורם = מכפלה |
| partial product (a tower floor) | מכפלה חלקית | |
| carry and borrow | המרה (both, as in the current curriculum; the older "פריטה" and "שארית" are not used) | חיבור עם המרה, חיסור עם המרה דרך אפס |
| place values | אחדות, עשרות, מאות, אלפים, עשרות אלפים | "מתחילים מהאחדות" |
| vertical | במאונך | חיבור במאונך |
| numerator / denominator | מונה / מכנה | |
| fraction, mixed number, whole | שבר, מספר מעורב (also שבר מעורב), שלם | 1 3/8 = שלם ועוד שלוש שמיניות |
| equivalent fractions | שברים שווים | 2/4 = 1/2 |
| reducing / extending | צמצום / הרחבה | not required in phase 1 (§6) |
| bigger / smaller / equal | גדול מ־ / קטן מ־ / שווה ל־ | |

The child-facing strings live in `src/i18n/math/*` (the screens-dev instances and hebrew-expert). The lines in §7 are the math expert's wording to start from. Never put a spaced math expression ("403 − 158") inside an RTL string, because it renders reversed: render math in an LTR row.

## 2. Vertical addition and subtraction (מכרה העמודות, `game: 'column'`)

Shape rules for every column level:
- The longer number (the מחובר with more digits, or the מחוסר) is always on top. Operands are `[top, bottom]`; the bottom number has the digit count `bottomDigits`, with a leading digit ≥ 1.
- `cols` has one cell per result column, ones first. For addition, `cols.length` = the digits of the sum (a carry into a new column adds a column whose `top` is 0 and `bottom` is null; the UI shows that top cell blank, because the column index ≥ the top operand's digit count). For subtraction, `cols.length` = the digits of the minuend.
- `regroupIn`: addition: the carry into this column (0 or 1). Subtraction: 1 if this column borrowed (המרה) from its left neighbour.
- `topAfter` (subtraction only, on every column): the top digit after regrouping, `top − lent + 10 × regroupIn`. Examples: 3 → 13 (borrowed); 5 → 4 (lent); 0 → 9 (borrow across a zero: lent and borrowed).
- `leadingOptional` (subtraction): the high result columns that are 0 in the difference. The child may leave them empty or write 0 (52 − 47 = 5; 100000 − 99999 = 1, with 5 optional columns). It is always 0 for addition.
- `digitsWritten` = `cols.length − leadingOptional`. `regroupings` = the number of carries or borrows. Both are game-designer inputs (expected time, drops).
- The difference is never 0, and the minuend is always ≥ the subtrahend.
- Every result is ≤ 100,000.

| Level | Biome | Top | Bottom | Regroupings | Other | Example |
|---|---|---|---|---|---|---|
| add.1 | quarry | 2 digits | 1–2 | 0 carries | | 34 + 25 |
| add.2 | quarry | 2 | 1–2 | exactly 1 (ones → tens) | sum ≤ 99 | 38 + 47 |
| add.3 | quarry | 3 | 2–3 | exactly 1 (from the ones or the tens) | sum ≤ 999 | 254 + 318 |
| add.4 | quarry | 3 | 2–3 | 2–3 | a carry into the thousands allowed in about 30% of items | 478 + 356, 865 + 579 = 1444 |
| add.5 | canyon | 4 | 3–4 | 1–4 | a carry into a fifth column allowed in about 30% of items | 4587 + 2836 |
| add.6 | valley | 5 | 3–5 | 2–5 | sum ≤ 100,000; about 3% are exactly 100,000 | 45876 + 37285, 62418 + 37582 |
| sub.1 | canyon | 2 | 1–2 | 0 borrows | | 58 − 23 |
| sub.2 | canyon | 2 | 1–2 | exactly 1 | | 52 − 37 |
| sub.3 | canyon | 3 | 2–3 | exactly 1 (in the ones or the tens) | the lender is never 0 | 562 − 238 |
| sub.4 | canyon | 3 | 2–3 | exactly 2 | `plain`/`solo`: the minuend's tens digit is 0 (borrow across zero). `guided`: no zero lends (432 − 157), so the double borrow is met before the zero | 403 − 158 |
| sub.5 | valley | 4 | 3–4 | 1–3 | zeros may lend (natural digits) | 5203 − 1847 |
| sub.6 | valley | 5 (or 100,000) | 3–5 | 2–5 | at least one zero lends, up to 4 (100000 − 99999 lends through four zeros); about 10% are a round minuend (10000, 20000, …, 100000) | 40025 − 12378, 100000 − 99999 |

Why only about 30% carry into a new column in add.4 and add.5: drawn uniformly, most carry patterns of size 2–3 include the top column, so about 79% of add.4 items (54% of add.5) would meet "several carries" and "a new column" at once. The generator draws the new column first with probability 0.3, then the carry count and pattern among the rest (measured over 4,000 seeds: 30% in add.4, 31% in add.5).

Why `sub.4` uses the step: the double borrow and the zero are two new things. The level's first two exercises are `guided`, so the child meets the double borrow with highlights, and the zero only from `plain` on. Boss fights are never easier than `plain`, so they always show the zero.

**Recovery** (golden apple, `variant: 'recovery'`): `genColumn` generates from the guided params of the level one below in the same skill, and the spec's step is `guided`. The first level of a skill has its own easier form: `add.1` → 2 digits + 1 digit, no carry; `sub.1` → 2 digits − 1 digit, no borrow. `itemId` stays the original item (progress is keyed by it). `mathRecoveryRef` (C3) only has to return `{ itemId, step: 'guided', seed, variant: 'recovery' }`.

**Generator** (`genColumn`): pick the regrouping count k uniformly from the feasible counts in the range, then a regrouping pattern (which columns carry or borrow, and for subtraction which minuend zeros lend) uniformly among the valid patterns, then the digit pair for each column uniformly among the pairs that produce exactly that pattern. Columns beyond the bottom number can only carry with a 9 on top, or borrow through a 0 on top. Edge cases (exactly 100,000; a round minuend) are mixed in at the given share. Every draw is re-validated against the level before it is returned. There is no rejection loop without a bound: after 60 invalid draws the generator throws, and the property tests (≥ 6,000 draws per level) show that this never happens for the shipped ladders.

**Entries** (`columnEntries`): the result row, ones first; high columns that are `leadingOptional` are `optional: true`.

**Checker** (`checkColumn`): the answer is the result row, ones first; `null` = empty.
- Correct: every required column matches. Optional leading columns may be empty or 0. Extra columns beyond `cols` may be empty or 0 (a leading 0 never hurts: `0123` = `123`).
- Wrong: `expected` is the result as a plain digit string (`'54321'`), `cells` lists the wrong or missing result cells (ones first), and `misconception` is the first that fits, in this order:
  1. `misaligned`: the bottom number is shorter, and the child's value equals the result with the bottom number aligned to the left (`top ± bottom × 10^(gap)`, compared on the visible columns).
  2. `smaller-from-larger` (subtraction): every wrong column holds |top − bottom| of the original digits, and at least one of them is a column that had to borrow. (52 − 37 → 25.)
  3. `forgot-carry`: addition: every wrong column holds the digit without the carry into it, and at least one of them had a carry (a missing carry column counts as 0). Subtraction: every wrong column is a lender that was not reduced (its digit is the right digit + 1), the "forgot to take away the ten I lent" error.
  4. `other`.

## 3. Multiplication facts (מסילת הקרונות, `game: 'fact'`)

**Where the parameters live (§3–§6).** The column levels (add, sub) are parameterised in `src/math/ladders.ts` (`LevelDef.params`, `guided`, `recovery`). Facts, the tower, comparison and the well were built in parallel (M2, M3), so each keeps its own table, keyed by level id: `TOWER_LEVELS` (tower.ts), `CMP_LEVEL_PARAMS` (compare.ts) and `FADD_LEVEL_PARAMS` (well.ts). Those tables are authoritative for the exact numbers. §3–§6 state the pedagogical intent, and the R1 review checks the tables against it. The registry passes every generator the item's own `LevelDef` and the ref unchanged. Each generator handles `variant: 'recovery'` itself: the level below at `guided`, and an easier form for a skill's first level.

- 44 fact items: the 36 facts 2 ≤ a ≤ b ≤ 9 (`f-3x7`), plus the 8 ×10 anchors `f-10x2` … `f-10x9`. a × b and b × a are one item. `factId(a, b)` puts the smaller factor first, and puts 10 first for the anchors. Any factor outside 2–10, or 10 × 10, is a `RangeError`.
- Groups: **A** = every fact with a 2 or a 5, plus the anchors (23 items). **B** = facts with a 3 or 4 that are not in A (11). **C** = facts with both factors in 6–9 (10).
- The display order of the two factors is random for each exercise, so both orders are practised.
- Steps: `fact-choose` (3 big tiles), `fact-type` (the keypad), `fact-missing` (`6 × ? = 42` on the keypad; `hidden` is the hidden factor, and the answer is unique because every factor is ≥ 2).
- `fact-choose` options: exactly 3 distinct positive numbers, one of them the product, in random order.
  - **±a distractor** ("one group too many or too few", a counting slip): product ± one of the displayed factors, for example 7 × 8 → 48 or 64.
  - **neighbour product** (a nearby table fact, the typical memory confusion: 7 × 8 = 56 vs 54 = 6 × 9): the product from the 2–10 table that is nearest in value to the answer, other than the answer and the first distractor, with random tie-breaks.
- Checker: `value === answer`. A leading 0 typed on the keypad is the same number. There is no misconception tag for facts.
- Recovery: always `fact-choose`.

## 4. Vertical multiplication (בניית המגדל, `game: 'tower'`)

| Level | Biome | Top factor (a) | Bottom factor (b) | Carries in the floors | Example |
|---|---|---|---|---|---|
| mul.1 | towers | 2 digits | 2–9 | 0–1 (uniform: about half without a carry) | 23 × 3, 47 × 6 |
| mul.2 | towers | 3–4 digits | 2–9 | 1–3 | 2347 × 6 |
| mul.3 | towers | 2 digits | 12–99, ones digit ≠ 0 | any | 47 × 36 |
| mul.4 | towers | 3 digits | 12–99, ones digit ≠ 0 | any | 358 × 47 (product ≤ 100,000, always true for 3 digits × 2) |

- Carries are counted inside one floor: a column j of `a` (not the leftmost) where `a_j × digit + carry-in ≥ 10`. The leftmost column's product is written in full, so that is not a carry.
- One floor per digit of b, ones digit first. The tens floor has `shift = 1`: a grey placeholder 0 in the ones column is pre-laid and is not an entry (`digitsWritten` leaves it out).
- `roof` = the sum of the floors (null for a 1-digit b).
- Entries: floor 0 from its ones column, then floor 1 (from its tens column), then the roof from the ones column.
- Checker misconceptions:
  - `forgot-placeholder`: the roof equals floor 0 + (a × tens digit) without the ×10 shift, i.e. the second partial product was added one column too far right.
  - `forgot-carry`: every wrong floor digit is that column's digit without its carry-in.
  - `other`.
- Recovery: `mul.1` → 2 digits × 2–5 with no carry.

## 5. Comparing fractions (מי גדול יותר?, `game: 'compare'`)

Proper fractions only (1 ≤ n < d). `left`/`right` are the visual sides of an LTR row, chosen at random. The answer is decided by cross-multiplication.

| Level | Biome | Relation | View | Denominators | Equal share | Example |
|---|---|---|---|---|---|---|
| cmp.1 | wells | same denominator | picture | 2, 3, 4, 5, 6, 8 | 0 (same d and equal means the same fraction) | 3/8 vs 5/8 |
| cmp.2 | wells | same numerator, different denominators | picture | 2–10 | 0 | 1/3 vs 1/5, 2/5 vs 2/7 |
| cmp.3 | wells | related denominators (one is 2, 3 or 4 times the other, the larger ≤ 12) | picture + symbols | | ≥ 20% (`2/4` vs `1/2`) | 3/4 vs 5/8 |
| cmp.4 | wells | a mix of all three | symbols only (the picture flips in after the answer) | ≤ 12 | ≥ 15% | 2/3 vs 4/6 |

- `cmp.2` is the level built against **"a bigger denominator means a bigger fraction"**: the larger denominator is always the smaller fraction.
- Recovery: `cmp.1` → same denominator with d ∈ {2, 3, 4}.
- Checker: the choice equals the answer. A wrong choice is tagged `bigger-denominator-bigger` when the child picked the fraction with the larger denominator and it isn't the bigger one (or the fractions are equal); otherwise `other`.

## 6. Adding fractions with the same denominator (מילוי הבאר, `game: 'well'`)

Both addends are proper fractions with the same denominator d ∈ {3, 4, 5, 6, 8, 10}. `sum` is the raw sum (a.n + b.n)/d, never reduced.

| Level | Biome | Sum | Form | Fields | Example |
|---|---|---|---|---|---|
| fadd.1 | wells | < 1 | `fraction` | n, d | 2/8 + 3/8 = 5/8 |
| fadd.2 | wells | ≤ 1, about 25% exactly 1 | `fraction-or-whole` | n, d | 3/8 + 5/8 = 8/8 = 1 |
| fadd.3 | wells | > 1 (always < 2) | `mixed` | whole, n, d | 5/8 + 6/8 = 11/8 = 1 3/8 |

- The child fills both the מונה and the מכנה, so **"adding the denominators"** (2/8 + 3/8 = 5/16) can show and be named.
- `reduce` is **false** on every phase-1 level: reducing (צמצום) is not a phase-1 goal. Any fraction with the right value is then correct (4/8 + 2/8: 6/8 or 3/4). `reduce: true` is supported by the checker for later levels: an unreduced right value → nudge `want-reduced`.
- `expected` (canonical): `fraction` → `{0, n, d}` of the raw sum; `fraction-or-whole` → the raw sum, or `{1, 0, d}` when the sum is exactly 1; `mixed` → `toMixed(sum)`.
- Checker:
  - `fraction-or-whole` with a sum of 1: 8/8, 1/1, or whole = 1 with the fraction empty are all correct.
  - `mixed`: 11/8 (the right value as a fraction greater than 1) → nudge `want-mixed`, no try used. 1 3/8 → correct.
  - `fraction` asked and the child writes a whole for a sum of exactly 1 → correct (cannot happen in `fadd.1`).
  - wrong value: `added-denominators` when n = a.n + b.n and d = 2d (or the value equals (a.n + b.n)/(2d)); otherwise `other`. `expected` is `'5/8'`, `'1'`, or `'1 3/8'`.
- Recovery: `fadd.1` → d ∈ {4, 5, 6}, sum < 1.

## 7. Feedback lines (draft for hebrew-expert and the game owners)

Shown under the revealed correct answer, at most one line. They are kind and short, and never say "wrong".

| Misconception or nudge | Line |
|---|---|
| `forgot-carry` (addition) | "לא לשכוח את ההמרה: 10 אחדות הן עשרת אחת, והיא עוברת לעמודה הבאה." |
| `forgot-carry` (subtraction: lent, not reduced) | "המרנו עשרת לעמודה הקודמת, אז בעמודה הזו נשאר אחד פחות." |
| `smaller-from-larger` | "בחיסור מחסרים את הספרה של המחסר מהספרה של המחוסר. אם הספרה למעלה קטנה יותר, עושים המרה מהעמודה השכנה." |
| `misaligned` | "אחדות מתחת לאחדות, עשרות מתחת לעשרות: מיישרים את המספרים מימין." |
| `forgot-placeholder` | "כשכופלים בספרת העשרות, שמים קודם 0 בעמודת האחדות." |
| `bigger-denominator-bigger` | "מכנה גדול יותר אומר שהשלם חולק ליותר חלקים, ולכן כל חלק קטן יותר." |
| `added-denominators` | "מחברים רק את המונים. המכנה נשאר אותו דבר, כי גודל החלקים לא משתנה." |
| nudge `want-mixed` | "כמעט! כתבו כמספר מעורב: כמה שלמים, ועוד כמה חלקים." |
| nudge `want-reduced` | "כמעט! אפשר לצמצם את השבר." |
| nudge `want-whole` | "כמעט! זה בדיוק שלם. כתבו את המספר השלם." |
| help in a column (gameplay §2.4) | the sub-sum in an LTR row ("7 + 8 = 15") plus "כותבים 5, ו-1 עובר לעשרות" |

## 8. Biomes (the catalog, `src/math/catalog.ts`)

| Biome | Order | Unlocks | Levels (in list order: the predecessor rule uses it) | Fact group | Blocks | Skin |
|---|---|---|---|---|---|---|
| quarry | 0 | canyon | add.1, add.2, add.3, add.4 | A | number-stone, terracotta | digit-miner |
| canyon | 1 | valley | sub.1, sub.2, sub.3, add.5, sub.4 | B | rock-band | canyon-ranger |
| valley | 2 | towers, wells | add.6, sub.5, sub.6 | C | rail | rail-rider |
| towers | 3 | – | mul.1, mul.2, mul.3, mul.4 | – | beam, slate | tower-builder |
| wells | 4 | – | cmp.1, fadd.1, cmp.2, fadd.2, cmp.3, cmp.4, fadd.3 | – | well-stone, water-glass | well-keeper |

- canyon puts `add.5` before `sub.4`, so the child gets a break from subtraction, and the hardest new idea (the zero) comes last.
- wells interleaves the two fraction games: `cmp.1` (same denominator) teaches exactly the parts that `fadd.1` adds.
- The item `order` is the position in the skill's list (add.1 = 0 … add.6 = 5), not in the biome list.

## 9. Oracle plan (tests never call the code under test to get the expected value)

| Generator | Oracle |
|---|---|
| column, addition | BigInt `a + b`; string-digit schoolbook addition; carry into column i+1 iff `a mod 10^(i+1) + b mod 10^(i+1) ≥ 10^(i+1)` |
| column, subtraction | BigInt `a − b`; string-digit schoolbook subtraction; column i borrows iff `a mod 10^(i+1) < b mod 10^(i+1)`; `topAfter_i = digit_i(a) − borrow_{i−1} + 10 × borrow_i`; across zero = a lending column whose digit is 0 |
| facts | `a * b` and an independently built 2–10 table |
| tower | BigInt `a × digit × 10^shift` per floor, the sum of the floors, `a * b` |
| compare | cross-multiplication with BigInt |
| well | `(a.n + b.n) / d` by cross-multiplication; mixed form by integer division |

Each property test runs ≥ 2,000 seeds per level and step (plus the recovery variant) and checks: the answer, the digit ranges, the regrouping count and kind, the cell data, `leadingOptional`, the level's limits, and determinism (the same ref → a deep-equal spec).

## 10. Phase 2: the registered levels and biomes (M-LADDER, 2026-12-23)

Source of the content: `design/specs/math-phase2-pedagogy.md` (what each level teaches, its checker, misconceptions and oracle). Source of the ids, biomes and unlock graph: plan `design/plans/2026-12-23-math2-spelling-advanced-plan.md` §0 and §A.6 (binding). This section records what `src/math/ladders.ts` and `src/math/catalog.ts` register. Sections 0–9 are unchanged.

**Append only.** Every phase-1 id keeps its `order`, its biome and its params byte for byte (`tests/unit/math/catalog-p2.test.ts` pins them from a hand-written table). New levels take the next free number in their skill, so orders continue the phase-1 numbering (`add.7` = 6, `mul.5` = 4, `cmp.5` = 4, `fadd.4` = 3). New skills start at 0. New levels go only at the end of a biome's list or into a new biome.

### 10.1 Level counts

| Skill | Phase 1 | Phase 2 (new ids) | Total | Game |
|---|---|---|---|---|
| add | add.1–6 | add.7, add.8 | 8 | column |
| sub | sub.1–6 | sub.7, sub.8 | 8 | column |
| mul | mul.1–4 | mul.5, mul.6 | 6 | tower |
| cmp | cmp.1–4 | cmp.5, cmp.6, cmp.7, cmp.8 | 8 | compare (cmp.8: order) |
| fadd | fadd.1–3 | fadd.4, fadd.5, fadd.6 | 6 | well |
| fsub | – | fsub.1, fsub.2 | 2 | well (`op '-'`) |
| fmix | – | fmix.1, fmix.2 | 2 | well (`op 'convert'`) |
| round | – | round.1–4 | 4 | round |
| rect | – | rect.1–8 | 8 | rect |
| poly | – | poly.1–9 | 9 | poly |
| ops | – | ops.1–5 | 5 | ops |
| word | – | word.1–6 | 6 | word |

72 level items (23 + 49) and 45 fact items. Deferred to phase 2b (plan §0 #17), so not registered: `cmp.9`, `fsub.3`, `rect.9`, `poly.10`. When they come, they take the next number, so `cmp.9`, `fsub.3`, `rect.9` and `poly.10` stay free for them.

### 10.2 Column params (the only phase-2 params that live in `ladders.ts`)

All other phase-2 params live with their generators, keyed by level id (`TOWER_LEVELS`, `CMP_LEVEL_PARAMS`, `FADD_LEVEL_PARAMS`, the fsub/fmix tables in `well.ts`, `ROUND_/RECT_/POLY_/OPS_/WORD_LEVEL_PARAMS`). `ColumnParams` gains two optional fields, so every phase-1 level is unchanged:
- `topRange?: Range`: the top number's value range, inclusive, inside its `topDigits`.
- `blanks?: { count: Range; rows: ('top' | 'bottom')[] }`: missing digits. `count` blanks in the operands, at most one per column, each in one of `rows`. The result row is shown filled, and the child enters only the blanks, ones first.

| Level | Biome | `ColumnParams` | What is new (one thing) | Example |
|---|---|---|---|---|
| add.7 | valley | `col('+', 5, [5, 5], [3, 5], { carryOut: true, maxResult: 199998 })` | the sum passes 100,000 (a carry into a sixth column) | 94,637 + 59,286 = 153,923 |
| sub.7 | valley | `col('-', 6, [4, 5], [2, 5], { topRange: [100001, 199999] })` | a 6-digit מחוסר above 100,000; zeros may lend | 130,097 − 48,539 = 81,558 |
| add.8 | valley | `col('+', 4, [3, 4], [1, 3], { maxResult: 9999, blanks: { count: [2, 3], rows: ['top', 'bottom'] } })` | missing digits in the מחוברים, the סכום given | 4□87 + 22□5 = 7112 → 4**8**87 + 22**2**5 |
| sub.8 | valley | `col('-', 4, [3, 4], [1, 3], { blanks: { count: [2, 3], rows: ['top', 'bottom'] } })` | missing digits in the מחוסר or the מחסר, the הפרש given | 5□32 − 17□6 = 3646 → 5**4**32 − 17**8**6 |

- `maxResult` is the addition cap only (as in phase 1). add.7 and sub.7 are the only levels above 100,000 (plan §0 #20, pending the user's Q1). The checker's 100,000 guard is M-COL's to widen.
- **Decision: add.8 and sub.8 use a 4-digit top with a 3–4-digit bottom**, because `topDigits` is one number and the pedagogy row says "3–4 digits". A 4-digit top keeps the level at the worksheet's level (the user's "too easy" complaint) and the 3-digit bottom keeps the 3-digit worksheet look (`4□7`) in the bottom row. Missing digits is the one new thing; the size drops from add.7's 5 digits, which is a deliberate step down while the new idea is met. This breaks the phase-1 test rule "digits never shrink along a skill" (`tests/unit/math/column.property.test.ts`), whose owner should exempt levels with `blanks`.
- **Correction to the pedagogy examples.** `4□7 + 2□5 = 712` and `6□2 − 2□8 = 384` (pedagogy §2.1) put both blanks in the **same** column, so they are not unique: 487 + 225 = 497 + 215 = 712, and 642 − 258 = 652 − 268 = 384. The rule "at most one blank per column" is what makes the filling unique (the proof in pedagogy §2.1 needs it), so these two must never be generated or shown. The examples in the table above follow the rule. M-COL's brute-force oracle (exactly one of the 10^k fillings) catches a violation.
- No phase-2 level has a `guided` override or its own `recovery` form. The golden apple plays the level below at guided (add.8 → add.7, sub.7 → sub.6), as in §2.

### 10.3 Biomes and the unlock graph

```
quarry → canyon → valley ─┬─ towers ── farm ─────┐
                          ├─ wells ─── falls      ├─ village (farm + temple)
                          └─ temple ──────────────┘
```

| Biome | Order | Unlocks | Requires | Levels (in list order: the predecessor rule uses it) | Fact group | Blocks | Skin |
|---|---|---|---|---|---|---|---|
| quarry | 0 | canyon | | add.1, add.2, add.3, add.4 | A | number-stone, terracotta | digit-miner |
| canyon | 1 | valley | | sub.1, sub.2, sub.3, add.5, sub.4 | B | rock-band | canyon-ranger |
| valley | 2 | towers, wells, **temple** | | add.6, sub.5, sub.6, **add.7, sub.7, add.8, sub.8** | C | rail | rail-rider |
| towers | 3 | **farm** | | mul.1, mul.2, mul.3, mul.4, **mul.5, round.1, round.2, round.3, mul.6, round.4** | – | beam, slate | tower-builder |
| wells | 4 | **falls** | | cmp.1, fadd.1, cmp.2, fadd.2, cmp.3, cmp.4, fadd.3 | – | well-stone, water-glass | well-keeper |
| falls | 5 | – | | fadd.4, fsub.1, cmp.5, fmix.1, fadd.5, fsub.2, cmp.6, fmix.2, fadd.6, cmp.7, cmp.8 | – | cascade-stone, water-glass | falls-diver |
| farm | 6 | – | | rect.1 … rect.8 | – | hay, fence | fence-builder |
| temple | 7 | – | | poly.1 … poly.9 | – | temple-stone, crystal | beam-keeper |
| village | 8 | – | farm, temple | ops.1, word.1, ops.2, word.2, ops.3, word.3, ops.4, word.4, ops.5, word.5, word.6 | – | market-stall | village-hero |

Why this order inside the new biomes (a teacher's view):
- **valley**: the two "bigger than 100,000" levels first, then missing digits. A missing digit is the same column reasoning run backwards ("what plus 5, with the carry, ends in 1?"), so it comes after the child is fluent forwards.
- **towers**: `mul.5` (a 0 in the tens of the first גורם) right after mul.4. Rounding comes next, from tens to the four-places table (round.1–3), so that `mul.6` (estimate, then build) can lean on it. `round.4` (estimate a product as its own task) closes the biome.
- **falls**: each fraction idea is met in a small, safe form before it is mixed: reading a picture (fadd.4), then subtracting (fsub.1), wholes and zero (cmp.5), then improper → mixed with a picture (fmix.1). Big denominators (fadd.5) come before ½ as a benchmark (cmp.6). The mixed + fraction sum (fadd.6) comes after improper → mixed, because it needs that conversion. The sign form (cmp.7) and ordering four fractions (cmp.8) close the biome, since they mix everything before them.
- **village**: the order of operations alternates with word problems. Each word problem uses only operations that the ops level before it has already taught. `word.1–6` are the templates W1, W2, W5, W3, W6, W4 (pedagogy §5), from the 2-step + / − story up to the story with a division.
- **Fight slots** (plan §A.6, C-RULES owns them): falls `fadd.4, fsub.1, cmp.6, fmix.2, fadd.6, cmp.8`; farm `rect.1, rect.2, rect.4, rect.6, rect.7, rect.8`; temple `poly.3, poly.4, poly.5, poly.7, poly.8, poly.9`; village `ops.1, word.1, ops.2, word.3, ops.4, word.5`. Every slot is a registered level of its biome (tested).
- Unlock rules: `unlocks` edges are as before ("beating this boss opens"). `village` is in no `unlocks` list. It has `requires: ['farm', 'temple']`, the "all of" rule that `winMathBoss` checks after every win. Every biome other than quarry is reached by exactly one edge, or (village) only by `requires` (tested). No new biome introduces a fact group: the facts are complete after valley.

### 10.4 The 10 × 10 fact

- `f-10x10` is a fact item in **group A** (plan §0 #9), with `a = b = 10`. `factId(10, 10)` returns it, and no longer throws. It is appended **last** in `factItems()`, so the first 44 items keep their phase-1 order.
- 45 facts: 36 (2 ≤ a ≤ b ≤ 9) + 9 anchors (10 × 2 … 10 × 10). Groups: A 24, B 11, C 10. Every unordered pair of 2..10 is exactly one item (tested by an independent enumeration).
- The ×1 row and column are not fact items. They are the table's free foundation (C-TABLE), with 19 cells.
