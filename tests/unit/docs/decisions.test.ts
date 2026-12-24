import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The decision records (design/decisions): every ADR has the same header and sections, the numbers are
 * continuous, the README index lists every file exactly once, and the math-island records (0044 to 0052) and the
 * phase-2 records (0054 to 0058: the citadel, save v3, math phase 2, the table monument, the jump challenge)
 * exist, cite real files and point only at records that exist.
 */

const DIR = join(process.cwd(), 'design/decisions');
const files = readdirSync(DIR).filter((f) => /^ADR-\d{4}-.+\.md$/.test(f)).sort();
const read = (f: string): string => readFileSync(join(DIR, f), 'utf8');
const readme = readFileSync(join(DIR, 'README.md'), 'utf8');
const num = (f: string): number => Number(/^ADR-(\d{4})/.exec(f)![1]);

const MATH_ADRS = [44, 45, 46, 47, 48, 49, 50, 51, 52];
const P2_ADRS = [54, 55, 56, 57, 58];
const ALL_MATH_ADRS = [...MATH_ADRS, ...P2_ADRS];
const SECTIONS = ['## Context', '## Options considered', '## Decision', '## Consequences'];

describe('decision records: structure', () => {
  it('numbers are continuous from 1 with no gaps or duplicates', () => {
    expect(files.map(num)).toEqual(files.map((_, i) => i + 1));
  });

  it('every record starts with its own title line "# ADR-NNNN: ..."', () => {
    for (const f of files) {
      const n = String(num(f)).padStart(4, '0');
      expect(read(f).split('\n')[0], f).toMatch(new RegExp(`^# ADR-${n}: .{8,}`));
    }
  });

  it('every record has Status, Date and Decided by, with a valid date', () => {
    for (const f of files) {
      const t = read(f);
      expect(t, `${f} status`).toMatch(/^- \*\*Status:\*\* \S/m);
      expect(t, `${f} decided by`).toMatch(/^- \*\*Decided by:\*\* \S/m);
      const d = /^- \*\*Date:\*\* (\d{4}-\d{2}-\d{2})/m.exec(t);
      expect(d, `${f} date`).not.toBeNull();
      expect(Number.isNaN(Date.parse(d![1]!)), `${f} date is real`).toBe(false);
    }
  });

  it('every record from ADR-0023 on has Context, Decision and Consequences; the math ones also Options', () => {
    for (const f of files.filter((x) => num(x) >= 23)) {
      const t = read(f);
      for (const s of ['## Context', '## Decision', '## Consequences']) expect(t, `${f}: ${s}`).toContain(s);
    }
    for (const f of files.filter((x) => ALL_MATH_ADRS.includes(num(x)))) {
      const t = read(f);
      const at = SECTIONS.map((s) => t.indexOf(s));
      expect(at.every((i) => i >= 0), `${f} has all four sections`).toBe(true);
      expect([...at].sort((a, b) => a - b), `${f} sections are in order`).toEqual(at);
    }
  });

  it('"Decided by" names USER, CALL or the lead in every math record', () => {
    for (const f of files.filter((x) => ALL_MATH_ADRS.includes(num(x)))) {
      const by = /^- \*\*Decided by:\*\* (.+)$/m.exec(read(f))![1]!;
      expect(by, f).toMatch(/USER|CALL|lead/);
    }
  });
});

describe('decision records: the README index', () => {
  const rows = [...readme.matchAll(/^\| \[ADR-(\d{4})\]\(([^)]+)\) \| (.+?) \| (.+?) \| (.+?) \|$/gm)];

  it('has exactly one row per file, with a link to a file that exists', () => {
    expect(rows.map((r) => r[2])).toEqual(files);
    for (const r of rows) expect(files, `link ${r[2]}`).toContain(r[2]);
    for (const r of rows) expect(`ADR-${r[1]}`, r[2]).toBe(r[2]!.slice(0, 8));
  });

  it('every row has a title, a decider and a status', () => {
    for (const r of rows) {
      expect(r[3]!.length, r[2]).toBeGreaterThan(8);
      expect(r[4]!, r[2]).toMatch(/USER|CALL|lead/);
      expect(r[5]!, r[2]).toMatch(/Accepted|Superseded|Proposed/);
    }
  });

  it('the Status of a superseded record agrees with the README and points at a real record', () => {
    for (const f of files) {
      const status = /^- \*\*Status:\*\* (.+)$/m.exec(read(f))![1]!;
      const sup = /Superseded by ADR-(\d{4})/.exec(status);
      if (sup) expect(files.some((x) => x.startsWith(`ADR-${sup[1]}`)), `${f} -> ADR-${sup[1]}`).toBe(true);
      const row = rows.find((r) => r[2] === f)!;
      expect(/Superseded/.test(row[5]!), `${f}: README status matches the file`).toBe(/Superseded/.test(status));
    }
  });
});

