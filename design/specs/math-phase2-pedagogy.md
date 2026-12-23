# Math island, phase 2: school-level questions (math-expert)

Status: draft for review, 2026-12-23. Nothing here is built yet.
Why: the user says the current math is "too easy" and wants "normal questions" like the ones in the school worksheets in `input/`. The user also wants a special block: parts of the multiplication table that the child crafts into a full table (§5).
Builds on: `design/specs/2026-12-21-math-island-design.md` (phase 2 list in §2), `design/specs/math-ladders.md` (phase-1 ladders, terms, oracle plan), `design/specs/math-island-gameplay.md`, `src/core/math-types.ts`, and `src/math/*`.

Sources (all 31 pages read, as text and as rendered images):

| Tag | File in `input/` | Pages | Content |
|---|---|---|---|
| **TP** | `הכנה למבחן מתמטיקה - דצמבר (1).pdf` | 11 | The 4th-grade December test prep: vertical +/−, rounding, order of operations, vertical ×, 8 word problems, fraction +/−, compare, improper → mixed, area and perimeter, diagonals |
| **FR** | `חוברת לתרגול השוואה וחיבור שברים - לינוי בראמלי 2.pdf` | 6 | Ordering fractions, comparing with the same denominator or the same numerator, same-denominator addition |
| **AP1** | `דף עבודה שטח והיקף של מלבנים.pdf` | 1 | Area and perimeter from side labels, "not to scale", 4 units |
| **AP2** | `תרגול שטח והיקף - ריבוע ומלבן.pdf` | 2 | Area by counting squares, missing sides, a "times as long" multiple-choice question, joining two rectangles |
| **DS** | `דף עבודה דו צדדי - אלכסונים וצלעות.pdf` | 2 | Diagonal or not (with reasons), the polygon with no diagonal, opposite and adjacent sides |
| **MS** | `אלכסונים של מצולע - דף עבודה משבילים.pdf` | 2 | Diagonal or not, split a hexagon into a triangle and a pentagon, name a quadrilateral from its diagonals |
| **TB** | `עמודים 30-36 אלכסונים.pdf` | 7 | Textbook unit "אלכסונים של מצולע": definition, diagonals outside a concave polygon, convex polygon, "from each vertex, n − 3" |

Principles (unchanged from phase 1, `math-ladders.md` §0): correctness first, with every generator constructive and property-tested against an independent oracle; one new thing per level; determinism from `(itemId, step, seed, variant)`; math always in an LTR row inside the RTL screen. New rules for phase 2:

- **IDs only append.** A new level gets the next free number (`add.7`, `cmp.5`, …). Existing ids, their params and their `order` never change, so saved progress stays valid. New levels go at the end of a biome's list or into a new biome, never before a level a child may already have mastered.
- **A right value is never marked wrong.** A right value in the wrong form is a nudge (no try used), as in phase 1. Phase 2 adds three such cases: a less specific shape name, a missing or wrong unit, and a mixed number whose fraction part is ≥ 1.
- **No coincidences.** If the correct answer equals a misconception's value, the misconception can't be named, and the item teaches nothing. Every generator rejects those items (bounded retries, as in phase 1). The known collision families are listed for each skill.
- **No other game's names.** TP's word problem 5 uses "קלפי פוקימון". The game uses "קלפי אספנות".

---

## 1. Catalogue of question types in the worksheets

The "Game today" column says whether the current game already asks this type, at the same difficulty.

### 1.1 Numbers and operations

| # | Type | Source | Real example (quoted) | Answer | Game today |
|---|---|---|---|---|---|
| N1 | Vertical +/−, mixed signs on one page | TP p2 "פתרו את התרגילים הבאים (שימו לב לסימן החשבוני)" | `65,482 + 27,953`; `75,909 + 63,616`; `94,637 + 59,286`; `27,935 + 87,428`; `58,270 − 19,536`; `75,427 − 48,139`; `86,678 − 42,936`; `130,097 − 48,539` | 93,435; **139,525; 153,923; 115,363**; 38,734; 27,288; 43,742; 81,558 | Partly. add.6/sub.6 stop at 100,000 [USER phase-1 cap], and 3 of the 4 sums and one minuend go above it. Signs are never mixed in one round. |
| N2 | Rounding in a table (עשרות / מאות / אלפים / רבבות שלמות) | TP p2 "עגלו את המספרים לפי הכותרות בטבלה" | 48,278; 52,637; 36,425; 69,794; 51,396; 72,863; 9,257; 87,192 | e.g. 69,794 → 69,790 / 69,800 / 70,000 / 70,000; 9,257 → 9,260 / 9,300 / 9,000 / 10,000 | No |
| N3 | Order of operations, written step by step, underlining the current operation | TP p3 "פתרו… תוך העתקת שלבי הפתרון. בכל שלב סמנו בקו תחתון מה הפעולה שאתם פותרים" | Worked example `36 : 6 + 20 × 3 − 2 = 6 + 20 × 3 − 2 = 6 + 60 − 2 = 64`; `80 − 5 × 6 + (18 : 3)`; `10 + (58 − 18) : 5 × 2`; `24 : 3 × 2 + 21 : 7`; `48 − 18 : 3 × 4 : 1` | 56; 26; 19; 24 (all 11 checked) | No |
| N4 | Vertical ×, 3 digits × 2 digits, with an estimate first | TP p4 "בצעו אומדן לגבי המכפלה הצפויה… לאחר מכן פתרו" | Worked example `676 × 83`: floors 2028 and 54080, product 56108, estimate `700 × 80 = 56,000`; then `476 × 83`, `783 × 48`, `392 × 74`, `928 × 27`, `509 × 62`, `462 × 34`, `854 × 93`, `339 × 75` | 39,508; 37,584; 29,008; 25,056; 31,558; 15,708; 79,422; 25,425 | The tower (mul.4) has 3 × 2 digits. The estimate does not exist, and a zero inside the factor (509) is not targeted. |
| N5 | Multi-step word problems ("תרגיל/ים:" and "תשובה:") | TP p5–6 | (5) "לשרון יש אוסף קלפי פוקימון המכיל 2,265 קלפים. שרון נתן לחברו 879 מקלפיו… אח… לתת לשרון את 687 הקלפים… כמה… יש כעת?" (6) "בפרדס יש 84 שורות של עצי תפוז. בכל שורה 23 עצים." (8) "476 כרטיסים במחיר של 89 ₪" (9) "ארון במחיר 3,460 ₪… מיטה שמחירה היה 628 ₪ פחות ממחיר הארון. א. מה מחיר המיטה? ב. כמה שילמה עבור כל הקנייה?" (10) "אמא נסעה לעבודה 5 פעמים, מרחק נסיעה של 58 ק"מ. אבא… 4 פעמים… 73 ק"מ. מי נסע מרחק רב יותר?" (11) "2,800 תרגילים… בכל עמוד 40 תרגילים… כמה עמודים?" (12) "6 ילדים ו-5 נכדים… לכל אחד מהילדים 24 ספרים, ולכל אחד מהנכדים 17 ספרים" | 2,073; 1,932; 42,364 ₪; 2,832 ₪ and 6,292 ₪; אבא (292 vs 290); 70; 229 | No |

### 1.2 Fractions

