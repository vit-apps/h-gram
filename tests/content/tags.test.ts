import { describe, expect, it } from 'vitest';
import { detectTags } from '../../src/content/tags';

describe('detectTags', () => {
  it('finds final letters and a possible mater (שולחן)', () => {
    const t = detectTags('שולחן');
    expect(t).toContain('final-letters');
    expect(t).toContain('male-haser');
    expect(t).toContain('het-chaf');
  });

  it('finds doubled ו/י', () => {
    expect(detectTags('מטרייה')).toContain('double-vav-yod');
    expect(detectTags('תקווה')).toContain('double-vav-yod');
  });

  it('finds plural endings and prefixes', () => {
    expect(detectTags('ספרים')).toContain('plural-suffix');
    expect(detectTags('חלונות')).toContain('plural-suffix');
    expect(detectTags('בגינה')).toContain('prefix');
  });

  it('finds the letter-pair traps', () => {
    expect(detectTags('טוב')).toEqual(expect.arrayContaining(['tet-tav', 'vav-bet']));
    expect(detectTags('קוף')).toContain('kaf-kuf');
    expect(detectTags('סוס')).toContain('samech-sin');
    expect(detectTags('עז')).toContain('alef-ayin');
    expect(detectTags('אבא')).toContain('he-alef-end');
  });

  it("returns ['basic'] when nothing applies", () => {
    expect(detectTags('גג')).toEqual(['basic']);
  });

  it('works on sentences and ignores nikud', () => {
    const t = detectTags('הַיֶּלֶד רָץ לַגִּינָּה');
    expect(t).toContain('prefix');
    expect(t).toContain('he-alef-end');
    expect(new Set(t).size).toBe(t.length);
  });
});