describe('decision records: the math island (ADR-0044 to ADR-0052)', () => {
  const math = files.filter((f) => MATH_ADRS.includes(num(f)));

  it('all nine exist, dated 2026-12-21 and accepted', () => {
    expect(math.map(num)).toEqual(MATH_ADRS);
    for (const f of math) {
      expect(read(f), f).toMatch(/^- \*\*Date:\*\* 2026-12-21$/m);
      expect(read(f), f).toMatch(/^- \*\*Status:\*\* Accepted/m);
    }
  });

  it('covers the plan\'s ADR index: islands, save v2, item model, timer, clock, UI contract, economy, biomes, parents', () => {
    const t = (n: number): string => read(math.find((f) => num(f) === n)!);
    expect(t(44)).toMatch(/אי המספרים/);
    expect(t(44)).toMatch(/Shared across islands/);
    expect(t(45)).toMatch(/backup-v1/);
    expect(t(45)).toMatch(/heartPoints/);
    expect(t(45)).toMatch(/append-only/);
    expect(t(46)).toMatch(/MathLevelId/);
    expect(t(46)).toMatch(/night\.fast/);
    expect(t(47)).toMatch(/word bosses/i);
    expect(t(47)).toMatch(/regular mistake/);
    expect(t(48)).toMatch(/page\.clock/);
    expect(t(48)).toMatch(/fakeclock=1/);
    expect(t(49)).toMatch(/mkey-/);
    expect(t(49)).toMatch(/dir="ltr"/);
    expect(t(49)).toMatch(/PLACEHOLDER\(math\)/);
    expect(t(50)).toMatch(/maxSpawnsPerDayTotal/);
    expect(t(50)).toMatch(/emerald/);
    expect(t(51)).toMatch(/towers/);
    expect(t(51)).toMatch(/wells/);
    expect(t(52)).toMatch(/no math lists/i);
    expect(t(52)).toMatch(/Settings\.timers/);
  });

  it('math records only cite ADRs that exist', () => {
    for (const f of math) {
      for (const m of read(f).matchAll(/ADR-(\d{4})/g)) {
        expect(files.some((x) => x.startsWith(`ADR-${m[1]}`)), `${f} cites ADR-${m[1]}`).toBe(true);
      }
    }
  });

  it('files and paths a math record points at exist', () => {
    for (const f of math) {
      for (const m of read(f).matchAll(/`((?:design|docs|src|tests)\/[A-Za-z0-9_./-]+\.(?:md|ts|html|css))`/g)) {
        const rel = m[1]!;
        // tests and sources written in the same wave may not exist yet; design docs and the guide must
        if (/^(design|docs)\//.test(rel)) expect(existsSync(join(process.cwd(), rel)), `${f}: ${rel}`).toBe(true);
      }
    }
  });
});

describe('decision records: math phase 2 and the citadel (ADR-0054 to ADR-0058)', () => {
  const p2 = files.filter((f) => P2_ADRS.includes(num(f)));
  const t = (n: number): string => read(p2.find((f) => num(f) === n)!);

  it('all five exist, dated 2026-12-23 and accepted, and ADR-0053 stays the last record before them', () => {
    expect(p2.map(num)).toEqual(P2_ADRS);
    expect(files.map(num).filter((n) => n <= 53).length).toBe(53);
    for (const f of p2) {
      expect(read(f), f).toMatch(/^- \*\*Date:\*\* 2026-12-23$/m);
      expect(read(f), f).toMatch(/^- \*\*Status:\*\* Accepted/m);
    }
  });

  it('every one of them has the four sections of the math records, in order, and a USER or CALL decider', () => {
    for (const f of p2) {
      const text = read(f);
      const at = SECTIONS.map((s) => text.indexOf(s));
      expect(at.every((i) => i >= 0), `${f} has all four sections`).toBe(true);
      expect([...at].sort((a, b) => a - b), `${f} sections are in order`).toEqual(at);
      expect(/^- \*\*Decided by:\*\* (.+)$/m.exec(text)![1]!, f).toMatch(/USER|CALL/);
    }
  });

  it('ADR-0054 pins the citadel contracts: the ladders stay, citadel items stay out of the word pools', () => {
    expect(t(54)).toMatch(/No `ExerciseType` is added and no ladder changes/);
    expect(t(54)).toMatch(/`all\(\)` and `byBiome\(\)`/);
    expect(t(54)).toMatch(/ScrollDef/);
    expect(t(54)).toMatch(/StationFactory/);
    expect(t(54)).toMatch(/pendingMisses/);
    expect(t(54)).toMatch(/Hearts are never at stake in the citadel/);
    expect(t(54)).toMatch(/מצודת האתגרים/);
  });

  it('ADR-0055 pins save v3: the sections, backup-v2 once, version 4 refused, bestTier not seeded', () => {
    expect(t(55)).toMatch(/`table`/);
    expect(t(55)).toMatch(/`citadel`/);
    expect(t(55)).toMatch(/`mathGates`/);
    expect(t(55)).toMatch(/backup-v2/);
    expect(t(55)).toMatch(/never overwritten/);
    expect(t(55)).toMatch(/refuses version 4 or higher/);
    expect(t(55)).toMatch(/`bestTier` is not seeded/);
    expect(t(55)).toMatch(/append-only/);
  });

  it('ADR-0056 pins the math phase-2 contracts: the four biomes, requires, the shared parts shape, the sign rule', () => {
    for (const b of ['falls', 'farm', 'temple', 'village']) expect(t(56), b).toContain(`\`${b}\``);
    for (const n of ['מפלי השברים', 'חוות הגדרות', 'היכל הגבישים', 'כפר הסיפורים']) expect(t(56), n).toContain(n);
    expect(t(56)).toMatch(/requires: \['farm', 'temple'\]/);
    expect(t(56)).toMatch(/MathPart\[\]/);
    expect(t(56)).toMatch(/checkPart/);
    expect(t(56)).toMatch(/unicode-bidi: isolate/);
    expect(t(56)).toMatch(/200,000/);
    expect(t(56)).toMatch(/reconcileUnlocks/);
    expect(t(56)).toMatch(/f-10x10/);
  });

  it('ADR-0057 pins the anti-farming rules of the table monument', () => {
    expect(t(57)).toMatch(/pure function of fact progress/);
    expect(t(57)).toMatch(/`bestTier`/);
    expect(t(57)).toMatch(/cannot be bought, traded, dropped or crafted/);
    expect(t(57)).toMatch(/on time only/);
    expect(t(57)).toMatch(/`rowFails`/);
    expect(t(57)).toMatch(/first 3 rides each local day/);
    expect(t(57)).toMatch(/חומת הכפל/);
    expect(t(57)).toMatch(/f-10x10/);
  });

  it('ADR-0058 pins the jump challenge and the awakened boss', () => {
    expect(t(58)).toMatch(/4 of 5 or 5 of 5 pass/);
    expect(t(58)).toMatch(/hearts not at stake/);
    expect(t(58)).toMatch(/failedAtRound/);
    expect(t(58)).toMatch(/refreshAwakened/);
    expect(t(58)).toMatch(/rematchWon/);
    expect(t(58)).toMatch(/\+2 emeralds and an apple/);
    expect(t(58)).toMatch(/Never for facts/);
  });

  it('the records only cite ADRs that exist, and the design files they point at exist', () => {
    for (const f of p2) {
      for (const m of read(f).matchAll(/ADR-(\d{4})/g)) {
        expect(files.some((x) => x.startsWith(`ADR-${m[1]}`)), `${f} cites ADR-${m[1]}`).toBe(true);
      }
      for (const m of read(f).matchAll(/`((?:design|docs)\/[A-Za-z0-9_./-]+\.(?:md|html))`/g)) {
        expect(existsSync(join(process.cwd(), m[1]!)), `${f}: ${m[1]}`).toBe(true);
      }
    }
  });

  it('the README index names the five records and the plan they come from', () => {
    for (const n of P2_ADRS) expect(readme, `ADR-00${n}`).toContain(`[ADR-00${n}]`);
    expect(readme).toContain('design/plans/2026-12-23-math2-spelling-advanced-plan.md');
  });
});

describe('decision records: the 2026-12-24 fixes (ADR-0059, ADR-0060)', () => {
  const t = (n: number): string => read(files.find((f) => num(f) === n)!);

  it('ADR-0059 pins the soft ride cap and ADR-0057 points at it', () => {
    expect(t(59)).toMatch(/cappedRideStone/);
    expect(t(59)).toMatch(/ridesLeftToday/);
    expect(t(57)).toMatch(/amended by ADR-0059/);
  });

  it('ADR-0060 pins the biome fact group first', () => {
    expect(t(60)).toMatch(/\[biome\.factGroup, \.\.\.GROUP_ORDER\]/);
    expect(t(60)).toMatch(/the valley C/);
  });

  it('both are in the README index', () => {
    expect(readme).toContain('[ADR-0059]');
    expect(readme).toContain('[ADR-0060]');
  });
});