| # | Type | Source | Real example | Answer | Game today |
|---|---|---|---|---|---|
| F1 | Order 4 fractions from smallest to largest (boxes with → arrows) | FR p2 "סדרו את השברים לפי הגודל, החל מהשבר הקטן ביותר" | Same denominator: `2/5 1/5 4/5 3/5`, `3/10 5/10 8/10 1/10`. Unit fractions ("שימו ♡ למכנה"): `1/8 1/5 1/4 1/6`, `1/8 1/5 1/10 1/2` | `1/5 → 2/5 → 3/5 → 4/5`; `1/10 → 1/8 → 1/5 → 1/2` | No |
| F2 | Compare, same denominator, with `> = <` | FR p3 | `1/4 ○ 2/4`, `8/8 ○ 1/8`; "אתגר": `3/3 ○ 4/4`, `1/1 ○ 2/4` | `<`, `>`, `=`, `>` | cmp.1, but only proper fractions, and the child taps the bigger fraction instead of writing a sign |
| F3 | Compare, same numerator | FR p4 | `1/4 ○ 1/3`, `2/2 ○ 2/6`, `5/10 ○ 5/5`, `2/11 ○ 2/12`; "אתגר": `8/8 ○ 5/5`, `2/3 ○ 3/2` | `<`, `>`, `<`, `>`, `=`, `<` | cmp.2, only proper fractions and d ≤ 10 |
| F4 | Compare, mixed relations, with "compare to a half" | TP p8 "תזכורת: בדקו האם המכנה זהה, בדקו האם המונה זהה. במידה ושניהם שונים – ניתן להכריע בעזרת השוואה לחצי" | `3/8 ○ 7/10`, `2/3 ○ 3/8`, `6/9 ○ 3/8`, `5/9 ○ 2/6`, `1/2 ○ 5/7`, `4/10 ○ 3/5`, `0/4 ○ 0/8`, `1/1 ○ 8/9`, `7/7 ○ 4/4`, `1/2 ○ 4/8` | `<`, `>`, `>`, `>`, `<`, `<`, `=`, `>`, `=`, `=` | No benchmark-½ level, no 0/d, no n = d |
| F5 | Add, same denominator, larger denominators | FR p5 | `13/50 + 17/50`, `3/36 + 9/36`, `4/42 + 3/42`, `11/17 + 4/17`, `9/21 + 8/21`, `6/15 + 4/15` | 30/50; 12/36; 7/42; 15/17; 17/21; 10/15 | fadd.1, but d ≤ 10 |
| F6 | Read the picture, write the exercise, add | FR p6 "בטאו, כתבו את השברים ופתרו את התרגילים" (items 3–4 show only shaded bars) | 1 of 3 shaded + 2 of 3 shaded | 1/3 + 2/3 = 3/3 | No (the well shows the symbols) |
| F7 | Mixed number + fraction; sum above 1 | FR p6 items 7–8 | `1 1/4 + 2/4`; `3/4 + 3/4` | 1 3/4; 6/4 = 1 2/4 | fadd.3 has fraction + fraction > 1, but no mixed addend |
| F8 | Subtract, same denominator, including a whole as d/d | TP p7 (14) | `7/9 − 2/9`, `3/4 − 2/4`, `7/8 − 6/8`, `6/6 − 1/6`, `8/9 − 5/9` | 5/9; 1/4; 1/8; 5/6; 3/9 | No |
| F9 | Improper fraction → mixed number | TP p8 (16) "המירו את השברים הגדולים מ-1 למספרים מעורבים" | `15/4`, `23/6`, `11/2`, `24/7`, `10/3`, `12/9`, `16/6`, `19/8`, `10/7`, `19/5`, `23/4`, `8/5`, `7/2`, `18/7`, `9/4` | 3 3/4; 3 5/6; 5 1/2; 3 3/7; 3 1/3; 1 3/9; 2 4/6; 2 3/8; 1 3/7; 3 4/5; 5 3/4; 1 3/5; 3 1/2; 2 4/7; 2 1/4 | Only as the output of fadd.3, and the whole is always 1 |

"Fractions of a quantity" (e.g. 3/4 of 20) does not appear in any of the 7 files, so it is left out of phase 2.

### 1.3 Geometry

| # | Type | Source | Real example | Answer | Game today |
|---|---|---|---|---|---|
| G1 | Area and perimeter of a rectangle or square from side labels | AP1 ("הם לא בקנה מידה. זכרו – השטח בפנים וההיקף בחוץ"), TP p9 (1), AP2 (3) | 6 ס"מ × 2 ס"מ; 5 מ"מ × 3 מ"מ; 9 מ × 5 מ; square 6 ס"מ; 8 ק"מ × 5 ק"מ; with "תרגיל:" lines | 12 סמ"ר / 16 ס"מ; …; 40 קמ"ר / 26 ק"מ | No |
| G2 | Area by counting squares; "which two rectangles have the same area?" | AP2 (1), a 1 ס"מ grid | 5 rectangles on the grid | Two of them, plus their area in סמ"ר | No |
| G3 | Fill in the missing side lengths | AP2 (3א) | Rectangle 8 × 3 (two labels), square 5 (one label) | 8, 3; 5, 5, 5 | No |
| G4 | Reverse problem for a square | TP p9 (2)–(5) "היקף של ריבוע הוא 28 ס"מ. מהו שטחו? (רמז: חשבו קודם מה אורך של צלע אחת)"; "שטח של ריבוע הוא 36 סמ"ר. מה היקפו?"; "שטח בריכה ריבועית הוא 81 מ"ר. כמה מטרים של גדר…?" | 28 → 7 → 49; 36 → 6 → 24; 81 → 9 → 36 | No |
| G5 | "Times as long", multiple choice | AP2 (4) "רוחב המלבן 10 ס"מ. אורכו של המלבן גדול פי 3 מרוחבו. מה שטח המלבן? א. 30 ב. 13 ג. 300 ד. 26 סמ"ר" ("שימו לב, קראו היטב!") | | 300. The distractors are the length only (30), 10 + 3 (13), and the perimeter of a 10 × 3 rectangle (26). | No |
| G6 | Join two rectangles: is the new area the sum of the areas? | AP2 (2ב) "אתגר (רשות)": 5 × 4 and 8 × 4 | | Yes for the area (20 + 32 = 52 = 13 × 4). The perimeter is **not** additive (34 ≠ 18 + 24). | No |
| G7 | Definition of a diagonal (fill the blanks) | DS p2, TP p11 "אלכסון הוא קטע המחבר שני ____ שאינם ____ זה לזה"; TB p30 "קטע המחבר שני קדקודים במצולע שאינם על אותה צלע נקרא אלכסון" | | קדקודים; סמוכים | No |
| G8 | Diagonal or not, and why | DS p2, MS p1, TP p11, TB p31–32 | A side drawn bold; a height in a triangle (to the middle of a side); a curved or wavy line between two vertices; a line from a side to a side; a diagonal that lies outside a concave polygon | Not a diagonal: "זו צלע", "לא מחבר שני קדקודים", "זה לא קטע ישר". The outside one **is** a diagonal (TB p32: "אלכסון של מצולע לא תמיד נמצא כולו בתוך המצולע") | No |
| G9 | Which polygon can't have a diagonal? | DS p1 (2), TP p10 (8) | Among 4 shapes, one is a triangle (it can look strange: a sharp, thin triangle) | The triangle: "every two vertices are on the same side" | No |
| G10 | Draw all diagonals from the marked vertex; how many? Write the exercise | DS p2 (3), TP p11 (12), TB p34–35 | Pentagon, concave hexagon, quadrilateral (concave and convex) | n − 3 (TB p36: "מספר האלכסונים היוצאים מכל קדקוד במצולע קטן ב-3 ממספר הקדקודים") | No |
| G11 | Table: polygon name, vertices, diagonals from each vertex; generalisation | TB p36 (12) and "דיון": משולש … משובע; "במצולע בעל 20 צלעות?"; "חידה: כמה צלעות יש במצולע שמכל קדקוד שלו יוצאים 11 אלכסונים?" | | 0, 1, 2, 3, 4; 17; 14 | No |
| G12 | Split a hexagon into a triangle and a pentagon with one diagonal | MS p2 (2), TP p10 (9) | Convex hexagon, L shape, chevron, irregular concave hexagon | A diagonal that skips exactly one vertex and lies inside | No |
| G13 | Name the quadrilateral from its diagonals | MS p2 (3), 5 drawings of diagonals only, with letter boxes | Equal, perpendicular, bisecting → ריבוע; bisecting only → מקבילית; perpendicular and bisecting → מעוין; equal and bisecting → מלבן; perpendicular, one bisects the other → דלתון | (the self-check spells במדבר) | No |
| G14 | Opposite and adjacent sides | DS p1 (3)–(4) "הקיפו את המרובע בו הצלעות המודגשות הן צלעות נגדיות"; "הדגישו זוג אחד בלבד של צלעות סמוכות" (also in pentagons) | | Opposite: no shared vertex; adjacent: a shared vertex | No |
| G15 | Convex polygon (מצולע קמור) | TB p33 "מצולע שכל האלכסונים שלו נמצאים בתוכו נקרא מצולע קמור" | "Is there a diagonal that lies fully or partly outside?" | yes/no | No |

### 1.4 Why the game feels "too easy" (the gap in one paragraph)

The test-prep level is the **top** of every phase-1 ladder (add.6, sub.6, mul.4, cmp.4, fadd.3) and goes further: sums and minuends above 100,000, mixed signs on one page, an estimate before ×, 3–4 operations with parentheses, 2-step word problems, denominators up to 50, subtraction and conversion of fractions, and a whole geometry unit. Phase 1 starts at 2nd–3rd grade and adds one thing at a time, so a child at grade level spends many rounds below the test. Phase 2 has two parts: (a) **more ladder on top** (§2, §3, §4), and (b) a way to **skip ahead** (request R-GD1 in §9: a 3-exercise jump challenge at each biome entrance).

---

## 2. Existing skills: harder levels and new formats

### 2.1 Vertical addition and subtraction (מכרה העמודות)

| Level | Top | Bottom | Regroupings | Other | Example (from TP) |
|---|---|---|---|---|---|
| add.7 | 5 digits | 5 digits | 3–5 | `carryOut: true`, `maxResult: 199998`; about 60% of sums ≥ 100,000 | 94,637 + 59,286 = 153,923 |
| sub.7 | 6 digits, 100,001–199,999 | 4–5 digits | 2–5 | the difference is 5 digits in about 70% (`leadingOptional` 1); zeros may lend | 130,097 − 48,539 = 81,558 |
| add.8 | 3–4 digits | 3–4 digits | 1–3 | **missing digits**: 2–3 blanks in the operands, at most one blank per column | `4□7 + 2□5 = 712` → 4**8**7 + 2**2**5 |
| sub.8 | 3–4 digits | 3–4 digits | 1–3 | missing digits, as add.8 | `6□2 − 2□8 = 384` → 6**4**2 − 2**5**8 |

