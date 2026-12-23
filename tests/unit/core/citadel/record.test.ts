import { describe, expect, it } from 'vitest';
import {
  citadelPool, citadelView, isSealed, recordCitadelWord, SEAL_STATIONS, sealedCount,
} from '../../../../src/core/citadel';
import { FAST_TRACK_MS } from '../../../../src/core/mastery';
import { todayKey } from '../../../../src/core/state';
import type { CitadelWordOutcome, ContentItem, SaveState } from '../../../../src/core/types';
import { citadelState, DAY, NOW, prog, sentence, state, word } from './fixtures';

const W = word('w-cat', 'חתול', { tags: ['tet-tav'] });
const S = sentence('s-run', 'הילד רץ לגן', ['רץ']);
const today = (s: SaveState) => s.stats.daily.find((d) => d.day === todayKey(NOW));

function rec(level: number | null, outcome: CitadelWordOutcome, item: ContentItem = W) {
  const s = citadelState(['bridge', 'duel', 'detective']);
  if (level !== null) s.progress[item.id] = prog(level, 1, { due: NOW - 1 });
  const before = s.progress[item.id] ? { ...s.progress[item.id]! } : undefined;
  const xp0 = s.xp;
  recordCitadelWord(s, item, outcome, 'duel', NOW);
  return { s, before, after: s.progress[item.id], xp: s.xp - xp0 };
}

describe('recordCitadelWord: the mapping table (gameplay §2.3)', () => {
  it('produced → correct: XP, mastery, heart points, stats', () => {
    const { s, before, after, xp } = rec(3, 'produced');
    expect(after!.correct).toBe(before!.correct + 1);
    expect(after!.box).toBe(before!.box + 1);
    expect(xp).toBeGreaterThan(0);
    expect(s.heartPoints).toBeGreaterThan(0);
    expect(today(s)?.correct).toBe(1);
  });

  it('chosen at level ≥ 3 → practice: stats only, mastery untouched', () => {
    const { s, before, after, xp } = rec(3, 'chosen');
    expect(after).toEqual(before);
    expect(xp).toBe(0);
    expect(today(s)?.exercises).toBe(1);
    expect(today(s)?.correct).toBe(1);
  });

  it('chosen below level 3 → correct', () => {
    const { before, after, xp } = rec(2, 'chosen');
    expect(after!.correct).toBe(before!.correct + 1);
    expect(xp).toBeGreaterThan(0);
  });

  it('wrong → miss, into pendingMisses (hearts untouched)', () => {
    const { s, before, after } = rec(3, 'wrong');
    expect(after!.wrong).toBe(before!.wrong + 1);
    expect(after!.level).toBe(2);
    expect(s.night.pendingMisses).toEqual(['w-cat']);
    expect(s.hearts).toBe(state().hearts);
  });

  it('helped → miss', () => {
    const { s, after } = rec(1, 'helped');
    expect(after!.wrong).toBe(1);
    expect(s.night.pendingMisses).toEqual(['w-cat']);
  });

  it('timeout → nothing at all', () => {
    const { s, before, after, xp } = rec(3, 'timeout');
    expect(after).toEqual(before);
    expect(xp).toBe(0);
    expect(s.stats.totalExercises).toBe(0);
    expect(s.night.pendingMisses).toEqual([]);
  });

  it('never a fast track, even on a first sight', () => {
    const { after } = rec(null, 'produced');
    expect(after!.level).toBe(0);
    expect(after!.streak).toBe(1);
    expect(FAST_TRACK_MS).toBeGreaterThan(0);
  });

  it('sentences record as sentences', () => {
    const { after } = rec(0, 'produced', S);
    expect(after!.correct).toBe(2);
  });

  it('a citadel item (track citadel) records mastery and its miss feeds the night', () => {
    const adv = word('w-adv-ktovet', 'כתובת', { track: 'citadel', grade: 6 });
    const { s, after } = rec(null, 'wrong', adv);
    expect(after!.wrong).toBe(1);
    expect(s.night.pendingMisses).toEqual(['w-adv-ktovet']);
  });

  it('a non-bank item (a family member without an id) is practice only, a miss too', () => {
    const fam = word('x-f-ktv-כותב', 'כותב');
    const good = rec(null, 'produced', fam);
    expect(good.after).toBeUndefined();
    expect(good.xp).toBe(0);
    expect(good.s.stats.totalCorrect).toBe(1);
    const bad = rec(null, 'wrong', fam);
    expect(bad.after).toBeUndefined();
    expect(bad.s.night.pendingMisses).toEqual([]);
    expect(bad.s.stats.totalExercises).toBe(1);
  });
});

