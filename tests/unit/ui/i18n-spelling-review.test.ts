/**
 * Hebrew review of spelling-track strings (review findings, 2026-12-24).
 * A spelling game must not misspell, and its rule lines must not contradict each other.
 */
import { describe, expect, it } from 'vitest';
import { CITADEL_SCROLL } from '../../../src/i18n/citadel/scroll';
import { G } from '../../../src/i18n/he-game';

describe('spelling strings review', () => {
  it('scroll prompt writes ניסיון in כתיב מלא', () => {
    expect(CITADEL_SCROLL.promptFix).toBe('תקנו את המילים המסומנות: ניסיון אחד לכל מילה');
    expect(JSON.stringify(CITADEL_SCROLL)).not.toContain('נסיון');
  });

  it('scroll praise agrees in gender: איזו כתיבה', () => {
    expect(CITADEL_SCROLL.allRight).toContain('איזו כתיבה יפה!');
    expect(JSON.stringify(CITADEL_SCROLL)).not.toContain('איזה כתיבה');
  });

  it('kubuts rule is about the u sound and does not contradict the holam rule', () => {
    const rule = G.exercise.spellRule['kubuts-no-vav'];
    expect(rule).toBe('בכתיב מלא, הצליל או כמו בקופסה נכתב תמיד עם ו׳: קופסה, כולם, שולחן');
    expect(rule).not.toContain('אוזניים');
  });

  it('poss-yod rule does not call the heard י in ־יים silent', () => {
    expect(G.exercise.spellRule['poss-yod']).toBe('בסוף ־יו יש י׳ שלא שומעים, ובסוף ־יים כותבים שתי י׳: חבריו, ידיים');
  });
});