- **add.7 and sub.7 go above the [USER] cap of 100,000.** The school test does this (§1.1 N1). **Open question Q1 for the user:** lift the cap to 200,000 for these two levels only? If not, they are left out, and add.6/sub.6 stay at the top.
- Params (`ColumnParams`, `src/math/ladders.ts`): `add.7 = col('+', 5, [5, 5], [3, 5], { carryOut: true, maxResult: 199998 })`; `sub.7 = col('-', 6, [4, 5], [2, 5], { topRange: [100001, 199999] })`. The new field `topRange` is needed because a 6-digit top limited to below 200,000 is not "any 6-digit". The `edge` shares are not used.
- **Missing digit (add.8, sub.8)**: new params `{ blanks: [2, 3], blankRows: ['top', 'bottom'] }`. Blank columns are chosen without repetition. A blank in the leading column is allowed only if its value is ≥ 1 (it always is, since the exercise is real). **Uniqueness proof**: in column i the carry-in c_i is known from the columns before it, the known digit k and the result digit r are known, and the blank x must satisfy `(x + k + c_i) mod 10 = r` (subtraction: `(x − k − b_i) mod 10 = r`, or `(k − x − b_i) mod 10 = r` for a blank in the subtrahend). That has exactly one solution in 0–9, and it fixes the carry or borrow out of the column, so by induction the whole filling is unique. The test oracle brute-forces all 10^k fillings (k ≤ 3) and asserts exactly one solution.
  - Spec: `ColumnSpec` gets `blanks?: { row: 'top' | 'bottom'; col: number }[]`. When blanks are present, the result row is pre-filled and the entries are the blanks, from the ones column.
  - Misconception: `forgot-carry` when a blank is off by exactly the carry into its column (`4□7 + 2□5 = 712` → the child writes 9 instead of 8 for the top tens).
- **Sign attention (all column levels ≥ add.5 and sub.5)**: a round-planning rule, not a level. At `solo`, a round may hold both + and − items in random order, and the sign is not colour-coded (TP: "שימו לב לסימן החשבוני"). New misconception `wrong-operation`: the child's row equals the result of the *other* operation on the same operands (checked first, before `misaligned`). Collision: none, since a + b ≠ a − b for b ≥ 1.
- **Thousands separator**: in TP every number ≥ 1,000 has a comma (65,482). Word problems and prompts show it. In the column game, the comma is a thin mark between the thousands and hundreds columns, never a cell. The keypad has no comma, and an answer is never checked for one.

### 2.2 Multiplication facts (מסילת הקרונות)

- **New form `fact-divide`**: `42 : 6 = ?` (the answer is the other factor). Division facts are needed for order of operations (`36 : 6`, `54 : 6`, `18 : 3`) and for the word problems. Israeli notation: **`:` for division and `×` for multiplication** (TP writes "x"; the game uses ×). It reuses the fact item, because a × b, b × a, ab : a and ab : b are one fact family, and progress stays per fact.
  - Display: `product : shown = ?`, where `shown` is one of the two factors at random. The answer is unique because every factor is ≥ 2.
  - `choose` options for division: the answer, answer ± 1 (the one that is ≥ 1 and not the divisor), and the divisor itself ("I wrote the number I saw"). If two options coincide (e.g. 4 : 2 = 2), take answer + 2. All 3 are distinct and positive.
  - Proposed place in the fact ladder: after `fact-missing`. This changes `FACT_LADDER` (contract, R-L2).
- The table-piece exercises (`row` and `window`) are in §5.

### 2.3 Vertical multiplication (בניית המגדל)

| Level | a | b | Other | Example |
|---|---|---|---|---|
| mul.5 | 3 digits, **tens digit 0** (`509`) | 12–99, ones digit ≠ 0 | at least one floor carries into the zero column | 509 × 62 = 31,558 |
| mul.6 | 3 digits | 12–99, ones digit ≠ 0 | **estimate first**: pick the estimate from 3 tiles, then build the tower | 676 × 83, estimate 700 × 80 = 56,000 |

