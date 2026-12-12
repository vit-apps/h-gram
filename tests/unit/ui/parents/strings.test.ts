import { describe, expect, it } from 'vitest';
import { HE_PARENT } from '../../../../src/i18n/he-parent';
import { GUIDE_SECTIONS } from '../../../../src/ui/screens/parents/guide-content';

const LATIN = /[A-Za-z]/;

function collect(x: unknown, path: string, out: [string, string][]): void {
  if (typeof x === 'string') out.push([path, x]);
  else if (typeof x === 'function') {
    // sample function strings with plausible arguments
    const f = x as (...a: unknown[]) => unknown;
    for (const args of [[0], [1], [3], [1, 1], [3, 1], [2, 5], [1, 2, 3], [0, 0, 0], ['נועם', 2], ['2026-12-13']]) {
      try { const r = f(...args); if (typeof r === 'string' && !r.includes('undefined')) out.push([`${path}()`, r]); } catch { /* wrong arity */ }
    }
  } else if (Array.isArray(x)) x.forEach((v, i) => collect(v, `${path}[${i}]`, out));
  else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) collect(v, `${path}.${k}`, out);
}

describe('he-parent strings', () => {
  it('contain no Latin letters', () => {
    const all: [string, string][] = [];
    collect(HE_PARENT, 'HE_PARENT', all);
    expect(all.length).toBeGreaterThan(100);
    const bad = all.filter(([, v]) => LATIN.test(v)).map(([p, v]) => `${p}: ${v}`);
    // the backup file extension is the only allowed exception (a file name, never shown as UI text)
    expect(bad.filter((b) => !b.includes('exportFileName'))).toEqual([]);
  });
  it('guide content is Hebrew only', () => {
    expect(GUIDE_SECTIONS.length).toBeGreaterThan(0);
    for (const s of GUIDE_SECTIONS) {
      expect(LATIN.test(s.title + s.body)).toBe(false);
      expect(s.title.length).toBeGreaterThan(0);
      expect(s.body.length).toBeGreaterThan(0);
    }
  });
});
