/**
 * Wave 4 guard (plan Global Constraints, "Parallel safety"): no PLACEHOLDER(math)
 * marker may remain in src/. Written in T1, enabled by the lead in L1.
 */
import { describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

const ROOT = join(__dirname, '../../..');
const MARKER = 'PLACEHOLDER' + '(math)';

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|css|html|mjs)$/.test(n) ? [p] : [];
  });
}

/** Every file:line that still carries the marker. */
export function placeholderSites(dir = join(ROOT, 'src')): string[] {
  return files(dir).flatMap((f) => readFileSync(f, 'utf8').split('\n')
    .flatMap((line, i) => (line.includes(MARKER) ? [`${relative(ROOT, f)}:${i + 1}`] : [])));
}

describe('placeholder scanner', () => {
  it('finds markers in nested .ts/.css files and ignores other files', () => {
    const dir = mkdtempSync(join(tmpdir(), 'hgram-ph-'));
    try {
      mkdirSync(join(dir, 'a', 'b'), { recursive: true });
      writeFileSync(join(dir, 'a', 'b', 'x.ts'), `ok\n// ${MARKER}: stub\n`);
      writeFileSync(join(dir, 'a', 'y.css'), `/* ${MARKER} */`);
      writeFileSync(join(dir, 'a', 'z.md'), MARKER);
      writeFileSync(join(dir, 'clean.ts'), 'export const x = 1;');
      const sites = placeholderSites(dir).map((s) => s.replace(/\\/g, '/'));
      expect(sites).toHaveLength(2);
      expect(sites.some((s) => s.endsWith('a/b/x.ts:2'))).toBe(true);
      expect(sites.some((s) => s.endsWith('a/y.css:1'))).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

// A full sync scan of src/: can take over 5 s while the property suites saturate the CPU.
describe('no PLACEHOLDER(math) left (enabled in Wave 4, L1)', { timeout: 30_000 }, () => {
  it('src/ has no marker', () => {
    expect(placeholderSites()).toEqual([]);
  });
});

/**
 * Phase 2 (plan 2026-12-23 §A.8): the contract task's signature stubs carry PLACEHOLDER(p2). Every build task removes
 * its own markers; the lead enables this guard in the final task (L2) by turning `it.skip` into `it`.
 */
const MARKER_P2 = 'PLACEHOLDER' + '(p2)';
function sitesOf(marker: string, dir = join(ROOT, 'src')): string[] {
  return files(dir).flatMap((f) => readFileSync(f, 'utf8').split('\n')
    .flatMap((line, i) => (line.includes(marker) ? [`${relative(ROOT, f)}:${i + 1}`] : [])));
}

describe('no PLACEHOLDER(p2) left (enabled by the lead in L2)', { timeout: 30_000 }, () => {
  it('src/ has no phase-2 marker', () => {
    expect(sitesOf(MARKER_P2)).toEqual([]);
  });
});