- Params: `TOWER_LEVELS['mul.5'] = { aDigits: [3, 3], bDigits: 2, bRange: [12, 99], carries: null, maxProduct: 100000, aZeroTens: true, zeroColumnCarry: true }`; `mul.6 = { …mul.4, estimate: true }`. A 3-digit × 2-digit product is at most 999 × 99 = 98,901, so it is always ≤ 100,000.
- **mul.5 misconception `zero-times`** ("0 × n = n"): a floor digit in the zero column equals `(n + carry-in) mod 10` instead of `carry-in mod 10`, with the carries after it propagated. Example: 509 × 6 → 9 × 6 = 54, write 4, carry 5. Then 0 × 6 + 5 = 5, but a child who treats 0 × 6 as 6 writes 1 and carries 1, then 5 × 6 + 1 = 31 → 3,114 instead of 3,054. Treating 0 × d as d is the same as treating the zero digit as a 1, so the checker recomputes the floor as `a' × d`, where a' is a with its tens digit 0 replaced by 1 (519 × 6 = 3,114), and tags it if equal. Collision: none, because a' × d − a × d = 10d ≠ 0 (d ≥ 1: b's ones digit ≠ 0, and the tens digit of b is ≥ 1).
- **mul.6 estimate (אומדן) rule** (TP worked example): round **each factor to its highest place value** (one non-zero digit, half up), then multiply: 676 → 700, 83 → 80 → 56,000. Edge: 950 → 1,000. Tiles:
  1. the correct estimate (56,000)
  2. a zero dropped (5,600)
  3. both factors truncated (600 × 80 = 48,000). If truncation gives the same value (e.g. 612 × 41), use a zero added (560,000).
  All 3 are distinct. The spec gets `estimate: { value, factors: [700, 80], options: number[] }`. After the tower, the UI can show "56,108 קרוב ל־56,000 ✔" (an estimate is a check, not a grade).
- Recovery is unchanged (the level below at `guided`).

### 2.4 Comparing fractions (מי גדול יותר?)

| Level | Relation | Form | Range | Equal share | Example (from FR, TP) |
|---|---|---|---|---|---|
| cmp.5 | wholes and zero: n = d (3/3, 1/1) or n = 0 (0/4) on one or both sides, against proper fractions; same d or same n | pick (symbols) | d ≤ 12 | 25% (`7/7 = 4/4`, `0/4 = 0/8`) | `8/8 ○ 1/8`, `1/1 ○ 2/4`, `5/10 ○ 5/5` |
| cmp.6 | **compare to ½**: unrelated denominators (neither divides the other, n's differ), one fraction < ½ and the other > ½, or one side exactly 1/2 | pick (symbols, then a ½ line flips in) | d ≤ 12 | 0 | `3/8 ○ 7/10`, `6/9 ○ 3/8`, `1/2 ○ 5/7`, `5/9 ○ 2/6` |
| cmp.7 | the mix of cmp.1–6, as in TP (15) | **sign**: `<` `=` `>` | d ≤ 12 | 15% | all TP pairs |
| cmp.8 | **order 4 fractions**, smallest → largest (FR p2) | order | sets: same d (d ≤ 10), unit fractions (d 2–10), same n | 0 (all distinct) | `1/8 1/5 1/4 1/6` → `1/8 → 1/6 → 1/5 → 1/4` |
| cmp.9 | improper and mixed (FR "אתגר" `2/3 ○ 3/2`): one side improper or mixed, values < 4 | sign | d ≤ 10 | 20% (`5/4 = 1 1/4`) | `3/2 ○ 2/3`, `1 2/5 ○ 8/5` |

- Params (extend `CompareLevelParams`): `form: 'pick' | 'sign' | 'order'`; `allowWhole: boolean`, `allowZero: boolean`, `benchmarkHalf: boolean`, `orderSets?: ('same-d' | 'unit' | 'same-n')[]`, `improper: boolean`.
  - cmp.6 trap share 50%: the fraction below ½ has both a bigger numerator and a bigger denominator (3/8 vs 2/3), so "bigger numbers win" fails half the time.
  - cmp.5: never 0/d vs n/d with n ≥ 1 more than 30% of the time (too easy).
- **Sign form, a bidi warning (screens-dev, critical)**: `<` and `>` are *Bidi_Mirrored* characters. In an RTL run they are drawn mirrored, so `5/8 < 5/6` would look like `5/8 > 5/6`. The row must be an isolated LTR run (`dir="ltr"` plus `unicode-bidi: isolate`), and an e2e test must check the glyph order. Mapping: `>` ⇔ answer `left` (the left fraction is bigger), `<` ⇔ `right`, `=` ⇔ `equal`. `MathAnswer` is unchanged; the UI maps the sign tile to a choice.
- **Order form**: `game: 'order'` (a new spec variant, R-L1): `{ items: Fraction[4] (display order, shuffled), answer: number[] (indices, smallest first) }`, with LTR slots and arrows → as in FR. Checker: exact sequence. Misconceptions:
  - `bigger-denominator-bigger`: unit fractions sorted by increasing denominator (exactly reversed).
  - `reversed-order`: any other exact reverse (largest first).
  - otherwise `other`, with `cells` = the wrong slots.
  - Collision: none (4 distinct values).
- **Checker tags (cmp.5–9)**: the existing `bigger-denominator-bigger` covers `8/8 ○ 5/5` (picked 8/8). New `zero-numerator` when the child said 0/4 ≠ 0/8. The sign form has no separate "reversed sign" tag, because a reversed sign can't be told apart from a wrong comparison. The feedback line explains both (§7).
- cmp.9 needs `left`/`right` as `MixedNumber` (contract, R-L1). The oracle is still BigInt cross-multiplication on `whole × d + n`.

### 2.5 Adding fractions (מילוי הבאר), plus subtraction and conversion

| Level | Form | Range | Fields | Example |
|---|---|---|---|---|
| fadd.4 | **read the picture**: two shaded bars, no symbols; write both addends and the sum | d 2–8, sum ≤ 1 | a.n, a.d, b.n, b.d, then n, d | FR p6: ▣□□ + ▣▣□ → 1/3 + 2/3 = 3/3 |
| fadd.5 | big denominators, symbols only (no picture for d > 12) | d ∈ 11–50, with FR's 12, 15, 17, 21, 36, 42, 50 at 50%; sum < 1 | n, d | 13/50 + 17/50 = 30/50 |
| fadd.6 | **mixed + fraction** | whole 1–3, d 3–10; 40% cross into the next whole | whole, n, d | 1 1/4 + 2/4 = 1 3/4; 1 3/4 + 2/4 = 2 1/4 |
| fsub.1 | a/d − b/d, both proper, a > b | d 3–10 | n, d | 7/9 − 2/9 = 5/9 |
| fsub.2 | whole − fraction: d/d − b/d (50%) and `1 − b/d` (50%) | d 3–10 | n, d | 6/6 − 1/6 = 5/6; 1 − 3/8 = 5/8 |
| fsub.3 | mixed − fraction, no regrouping (fraction part of the minuend ≥ the subtrahend) | whole 1–3, d 3–10 | whole, n, d | 2 3/5 − 1/5 = 2 2/5 |
| fmix.1 | improper → mixed, with a picture (full bars become wholes) | d 2–5, value 1–3 | whole, n, d | 7/2 = 3 1/2 |
| fmix.2 | improper → mixed, symbols; 10% are whole (12/4 = 3) | d 2–10, value < 6 | whole, n, d | 23/6 = 3 5/6; 12/9 = 1 3/9 |

- A difference is never 0 (as in phase 1). `reduce: false` on every level: 12/9 → `1 3/9` and `1 1/3` are both correct.
- `WellSpec` gets `op: '+' | '-'`, `a`, `b` as `MixedNumber`, and for fadd.4 `ask: 'picture'` (the addends are fields too). fmix is a one-operand well: `game: 'convert'` or `WellSpec` with `b: null` (lead's choice, R-L1).
- **Checker, new nudges and tags**:
  - `want-proper` (nudge): the value is right, but the fraction part is ≥ 1 (15/4 → `1 11/4`, "took out only one whole").
  - `want-mixed` (existing nudge): the value is right but left improper.
  - `subtracted-denominators` (fsub): the child's d is 0 (7/9 − 2/9 → 5/0), or the value equals (a − b)/(d − d) with d − d typed as 0. The keypad must allow 0 in the מכנה box so the error can show.
  - `added-instead` (fsub): the value equals (a + b)/d.
  - `dropped-whole` (fadd.6, fsub.3): the child wrote only the fraction part, and the whole is empty or wrong by the full whole (1 1/4 + 2/4 → 3/4).
  - `swapped-quotient-remainder` (fmix): whole = remainder and n = quotient (23/6 → `5 3/6`). Collision: quotient = remainder (e.g. 15/4 → 3 3/4), so the generator rejects n/d with ⌊n/d⌋ = n mod d.
  - `counted-empty` (fadd.4): a written numerator equals d − shaded. Collision: shaded = d/2, so the generator avoids half-shaded bars in fadd.4.
  - `added-denominators` (existing) is still checked first for addition.
- Expected (LTR display): `'30/50'`, `'2 1/4'`, `'5/6'`.

---

## 3. New skills

Skill ids proposed for the `MathSkill` union: `rect`, `poly`, `ops`, `round`, `word`, `fsub`, `fmix` (R-L1). Child-facing game names are working titles for game-designer and hebrew-expert.

### 3.1 `rect`: area and perimeter of a rectangle and a square (working name **גדר ושדה**)

**The metaphor (from AP1, "השטח בפנים וההיקף בחוץ"):** a farm plot. The fence blocks along the border are the היקף, and the grass blocks inside are the שטח. A unit square is one block, and a unit length is one block edge. On the grid levels, the child literally counts fence edges and grass tiles.

| Level | What | Sizes | Answer format | Example |
|---|---|---|---|---|
| rect.1 | area by counting squares on a grid | sides 1–6, area ≤ 24 | number (סמ"ר shown) | 4 × 3 grid → 12 |
| rect.2 | perimeter by counting edges on a grid | sides 2–8 | number (ס"מ shown) | 4 × 3 → 14 |
| rect.3 | missing side lengths (opposite sides are equal; a square has 4 equal sides) | sides 2–12; square 30% | 2 or 3 boxes on the sides | AP2 (3א): 8, 3 → 8, 3; square 5 → 5, 5, 5 |
| rect.4 | area **and** perimeter from labels, not to scale; rectangles and squares | sides 2–10 | **exercise tile** + number + **unit tile**, twice | 6 ס"מ × 2 ס"מ → `6 × 2` = 12 סמ"ר; `6 + 2 + 6 + 2` = 16 ס"מ |
| rect.5 | bigger sides: one side 11–30, the other 2–9 | area ≤ 270 | number + unit | 25 מ' × 4 מ' → 100 מ"ר, 58 מ' |
| rect.6 | **reverse square**: perimeter → side → area; area → side → perimeter; fence and pool wording | side 2–10 except 4 | number (at `guided`, a side box first) | TP: 28 → 7 → 49; 36 → 6 → 24; pool 81 מ"ר → 36 מ' of fence |
| rect.7 | **reverse rectangle**: area + one side → other side; perimeter + one side → other side; then the other quantity | sides 2–10 | number + number | area 24, side 4 → 6 → perimeter 20; perimeter 30, side 6 → 9 → area 54 |
| rect.8 | "פי" multiple choice (AP2 (4) format) | width 2–10, factor 2–5 | 4 tiles | width 10, "גדול פי 3" → 300 (30, 13, 26) |
| rect.9 | "אתגר": join two rectangles along an equal side; is the area the sum? Is the perimeter the sum? | sides 2–9, the shared side is equal | yes/no + number | 5 × 4 and 8 × 4: area yes (52); perimeter no (34, not 42) |

**Generator params** (`RectLevelParams`): `{ ask: ('area' | 'perimeter' | 'sides' | 'reverse-area' | 'reverse-perimeter' | 'times' | 'join')[], shapes: { rect: number, square: number }, side: Range, longSide?: Range, grid: boolean, toScale: boolean, units: UnitFamily[], exerciseTile: boolean, unitTile: boolean }`.
- Unit families: `cm` (ס"מ ↔ סמ"ר), `m` (מ' ↔ מ"ר), `mm` (מ"מ ↔ מ"מ מרובע), `km` (ק"מ ↔ קמ"ר). AP1 also uses "רגל" (feet), which is not an Israeli school unit, so it is left out.
- The rectangle is drawn wider than tall in a random orientation. Squares are labelled "ריבוע" and show one side (rect.4+), as in AP2.

**Answer formats and checking:**
- Number: keypad, exact integer match, leading 0 ignored.
- Exercise tile (rect.4, at `guided` and `plain`): 3 tiles, exactly one right. Area: `a × b`, `a + b + a + b`, `a + b`. Perimeter: `a + b + a + b` (also `2 × (a + b)` and `2 × a + 2 × b`; any one of these 3 equivalent forms is shown as *the* right tile), `a × b`, `a + b`. A square has `s × s`, `s × 4` or `s + s + s + s`, `s × 2`.
- Unit tile: 2 tiles, the length unit and the square unit of the family. Right number + wrong unit → nudge `want-unit` (no try used; counted in `wrongEntries`). Right unit + wrong number → wrong.
- Reverse problems ask only the final number. At `guided` the intermediate side is a field of its own.

**Misconceptions** (checked in this order; the value is compared with the asked quantity):
1. `area-perimeter-swap`: gave the perimeter for the area, or the reverse (for a square: area 4s, or perimeter s × s).
2. `half-perimeter`: a + b (only two sides counted).
3. `doubled-side` (square): s × 2 for the area or the perimeter.
4. `counted-border-squares` (rect.2, grid): 2(a + b) − 4, counting the border *squares* instead of the edges (the corners are counted once).
5. `stopped-at-side` (rect.6, rect.7): the answer is the side length.
6. `divided-area-by-4` (rect.6, area → perimeter): A / 4 when it's an integer.
7. `times-vs-more` (rect.8): used w + k instead of w × k for the length ("פי" read as "ב־"); the area is w × (w + k).
8. `length-only` (rect.8): answered the length w × k.
9. `other`.

**Collision families (rejected by the generator):**
- ab = 2(a + b) ⇔ (a − 2)(b − 2) = 4 ⇔ {3, 6} or {4, 4}.
- a + b = ab ⇔ a = b = 2.
- Square: s² = 4s ⇔ s = 4, and s² = 2s ⇔ s = 2. So s ∉ {2, 4} on the area-and-perimeter levels.
- 2(a + b) − 4 = ab ⇔ a = 2 or b = 2 (rect.1 and rect.2 then exclude side 2 from items that ask both).
- rect.6: A / 4 = s ⇔ s = 4 (excluded); 4s = s² ⇔ s = 4.
- rect.8: w × k = w + k ⇔ w = k = 2 (excluded).
- **All tile options are distinct.**

**rect.8 tiles**, from AP2: `w × k × w` (the answer), `w × k` (the length), `w + k`, `2 × (w + k)`. If two coincide, replace the duplicate with `w × (w + k)` (the "ב־" error). Example w = 10, k = 3: 300, 30, 13, 26, exactly the worksheet.

**rect.9**: the answer has 2 parts: (1) "is the new area the sum?" yes, then (2) the new perimeter. Misconception `perimeter-additive`: the child gave the sum of the two perimeters.

**Hebrew terms**: שטח, היקף, אורך, רוחב, צלע, מלבן, ריבוע, יחידת שטח, סנטימטר רבוע (סמ"ר), מטר רבוע (מ"ר), "המידות אינן בקנה מידה", גדול פי…, גדול ב…, תרגיל, תשובה.

### 3.2 `poly`: sides, vertices and diagonals of polygons (working name **קורות התמיכה**)

**The metaphor:** the polygon is a frame of blocks with glowing corner posts (קדקודים). The child places support beams (קורות). A beam between two corners that are **not** on the same side is an אלכסון. A beam that leaves the frame (a concave polygon) still holds: it is still an אלכסון (TB p32).

**Polygon library** (exact geometry, no floats): every polygon is a list of integer grid vertices, in order. The templates cover:
- convex: triangles (incl. thin and obtuse, as in DS p1), quadrilaterals (square, rectangle, trapezoid, parallelogram, kite, irregular), regular-looking pentagon, hexagon, heptagon, octagon, decagon
- concave: dart or arrowhead quadrilateral, chevron or arrow (hexagon), L-shape (hexagon), notched pentagon, cross (12-gon), "house with a notch"

A variant is drawn by rotating by k × 90° and/or mirroring, and the first vertex is relabelled at random. Every template is validated in tests: simple (no self-intersections), no three consecutive collinear vertices, and convexity agrees with the template flag (oracle: the signs of the cross products).

**Segment kinds** (for "diagonal or not?"):

| Kind | Construction | Diagonal? | Reason tile |
|---|---|---|---|
| `diag-in` | two non-adjacent vertices, the segment inside | yes | |
| `diag-out` | two non-adjacent vertices of a concave polygon, the segment partly outside | **yes** | |
| `side` | two adjacent vertices, drawn bold | no | "זו צלע: הקדקודים סמוכים" |
| `vertex-to-side` | a vertex to an interior point of a side (e.g. a triangle's height) | no | "הקטע לא מחבר שני קדקודים" |
| `side-to-side` | interior points of two sides | no | same |
| `curved` | a curve or wavy line between two non-adjacent vertices | no | "זה לא קטע ישר" |

"Inside / outside" oracle: sample the open segment at 64 rational points plus every crossing with the boundary, and run point-in-polygon on exact rationals. A segment touching the boundary only at its endpoints, and otherwise inside, is `diag-in`.

**Ladder:**

| Level | What | Polygons | Format | Example (source) |
|---|---|---|---|---|
| poly.1 | count sides and vertices, name the polygon | n 3–8, convex and concave | number + name tile (4 tiles) | an L-shape is a **משושה** (TB p35 ב, ד) |
| poly.2 | opposite or adjacent sides; mark one pair of adjacent sides | quadrilaterals (opposite / adjacent); n 5–6 (adjacent / not adjacent) | 2 tiles; or tap 2 sides | DS p1 (3)–(4) |
| poly.3 | diagonal or not, and why | convex only; kinds `diag-in`, `side`, `vertex-to-side`, `curved` | yes/no tile; if no, a reason tile (3) | DS p2 (2), MS p1 |
| poly.4 | the same plus `diag-out` (≥ 30%) and `side-to-side`; "which of 4 polygons has no diagonal?" (20% of items) | concave included | as poly.3; or pick 1 of 4 shapes | TB p32 (5), DS p1 (2) |
| poly.5 | draw **all** diagonals from the marked vertex, then say how many | n 4–8, 40% concave | tap the target vertices; then a number | TP p11 (12), TB p35 |
| poly.6 | diagonals from one vertex by the rule, no picture; reverse | n 4–20; reverse k 1–17 | exercise tile (`n − 3`, `n − 2`, `n − 1`) + number | "במצולע בעל 20 צלעות" → 17; "11 אלכסונים מכל קדקוד" → 14 (TB p36) |
| poly.7 | split a polygon with one diagonal into a p-gon and a q-gon | hexagon → 3 + 5 or 4 + 4; pentagon → 3 + 4; heptagon → 3 + 6, 4 + 5 | tap 2 vertices | MS p2 (2), TP p10 (9) |
| poly.8 | convex or not: "is there a diagonal fully or partly outside?" | n 4–8, 50% concave | yes/no | TB p33 (6)–(8) |
| poly.9 | **name the quadrilateral from its diagonals** | 5 classes | name tile (5) | MS p2 (3) |
| poly.10 | "אתגר": all diagonals of a polygon (draw them, then count) | n 4–6 | tap pairs, then a number | TB p31 ב (a quadrilateral: 2); pentagon 5; hexagon 9 |

**Answer keys and checks:**
- poly.1: sides = vertices = n. Name tiles: the correct name, n ± 1 names, and for a concave shape the "look-alike" (an L-shape → "מלבן"). Misconception `named-by-look`: a concave polygon named after the convex shape it resembles.
  - Names: משולש 3, מרובע 4, מחומש 5, משושה 6, משובע 7, מתומן 8, מעושר 10 (TB p36 "דיון"). 9 (מתושע) is not used.
- poly.2: two sides are **adjacent** (סמוכות) iff they share a vertex; **opposite** (נגדיות) iff, in a quadrilateral, they don't. Outside quadrilaterals, the game only says סמוכות / לא סמוכות (the worksheets use נגדיות only for quadrilaterals). The "tap a pair" form is correct for any pair of consecutive sides.
- poly.3, poly.4: correct iff the verdict is right and, when "not a diagonal", the reason is right. Exactly one reason is right per kind (table above), because each non-diagonal kind fails exactly one clause of the definition: a curve still joins two vertices, a vertex-to-side line is straight, a side joins adjacent vertices.
  - Misconceptions: `outside-not-diagonal` (said "not a diagonal" to `diag-out`, the one TB targets); `side-is-diagonal`; `not-vertex-is-diagonal`; `curve-is-diagonal`.
  - "No diagonal" form: the triangle is the answer; the other 3 shapes have n ≥ 4 and include a thin or strange quadrilateral as the trap.
- poly.5: the expected set is all vertices that are not the marked one and not its two neighbours (n − 3 of them). The child's set must equal it.
  - Misconceptions: `drew-side` (tapped a neighbour); `missed-outside` (the only missing targets are diagonals that lie outside).
  - The count is then n − 3, exact. Tapping a vertex twice removes the beam.
- poly.6: the answer is n − 3 (forward) or k + 3 (reverse). Distractor and misconception values: n − 1 (`counted-all-others`), n − 2 (`excluded-one-neighbour`), n (`counted-all`); reverse k + 1, k + 2, k − 3 (`subtracted-instead`, used only when k ≥ 4, so it is positive). All are distinct for every n ≥ 4.
- poly.7: a diagonal from v_i to v_j (i < j) splits an n-gon into polygons with `j − i + 1` and `n − (j − i) + 1` vertices, **only if the diagonal lies inside** (an outside diagonal splits nothing).
  - Correct iff the tapped pair is a `diag-in` and {j − i + 1, n − j + i + 1} = {p, q}.
  - The generator asserts at least one valid answer exists (a concave L-hexagon has inside diagonals that skip one vertex).
  - Misconceptions: `drew-side`; `outside-cannot-split`; `wrong-split` (the counts are wrong, e.g. 4 + 4).
- poly.8: concave iff some diagonal is not inside (equivalent to a reflex angle). The oracle uses the cross-product signs, and the generator uses the template flag.
- poly.9: the picture shows only the two diagonals (and, at `guided` and `plain`, marks: equal-length ticks, a right-angle square, midpoint ticks; at `solo` no marks).

  | Diagonals | Answer (most specific) | Also true, so a nudge `want-precise` (no try used) |
  |---|---|---|
  | bisect each other, equal, perpendicular | ריבוע | מלבן, מעוין, מקבילית, דלתון |
  | bisect each other, equal | מלבן | מקבילית |
  | bisect each other, perpendicular | מעוין | מקבילית, דלתון |
  | bisect each other only | מקבילית | – |
  | perpendicular, exactly one is bisected by the other (the crossing point strictly inside both) | דלתון | – |

  - Construction (integer vectors): crossing point O; diagonal 1 = O ± u (bisected) or the endpoints O + αu, O − βu; diagonal 2 likewise with v. The flags give |u| = |v| (equal) and u·v = 0 (perpendicular).
  - Visibility constraints, because a child judges by eye at `solo`: length ratio ≥ 1.4 when "unequal"; angle between 35° and 65° when "not perpendicular"; offset of O ≥ 0.3 of the length when "not bisected".
  - **Independent oracle**: build the quadrilateral P1P2P3P4 and classify it from its **sides and angles** (squared lengths and dot products on integers): all sides equal + a right angle → ריבוע; opposite sides equal + a right angle → מלבן; all sides equal → מעוין; both pairs of opposite sides parallel → מקבילית; two pairs of equal adjacent sides → דלתון. Then assert it equals the class built from the diagonals.
  - Uses the inclusive definitions (a square is a rectangle and a rhombus; a rhombus is a kite). That is why the less specific names are nudges, never wrong.
  - Misconception `rectangle-perpendicular` (named מעוין or ריבוע for equal, non-perpendicular diagonals); otherwise `other`.
- poly.10: the expected set is all non-adjacent vertex pairs, n(n − 3)/2 of them: 2, 5, 9. Misconception `double-counted` (n(n − 3): 4, 10, 18). Marked optional: the formula is not in the material, only "draw all the diagonals of the quadrilateral" (TB p31).

**Hebrew terms**: מצולע, צלע, קדקוד, קדקודים סמוכים, צלעות סמוכות, צלעות נגדיות, אלכסון, קטע, קו ישר, מצולע קמור (and "מצולע שאינו קמור"; avoid קעור, which the material doesn't use), חוצים זה את זה, מאונכים, שווים באורכם, משולש … מעושר, ריבוע, מלבן, מעוין, מקבילית, דלתון, טרפז (only as a distractor name in poly.1).

### 3.3 `ops`: order of operations, סדר פעולות חשבון (working name **מכונת הסדר**)

**Interaction (from TP p3: copy the steps and underline the current operation):** the expression is an LTR row of number blocks and operator gears. The child taps the operation to do now. Its two numbers glow, and the child types the result on the keypad. The expression collapses one step, exactly like the worksheet's lines, until one number is left. At `solo` the child types only the final answer.

| Level | Shape | Example | Trap it targets |
|---|---|---|---|
| ops.1 | 2 operations, + and − only, numbers ≤ 100 | `48 − 20 + 5 = 33` | right-to-left (48 − 25 = 23) |
| ops.2 | 2 operations, one × or :, which is **not** first | `40 − 18 : 3 = 34`; `6 + 4 × 5 = 26` | left-to-right ((40 − 18) : 3) |
| ops.3 | 2–3 operations with one pair of parentheses | `(23 − 18) × 4 + 9 × 6 = 74`; `30 : (5 × 2) + 9 = 12` | ignored parentheses |
| ops.4 | 3–4 operations, a chain of × and : with no parentheses | `24 : 3 × 2 + 21 : 7 = 19`; `27 : 3 × 6 + 16 : 8 = 56`; `48 − 18 : 3 × 4 : 1 = 24` | × before : (24 : (3 × 2) = 4) |
| ops.5 | 4 operations with parentheses, as in TP | `80 − 5 × 6 + (18 : 3) = 56`; `10 + (58 − 18) : 5 × 2 = 26`; `48 − 3 × (54 : 6) + 5 = 26` | all of the above |

**Generator** (`OpsLevelParams`): `{ ops: [min, max], kinds: ('+' | '-' | '×' | ':')[], parens: 0 | 1, shapes: ShapeId[], maxValue: 100, trapShare: 0.7 }`. It builds an expression **tree** from a shape (left-associative for equal precedence) and fills the leaves constructively, from the root down:
- every intermediate value is a natural number 1–100 (TP never goes below 0)
- every product has both factors in 1–10 (from the table; ×1 and :1 are rare, ≤ 10%, since TP has `: 1`)
- every division is exact, with divisor 2–10 (or 1, rarely) and quotient 1–10
- every sum or difference stays ≤ 100

With probability `trapShare`, the item is kept only if **at least one** wrong-order evaluation (below) gives a natural number different from the answer, so the trap really bites. Bounded retries.

**Checking:**
- *Step mode* (`guided`, `plain`): a tapped operation is valid iff its node in the tree has **two leaf children** (both operands are already numbers). This accepts every legitimate order: in `36 : 6 + 20 × 3 − 2`, either `36 : 6` or `20 × 3` can go first. It rejects `30 + 6` in `80 − 30 + 6`, because `30 + 6` is not a node. Then the typed value must equal the node's value.
  - A wrong tap is tagged on the spot: `left-to-right` (a +/− tapped while one of its operands is a pending ×/: node); `mul-before-div` (in a ×/: chain, the right operation tapped before the left one; likewise + before − in a +/− chain); `ignored-parentheses` (an operation that uses a number inside unresolved parentheses together with one outside).
- *Final mode* (`solo`): the value must equal the tree's value. On a wrong value, compare it with the alternative evaluators in this order: `ignored-parentheses` (the same tokens without the parentheses), `left-to-right` (strictly left to right, parentheses honoured), `mul-before-div` (precedence × > : > + > −), then `other`. An alternative that isn't a natural number is skipped.
- Expected display: the whole chain as in the worksheet, e.g. `"6 + 60 − 2 = 64"`.

**Oracle**: an independent tokenizer + shunting-yard evaluator over the displayed token string (BigInt rationals), compared with the generator's tree value. Each alternative evaluator is a separate small function in the test file, not imported from `src`.

**Hebrew terms**: סדר פעולות חשבון, סוגריים, "פותרים קודם את מה שבסוגריים", "כפל וחילוק לפני חיבור וחיסור", "פעולות מאותה דרגה – משמאל לימין". Note on that last rule: in an RTL sentence "משמאל לימין" is correct for math, because the math row is LTR; hebrew-expert should check the wording.

### 3.4 `round`: rounding and estimation, עיגול ואומדן (working name **גבעות המספרים**)

Number-line metaphor: the number is a ball on a hilly line between two round "peaks" (e.g. 40 and 50). It rolls to the nearer one. Exactly at the middle (45), it rolls up, which is the school rule "5 ומעלה – מעגלים למעלה".

| Level | What | Range | Format | Example |
|---|---|---|---|---|
| round.1 | to tens, with the number line | 2–3 digits | number | 47 → 50; 45 → 50; 44 → 40 |
| round.2 | to tens or hundreds, incl. carries across places | 3–4 digits | number | 396 → 400 (tens); 2,950 → 3,000 (hundreds) |
| round.3 | the TP table: one number, 4 fields (עשרות / מאות / אלפים / רבבות שלמות) | 4–5 digits | 4 numbers | 69,794 → 69,790 / 69,800 / 70,000 / 70,000; 9,257 → … / 10,000 |
| round.4 | estimate a product (link to mul.6) | 2–3 digits × 2 digits | estimate tile + number | 676 × 83 → 700 × 80 = 56,000 |

- Params: `{ places: (10 | 100 | 1000 | 10000)[], digits: Range, halfShare: 0.2, cascadeShare: 0.3, doubleRoundTrap: 0.3 }`.
  - `halfShare`: the deciding digit is exactly 5.
  - `cascadeShare`: rounding changes more than one digit (69,794 → 69,800).
  - `doubleRoundTrap` (round.3): numbers where rounding the *previous* rounded value gives a different answer (48,450: hundreds 48,500, but thousands 48,000, not 49,000).
- Checking: an exact integer, the full number (48,300, not 483).
- Misconceptions (in order): `wrong-place` (the value equals the rounding at a neighbouring place); `truncated` (always rounded down; only tagged when the correct rounding is up); `double-rounding` (round.3: rounded from the previous column's value); `not-zeroed` (the place digit is right but the lower digits were kept, e.g. 48,278 → 48,378 for hundreds; rare); `other`.
  - Collisions: when two places give the same value (51,396 → 51,400 for tens and hundreds), `wrong-place` is simply not possible. The generator does not reject these items, because TP has them.
- Terms: עיגול, אומדן, "בערך", עשרות שלמות, מאות שלמות, אלפים שלמים, רבבות שלמות (רבבה = 10,000), "מעגלים למעלה / למטה".

### 3.5 `word`: multi-step word problems, בעיות מילוליות (working name **הזמנות מהכפר**)

Villagers bring orders (the villager already gives math quests, gameplay §6.4). Each problem is a **template** with number slots. The numbers are drawn so that every step lands inside an existing ladder (column, tower, facts).

| Template | Structure | Steps | From TP | Number ranges |
|---|---|---|---|---|
| W1 give and get | a − b + c | 2 | (5) cards 2,265 − 879 + 687 = 2,073; (7) flowers 768 − 283 + 547 = 1,032 | a 3–4 digits, b < a, c 3 digits; each step's regroupings 1–3 |
| W2 rows | a × b | 1 | (6) 84 × 23 = 1,932; (8) 476 × 89 = 42,364 ₪ | as mul.3/mul.4 |
| W3 less than, then total | y = x − d; total x + y | 2 (2 questions, א and ב) | (9) 3,460 − 628 = 2,832; 3,460 + 2,832 = 6,292 | x 4 digits, d 3 digits |
| W4 who more? | compare p × a with q × b | 3 | (10) 5 × 58 = 290 vs 4 × 73 = 292 → אבא | p, q 2–9; a, b 2 digits; totals differ |
| W5 equal groups | total : per = groups | 1 | (11) 2,800 : 40 = 70 | per = 10k, groups = 10m (k, m 2–9), so total = 100km |
| W6 two groups | p × a + q × b | 3 | (12) 6 × 24 + 5 × 17 = 229 | p, q 2–9; a, b 11–30 |

- **W4 trap share 50%**: the per-trip comparison gives the wrong winner (e.g. mom 6 × 58 = 348 vs dad 4 × 73 = 292; dad has the longer trip, but mom drove more). In TP both ways happen to agree, so the worksheet item can't catch the error.
- **Format** (TP asks for "תרגיל/ים" and "תשובה"):
  - `guided`: pick the right exercise from 3 tiles (`2,265 − 879 + 687`, `2,265 + 879 + 687`, `2,265 − 879 − 687`), then compute.
  - `plain`: pick the operation for each step, then compute each step.
  - `solo`: type the answer.
  - A step with ≥ 4-digit numbers opens the column or tower game as a sub-step, so the child computes it vertically, as on paper.
  - W4 ends with a tile (the two names); W3 has two answers.
- **Checking**: the final number is exact (the unit is printed after the box: "קלפים", "₪", "ק"מ"). W4 also needs the right name; a right name with wrong totals is wrong.
- **Misconceptions** (computed from the template's alternative trees):
  - `wrong-operation`: one operation flipped (+ ↔ −; × ↔ + for W2/W6, i.e. 84 + 23).
  - `one-step-only`: answered the intermediate (W3 ב → 2,832; W1 → 1,386).
  - `compared-unit-values` (W4).
  - `missed-group` (W6: only p × a, or only q × b).
  - `other`.
  - The generator rejects items where any alternative value equals the answer.
- **Text**: hebrew-expert writes the templates (gender agreement, Israeli names of all backgrounds, plain short sentences, numbers ≥ 1,000 with a comma). The template slots: `{name}`, `{item}`, numbers. Everything is from the in-game world (blocks, emeralds, villagers, carts) plus everyday Israeli life (₪, ק"מ, a class trip). No brand or game names.
- **Reading load**: some children struggle with reading. Request R-SD3: a 🔊 button that reads the problem with the existing TTS (the `replayed` flag already exists in `MathOutcome`).

---

## 4. Ladders at a glance and proposed placement

All new ids, easiest first within each skill. The biome placement is a proposal for game-designer (it adds `MathBiomeId`s, R-L1).

| Skill | New levels | Proposed biome |
|---|---|---|
| add, sub | add.7, sub.7 (if Q1 = yes), add.8, sub.8 | end of `valley` |
| mul | mul.5, mul.6 | end of `towers` |
| round | round.1–round.4 | `towers` (round.1–3 before mul.6, round.4 after it) |
| cmp | cmp.5–cmp.9 | new biome **`falls`** (מפלי השברים), opened by the `wells` boss |
| fadd, fsub, fmix | fadd.4–6, fsub.1–3, fmix.1–2 | `falls`, interleaved: fadd.4, fsub.1, cmp.5, fmix.1, fadd.5, fsub.2, cmp.6, fmix.2, fadd.6, cmp.7, fsub.3, cmp.8, cmp.9 |
| rect | rect.1–rect.9 | new biome **`fields`** (שדות הגדר), opened by the `towers` boss |
| poly | poly.1–poly.10 | new biome **`forge`** (מכרה הקורות), opened by the `fields` boss |
| ops, word | ops.1–5, word W1–W6 as word.1–word.6 (in the template order W1, W2, W5, W3, W6, W4) | new biome **`village`** (כפר הבעיות), opened by both `falls` and `forge`; its boss is the "test" (mixes every skill) |

Boss fights in the new biomes mix their own skills. The `village` boss mixes everything, like the December test.

---

## 5. The multiplication-table block (the user's "special block")

**Goal [USER]:** "parts of multiplication table so he can craft a full multiplication table". This section covers the math: what the parts are, what lights them, and the crafting challenge. Recipes and economy belong to game-designer, and the block art to block-artist.

**The table:** a 10 × 10 board, rows and columns 1–10 (לוח הכפל), cell (r, c) = r × c. It has 100 cells and 55 unordered facts:
- 36 with 2 ≤ a ≤ b ≤ 9 (the existing `f-axb`)
- 8 with 10 and 2–9 (the existing `f-10xb`)
- 10 with 1 (1 × 1 … 1 × 10)
- 1 for 10 × 10

The last two groups are not Leitner items today (`factId` throws a `RangeError` for them). They become two **rule cards**, unlocked by a one-time rule challenge: "כל מספר כפול 1 שווה לעצמו" (3 quick items like `1 × 7`, `9 × 1`) and "10 × 10 = 100" (a single item). The rule cards light 20 cells.

**Lighting a cell:** cell (r, c) lights when its fact item is **mastered** (game-designer sets the threshold, e.g. the Leitner box ≥ 3). **a × b and b × a light together.** The board shows the mirror cell lighting across the diagonal with a short animation and the line "חוק החילוף: 3 × 7 = 7 × 3, חצי לוח במתנה!". This is the most important pedagogical point of the block: the child sees that 100 cells need only 55 facts.

**The pieces:**
- **Row piece, "שורת ה־n"** (n × 1 … n × 10), n = 1–10. It is craftable when all 10 cells of row n are lit.
  - Rows 1, 2, 5 and 10 become craftable first (group A, plus the 1 rule card), matching the order 2, 5, 10 → 3, 4 → 6–9.
  - Row 7 needs 7 × 1 (rule card), 7 × 2 … 7 × 9 (8 facts across groups A, B, C), 7 × 10 (anchor).
- **The full table, "לוח הכפל השלם"**: crafted from the 10 row pieces. The full table needs all 44 fact items mastered plus the 2 rule cards.

**Crafting challenge for a row piece (form `row`)**, instead of the usual single fact: the row as skip counting with 3 blanks, e.g. `7, 14, □, 28, 35, □, 49, 56, □, 70`. The blanks are drawn from the row's weakest facts.
- Each blank's answer is n × c.
- Tile distractors, if the tile mode is used: answer ± n (a skip-counting slip), the neighbour product (as for facts), and the reversed digits (56 → 65) when that is not itself in the row and is ≤ 100.
- Misconceptions: `skip-count-slip` (± n), `added` (n + c), `other`.

**Crafting challenge for the full table (form `window`)**: a 3 × 3 window of the table with its row and column headers and 4 blanks, mixing rows. Each blank is checked as r × c, with the same tags.

**Spec** (R-L1): `game: 'table'`, `{ form: 'row' | 'window', rows: number[], cols: number[], blanks: [r, c][], answers: number[], options?: number[][] }`; `MathAnswer { game: 'table', values: (number | null)[] }`. The challenge is untimed (crafting, as in gameplay §3.5). Its outcome can count as one practice for each blank's fact (game-designer's call).

**Bonus patterns** (optional "did you know" cards when a row is crafted): the 9 row (the digits sum to 9, and the tens go up while the ones go down); the diagonal of square numbers 1, 4, 9 … 100; the 5 row ends in 0 or 5; the 10 row adds a 0.

---

## 6. Hebrew terms (additions to `math-ladders.md` §1)

| Concept | Term |
|---|---|
| division sign, quotient | `:` (never ÷), מנה; "חילוק" |
| order of operations | סדר פעולות חשבון; סוגריים |
| rounding, estimate | עיגול, אומדן; עשרות / מאות / אלפים שלמים; רבבות שלמות |
| missing digit | ספרה חסרה |
| fraction subtraction | חיסור שברים בעלי מכנה זהה |
| improper fraction | "שבר הגדול מ־1" (the material's term; not "שבר מדומה") |
| order fractions | סידור שברים "מהקטן ביותר לגדול ביותר" |
| compare to a half | "השוואה לחצי"; "גדול מחצי / קטן מחצי" |
| area, perimeter, units | שטח, היקף, אורך, רוחב; ס"מ, סמ"ר, מ', מ"ר, מ"מ, ק"מ, קמ"ר |
| times / more than | גדול פי 3; גדול ב־3 |
| polygon parts | מצולע, צלע, קדקוד, אלכסון, קטע, קדקודים / צלעות סמוכים·ות, צלעות נגדיות |
| polygon names | משולש, מרובע, מחומש, משושה, משובע, מתומן, מעושר |
| convexity | מצולע קמור |
| quadrilaterals | ריבוע, מלבן, מעוין, מקבילית, דלתון, טרפז |
| diagonal properties | חוצים זה את זה, מאונכים זה לזה, שווים באורכם |
| commutativity | חוק החילוף |
| word problems | בעיה מילולית, תרגיל, תשובה |

---

## 7. Feedback lines (drafts for hebrew-expert; at most one line, kind, never "wrong")

| Tag / nudge | Line |
|---|---|
| `wrong-operation` (column) | "רגע, מה הסימן? כאן צריך לחסר (או: לחבר)." |
| `zero-times` | "אפס כפול כל מספר הוא אפס. רק ההמרה מהעמודה הקודמת נכתבת." |
| `reversed-order` / sign help | "הצד הפתוח של הסימן פונה אל השבר הגדול." |
| `zero-numerator` | "0 חלקים מכל שלם זה אפס, ולכן השברים שווים." |
| `subtracted-denominators` | "מחסרים רק את המונים. גודל החלקים (המכנה) לא משתנה." |
| `dropped-whole` | "לא לשכוח את השלמים!" |
| `swapped-quotient-remainder` | "כמה שלמים שלמים יש? זה המספר הגדול. מה שנשאר הוא המונה." |
| nudge `want-proper` | "כמעט! אפשר להוציא עוד שלם מהשבר." |
| nudge `want-unit` | "כמעט! שטח מודדים ביחידות רבועות, היקף ביחידות אורך." |
| nudge `want-precise` | "נכון! ויש לו שם מדויק יותר. מה הוא?" |
| `area-perimeter-swap` | "השטח בפנים, ההיקף בחוץ: שטח = אורך × רוחב, היקף = סכום כל הצלעות." |
| `half-perimeter` | "למלבן יש ארבע צלעות. חיברנו רק שתיים." |
| `counted-border-squares` | "סופרים את הגדר, לא את המשבצות שליד הגדר." |
| `stopped-at-side` | "מצאנו את הצלע! עכשיו עוד שלב אחד." |
| `times-vs-more` | "'פי 3' זה כפול 3. 'ב־3' זה ועוד 3." |
| `outside-not-diagonal` | "גם אלכסון שיוצא מהמצולע הוא אלכסון: הוא מחבר שני קדקודים שאינם סמוכים." |
| `drew-side` | "זו צלע: שני הקדקודים האלה סמוכים." |
| `counted-all-others` and the other n − k tags | "מקדקוד לא מותחים אלכסון לעצמו ולשני השכנים שלו: n פחות 3." |
| `left-to-right` | "קודם כפל וחילוק, אחר כך חיבור וחיסור." |
| `mul-before-div` | "כפל וחילוק מאותה דרגה: פותרים משמאל לימין." |
| `ignored-parentheses` | "קודם פותרים את מה שבסוגריים." |
| `truncated` | "הספרה שאחרי היא 5 או יותר? מעגלים למעלה." |
| `double-rounding` | "מעגלים תמיד מהמספר המקורי." |
| `one-step-only` | "מצאנו חלק מהדרך! מה עוד שואלים?" |
| `compared-unit-values` | "כמה נסע כל אחד בכל השבוע? נכפול ואז נשווה." |
| `skip-count-slip` | "בשורת ה־7 כל צעד מוסיף 7." |

---

## 8. Oracles and tests (≥ 2,000 seeds per level and step, plus the recovery variant)

| Generator | Independent oracle (test code only, never the code under test) |
|---|---|
| add.7, sub.7 | BigInt; string schoolbook +/−; the 200,000 cap |
| add.8, sub.8 | brute force over all 10^k fillings: exactly one satisfies the equation, and it equals the hidden digits |
| fact-divide | product : shown = the other factor; the options are distinct, positive and include the answer |
| mul.5 | BigInt; the tens digit of a is 0; a carry into the zero column exists; the `zero-times` value ≠ the answer |
| mul.6 | the estimate from string rounding (first digit + half up) × …; the options are distinct |
| cmp.5–cmp.9 | BigInt cross-multiplication on improper forms; cmp.6: 2n < d vs 2n > d on the two sides, denominators unrelated; cmp.8: sort by cross-multiplication, values distinct |
| fadd.4–6, fsub, fmix | rationals by cross-multiplication; mixed form by integer division; no item where a tagged misconception value equals the answer |
| rect | a × b, 2a + 2b computed on unit squares of a rasterised grid (count cells and edges); the collision families are rejected; the tiles are distinct |
| poly | template validity (simplicity, convexity by cross products); segment kind by exact-rational point-in-polygon sampling; diagonals = non-adjacent pairs by index; poly.9: classification from sides and angles vs from diagonals |
| ops | shunting-yard on the displayed tokens; every intermediate is a natural number ≤ 100; the alternative evaluators are separate test functions; trap share measured |
| round | string rounding per place (half up), compared with `Math.round(n / p) * p`; trap shares measured |
| word | a per-template formula written in the test; alternatives ≠ the answer; each step within its ladder's limits |
| table | r × c over the full 10 × 10 grid; the rule cards cover exactly the 1 row and column and 10 × 10 |

Checker tests for each new skill: equivalent forms (8/8 = 1; 12/9 vs 1 1/3; `2 × (a + b)` as one of the 3 perimeter forms), every nudge (`want-unit`, `want-proper`, `want-precise`), every tag at least once on a hand-built wrong answer, and leading zeros.

---

## 9. Requests to other owners, decisions, open questions

**Lead (contracts, ADRs):**
- **R-L1**: `MathSkill` += `rect | poly | ops | round | word | fsub | fmix`.
  - `MathExerciseSpec` += `order`, `table`, `rect`, `poly`, `ops`, `round`, `word` (and `convert`, or a one-operand `well`).
  - `CompareSpec` += `form`, plus `MixedNumber` sides. `WellSpec` += `op`, mixed addends, `ask: 'picture'`. `ColumnSpec` += `blanks`.
  - `Misconception` += every new tag in §2–§5. `NudgeReason` += `want-unit | want-proper | want-precise`.
  - `MathTimerKey` += `area-perimeter | polygon | order-ops | rounding | word-problem | frac-convert | table`.
  - `MathBiomeId` += `falls | fields | forge | village`.
- **R-L2**: `FactStep` += `fact-divide`, or a `display: 'divide'` flag on `fact-missing`.

**Game-designer:**
- **R-GD1**: a "jump challenge" (אתגר קפיצה) at each biome entrance: 3 items of the biome's top level at `solo`; 3/3 marks the biome's levels as mastered. This is the direct answer to "too easy".
- **R-GD2**: biome placement (§4), bosses and expected times for the new timer keys. Suggested starting points: rect 20 s per question; poly 15 s; ops 10 s per step; round 8 s per field; word 60 s plus the sub-games.
- **R-GD3**: the economy and recipes for the table pieces (§5).

**Screens-dev:**
- **R-SD1**: the bidi isolation for `<` and `>` (§2.4), with an e2e glyph-order test.
- **R-SD2**: new inputs: text tiles (units, names, reasons, exercises), tap-a-vertex and tap-a-side on a polygon, tap-an-operator, sortable slots, a 0 allowed in the מכנה box.
- **R-SD3**: TTS for word problems.

**Hebrew-expert:** all the §7 lines, the word-problem templates, and the game names.

**Decisions:**
- **Decision:** the phase-2 levels are appended (new ids, new or end-of-biome positions), because inserting would change `order` and the predecessor rule for saved progress.
- **Decision:** quadrilateral names use the inclusive definitions, and a less specific true name is a nudge, never a miss, because a square *is* a rectangle and a right value must never be marked wrong.
- **Decision:** a diagonal outside a concave polygon is a diagonal (TB p32) and is explicitly trained (poly.4 ≥ 30%), because "a diagonal must be inside" is the misconception the textbook targets.
- **Decision:** the order-of-operations step check accepts any operation whose two operands are numbers (the "two leaf children" rule), because several correct orders exist and the child must not be told a correct step is wrong.
- **Decision:** "רגל" (feet) from AP1 is left out; only metric units are used.
- **Decision:** the material's term "שבר הגדול מ־1" is used, not "שבר מדומה".
- **Decision:** total diagonals (poly.10), fsub.3 and cmp.9 are marked אתגר (optional), because the material only touches them as challenges.

**Open questions for the user:**
- **Q1**: lift the 100,000 cap to 200,000 for add.7 and sub.7, as the December test does?
- **Q2**: should geometry (`fields`, `forge`) open from the start, in parallel with the number biomes, so a child can practise the test topics right away? My recommendation: yes, `fields` from day one.