describe('the gold seal', () => {
  it('3 distinct stations with a production seal the item', () => {
    const s = citadelState(['bridge', 'duel', 'detective', 'forge']);
    recordCitadelWord(s, W, 'produced', 'bridge', NOW);
    recordCitadelWord(s, W, 'produced', 'bridge', NOW);
    recordCitadelWord(s, W, 'produced', 'detective', NOW);
    expect(isSealed(s, 'w-cat')).toBe(false);
    expect(s.citadel.seals['w-cat']).toEqual(['bridge', 'detective']);
    recordCitadelWord(s, W, 'produced', 'forge', NOW);
    expect(isSealed(s, 'w-cat')).toBe(true);
    expect(SEAL_STATIONS).toBe(3);
    expect(sealedCount(s)).toBe(1);
  });

  it('chosen, wrong and timeout never count toward the seal; nor does a non-bank item', () => {
    const s = citadelState(['duel']);
    recordCitadelWord(s, W, 'chosen', 'duel', NOW);
    recordCitadelWord(s, W, 'wrong', 'bridge', NOW);
    recordCitadelWord(s, W, 'timeout', 'arena', NOW);
    recordCitadelWord(s, word('x-f-1', 'כותב'), 'produced', 'forge', NOW);
    expect(s.citadel.seals).toEqual({});
  });
});

describe('citadelView', () => {
  it('a floor per star on the 5 stations, a crown per fully 3-starred tier', () => {
    const s = citadelState(['bridge', 'duel'], {
      stars: { bridge: [3, 2, 0], duel: [1, 0, 0], scroll: [3, 3, 3] },
    });
    expect(citadelView(s)).toEqual({ floors: 6, crowns: [], opened: ['bridge', 'duel'] });
    const all = citadelState(['bridge', 'duel', 'detective', 'forge', 'arena'], {
      stars: { bridge: [3, 3, 2], duel: [3, 3, 3], detective: [3, 3, 3], forge: [3, 3, 3], arena: [3, 1, 3] },
    });
    expect(citadelView(all)).toEqual({ floors: 42, crowns: ['stone'], opened: ['bridge', 'duel', 'detective', 'forge', 'arena'] });
  });

  it('a full tower is 45 floors and 3 crowns', () => {
    const full = (): [number, number, number] => [3, 3, 3];
    const s = citadelState([], { stars: { bridge: full(), duel: full(), detective: full(), forge: full(), arena: full() } });
    expect(citadelView(s)).toMatchObject({ floors: 45, crowns: ['stone', 'iron', 'diamond'] });
  });

  it('returns a copy of opened', () => {
    const s = citadelState(['bridge']);
    citadelView(s).opened.push('duel');
    expect(s.citadel.opened).toEqual(['bridge']);
  });
});

describe('citadelPool', () => {
  const items: ContentItem[] = [
    word('w-a', 'אבא'), word('w-b', 'בית'), word('w-c', 'גמל'), word('w-d', 'דג'),
    word('p-l-1', 'ילד', { source: 'parent', listId: 'l' }),
    word('w-adv-1', 'כתובת', { track: 'citadel', grade: 6 }),
    sentence('s-a', 'הילד רץ', ['רץ']),
  ];

  it('only items answered correctly at least once, never parent items', () => {
    const s = state();
    s.progress['w-a'] = prog(2, 1, { due: NOW + DAY });
    s.progress['w-b'] = prog(1, 0);
    s.progress['p-l-1'] = prog(3, 3);
    s.progress['w-adv-1'] = prog(0, 1, { due: NOW + DAY });
    s.progress['s-a'] = prog(1, 1, { due: NOW + DAY });
    expect(citadelPool(s, items, NOW).map((c) => c.id).sort()).toEqual(['s-a', 'w-a', 'w-adv-1']);
  });

  it('overdue first, then lower level, then least recently seen', () => {
    const s = state();
    s.progress['w-a'] = prog(4, 2, { due: NOW + DAY, lastSeen: 5 });
    s.progress['w-b'] = prog(1, 2, { due: NOW + DAY, lastSeen: 9 });
    s.progress['w-c'] = prog(5, 2, { due: NOW - 1 });
    s.progress['w-d'] = prog(1, 2, { due: NOW + DAY, lastSeen: 2 });
    expect(citadelPool(s, items, NOW).map((c) => c.id)).toEqual(['w-c', 'w-d', 'w-b', 'w-a']);
  });
});
