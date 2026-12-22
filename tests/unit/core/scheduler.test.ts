import { describe, expect, it } from 'vitest';
import { buildRound, defeatMob, dueItems, isSessionStart, pruneNight, shouldStartNight, startNight } from '../../../src/core/scheduler';
import { checkAchievements } from '../../../src/core/progression';
import { newProgress } from '../../../src/core/mastery';
import { createRng } from '../../../src/core/rng';
import { todayKey } from '../../../src/core/state';
import type { ContentItem, ItemProgress, SaveState } from '../../../src/core/types';
import { DAY, MIN, NOW, state, word } from './fixtures';

/** 30 meadow words, 10 forest words. */
function bank(): ContentItem[] {
  const out: ContentItem[] = [];
  for (let i = 0; i < 30; i++) out.push(word(`w-m${i}`, 'בית', { grade: i < 10 ? 2 : 3 }));
  for (let i = 0; i < 10; i++) out.push(word(`w-f${i}`, 'עץ', { biome: 'forest' }));
  return out;
}

function seen(s: SaveState, id: string, patch: Partial<ItemProgress>): void {
  s.progress[id] = { ...newProgress(NOW), seen: 3, correct: 2, lastSeen: NOW - DAY, due: NOW + DAY, box: 1, ...patch };
}

describe('scheduler', () => {
  it('dueItems: seen items past due, most overdue first', () => {
    const s = state();
    const c = bank();
    seen(s, 'w-m1', { due: NOW - 10 * MIN });
    seen(s, 'w-m2', { due: NOW - 2 * DAY });
    seen(s, 'w-m3', { due: NOW + MIN });
    s.progress['w-m4'] = newProgress(NOW - DAY); // unseen, never due
    expect(dueItems(s, c, NOW)).toEqual(['w-m2', 'w-m1']);
  });

  it('a round has 5 unique items; due items come first', () => {
    const s = state();
    const c = bank();
    for (let i = 0; i < 20; i++) seen(s, `w-m${i}`, { level: 2 });
    seen(s, 'w-m5', { due: NOW - DAY });
    seen(s, 'w-m6', { due: NOW - 2 * DAY });
    seen(s, 'w-m7', { due: NOW - 3 * DAY });
    for (let seed = 1; seed <= 20; seed++) {
      const r = buildRound(s, c, createRng(seed), NOW);
      expect(r.length).toBe(5);
      expect(new Set(r).size).toBe(5);
      expect(r.slice(0, 2)).toEqual(['w-m7', 'w-m6']);
      // forest is locked
      expect(r.some((id) => id.startsWith('w-f'))).toBe(false);
    }
  });

  it('introduces new items from the current biome, lowest grade first', () => {
    const s = state();
    const c = bank();
    seen(s, 'w-m0', { level: 1 });
    const r = buildRound(s, c, createRng(3), NOW);
    expect(r.length).toBe(5);
    const fresh = r.filter((id) => id !== 'w-m0');
    // the only in-progress item is used; the rest are new grade-2 items first
    expect(r).toContain('w-m0');
    const grades = fresh.map((id) => c.find((x) => x.id === id)!.grade);
    expect(grades.filter((g) => g === 2).length).toBeGreaterThanOrEqual(2);
    expect(fresh.slice(0, 2).every((id) => c.find((x) => x.id === id)!.grade === 2)).toBe(true);
  });

  it('a brand-new player gets a full round of new items', () => {
    const r = buildRound(state(), bank(), createRng(1), NOW);
    expect(r.length).toBe(5);
    expect(new Set(r).size).toBe(5);
  });

  it('parent items are included when their list is active, not otherwise', () => {
    const s = state();
    const c = bank();
    const p1 = word('p-l1-1', 'גדר', { source: 'parent', listId: 'l1' });
    const p2 = word('p-l1-2', 'דלת', { source: 'parent', listId: 'l1' });
    const all = [...c, p1, p2];
    s.parentLists.push({ id: 'l1', title: 'שבוע', createdAt: NOW, active: true, items: [p1, p2], questDone: false });
    for (let seed = 1; seed <= 10; seed++) {
      const r = buildRound(s, all, createRng(seed), NOW);
      expect(r).toContain('p-l1-1');
      expect(r).toContain('p-l1-2');
    }
    s.parentLists[0]!.active = false;
    for (let seed = 1; seed <= 10; seed++) {
      const r = buildRound(s, all, createRng(seed), NOW);
      expect(r.some((id) => id.startsWith('p-'))).toBe(false);
    }
  });

  it('quest rounds come only from the given list', () => {
    const s = state();
    const items = Array.from({ length: 10 }, (_, i) => word(`p-l2-${i}`, 'גדר', { source: 'parent', listId: 'l2' }));
    s.parentLists.push({ id: 'l2', title: 'רשימה', createdAt: NOW, active: true, items, questDone: false });
    const r = buildRound(s, [...bank(), ...items], createRng(1), NOW, { size: 8, listId: 'l2' });
    expect(r.length).toBe(8);
    expect(r.every((id) => id.startsWith('p-l2-'))).toBe(true);
  });

  it('fill prefers the current biome (~70%)', () => {
    const s = state();
    const c = bank();
    s.biomes.unlocked = ['meadow', 'forest'];
    for (let i = 0; i < 30; i++) seen(s, `w-m${i}`, { level: 3 });
    for (let i = 0; i < 10; i++) seen(s, `w-f${i}`, { level: 3 });
    let cur = 0;
    let total = 0;
    for (let seed = 1; seed <= 200; seed++) {
      for (const id of buildRound(s, c, createRng(seed), NOW)) {
        total++;
        if (id.startsWith('w-m')) cur++;
      }
    }
    expect(cur / total).toBeGreaterThan(0.6);
    expect(cur / total).toBeLessThan(0.8);
  });

  it('tonight\'s mobs are not used in mining rounds', () => {
    const s = state();
    const c = bank().slice(0, 6);
    s.night = { active: true, mobs: ['w-m0', 'w-m1'], lastNightDay: todayKey(NOW), pendingMisses: [], fast: [] };
    const r = buildRound(s, c, createRng(1), NOW);
    expect(r).not.toContain('w-m0');
    expect(r).not.toContain('w-m1');
    expect(r.length).toBe(4);
  });

  it('fill uses items still being learned before reviewing learned ones', () => {
    const s = state();
    const c = bank();
    for (let i = 0; i < 30; i++) seen(s, `w-m${i}`, { level: 3 }); // learned, not due
    for (let i = 0; i < 5; i++) seen(s, `w-m${i}`, { level: 1 }); // still learning
    for (let seed = 1; seed <= 20; seed++) {
      const r = buildRound(s, c, createRng(seed), NOW);
      expect(r.sort()).toEqual(['w-m0', 'w-m1', 'w-m2', 'w-m3', 'w-m4']);
    }
  });

  it('a strong child whose words are all learned gets new words, not re-runs of known ones', () => {
    const s = state();
    const c = bank();
    for (let i = 0; i < 12; i++) seen(s, `w-m${i}`, { level: 2 });
    const r = buildRound(s, c, createRng(4), NOW);
    expect(r.length).toBe(5);
    expect(r.every((id) => !s.progress[id])).toBe(true);
  });

  it('learned items are still reviewed when nothing else is left', () => {
    const s = state();
    const c = bank().slice(0, 6);
    for (const x of c) seen(s, x.id, { level: 4 });
    expect(buildRound(s, c, createRng(1), NOW).length).toBe(5);
  });

  it('the very first night comes after 3 misses (later nights need 5)', () => {
    const s = state();
    s.night.pendingMisses = ['a', 'b'];
    expect(shouldStartNight(s, NOW, false)).toBe(false);
    s.night.pendingMisses.push('c');
    expect(shouldStartNight(s, NOW, false)).toBe(true);
    s.night.lastNightDay = '2026-12-01';
    expect(shouldStartNight(s, NOW, false)).toBe(false);
  });

  it('night triggers at pendingMisses ≥ 5', () => {
    const s = state();
    s.night.lastNightDay = '2026-12-01'; // not the first night
    s.night.pendingMisses = ['a', 'b', 'c', 'd'];
    expect(shouldStartNight(s, NOW, false)).toBe(false);
    s.night.pendingMisses.push('e');
    expect(shouldStartNight(s, NOW, false)).toBe(true);
    s.night.active = true;
    expect(shouldStartNight(s, NOW, false)).toBe(false);
  });

  it('night triggers once per day on session start when something is due', () => {
    const s = state();
    seen(s, 'w-m1', { due: NOW - MIN, lastSeen: NOW - 2 * 60 * MIN });
    expect(isSessionStart(s, NOW)).toBe(true);
    expect(shouldStartNight(s, NOW, false)).toBe(false);
    expect(shouldStartNight(s, NOW, true)).toBe(true);
    startNight(s, bank(), NOW);
    expect(s.night.active).toBe(true);
    expect(s.night.lastNightDay).toBe(todayKey(NOW));
    defeatMob(s, 'w-m1');
    expect(s.night.active).toBe(false);
    expect(shouldStartNight(s, NOW + 60 * MIN, true)).toBe(false); // same day
    expect(shouldStartNight(s, NOW + DAY, true)).toBe(true); // next day, still due
    const fresh = state();
    expect(shouldStartNight(fresh, NOW, true)).toBe(false); // nothing due
  });

  it('isSessionStart needs a 30-min gap', () => {
    const s = state();
    expect(isSessionStart(s, NOW)).toBe(false);
    seen(s, 'w-m1', { lastSeen: NOW - 10 * MIN });
    expect(isSessionStart(s, NOW)).toBe(false);
    expect(isSessionStart(s, NOW + 31 * MIN)).toBe(true);
  });

  it('startNight: misses first, then most overdue, max 6 mobs; clears used misses', () => {
    const s = state();
    const c = bank();
    s.night.pendingMisses = ['w-m0', 'w-m1', 'w-m2', 'w-m3', 'w-m4', 'w-m5', 'w-m6', 'gone'];
    for (let i = 10; i < 15; i++) seen(s, `w-m${i}`, { due: NOW - i * MIN });
    startNight(s, c, NOW);
    expect(s.night.mobs).toEqual(['w-m0', 'w-m1', 'w-m2', 'w-m3', 'w-m4', 'w-m5']);
    expect(s.night.pendingMisses).toEqual(['w-m6']);
    expect(s.night.active).toBe(true);

    const s2 = state();
    s2.night.pendingMisses = ['w-m0'];
    for (let i = 10; i < 20; i++) seen(s2, `w-m${i}`, { due: NOW - i * MIN });
    startNight(s2, c, NOW);
    expect(s2.night.mobs.length).toBe(6);
    expect(s2.night.mobs[0]).toBe('w-m0');
    expect(s2.night.mobs[1]).toBe('w-m19');
  });

  it('defeatMob ends the night with the last mob', () => {
    const s = state();
    s.night = { active: true, mobs: ['a', 'b'], lastNightDay: todayKey(NOW), pendingMisses: [], fast: [] };
    expect(defeatMob(s, 'a')).toBe(false);
    expect(s.night.active).toBe(true);
    expect(defeatMob(s, 'b')).toBe(true);
    expect(s.night.active).toBe(false);
  });
});

/** A parent list item (listId 'L1'). */
const parentWord = (id: string) => word(id, 'גן', { source: 'parent', listId: 'L1' });

describe('pruneNight (R1)', () => {
  it('removes mobs and pending misses that are not in content, returns them', () => {
    const s = state();
    s.night = { active: true, mobs: ['w-m0', 'p-1', 'w-m1'], lastNightDay: todayKey(NOW), pendingMisses: ['p-2', 'w-m2'], fast: [] };
    const removed = pruneNight(s, bank());
    expect(removed).toEqual(['p-1', 'p-2']);
    expect(s.night.mobs).toEqual(['w-m0', 'w-m1']);
    expect(s.night.pendingMisses).toEqual(['w-m2']);
    expect(s.night.active).toBe(true);
    expect(s.night.lastNightDay).toBe(todayKey(NOW));
  });

  it('is a no-op when everything is known', () => {
    const s = state();
    s.night = { active: true, mobs: ['w-m0'], lastNightDay: todayKey(NOW), pendingMisses: ['w-m1'], fast: [] };
    expect(pruneNight(s, bank())).toEqual([]);
    expect(s.night).toEqual({ active: true, mobs: ['w-m0'], lastNightDay: todayKey(NOW), pendingMisses: ['w-m1'], fast: [] });
  });

  it('list deactivated mid-night → night ends cleanly', () => {
    const s = state();
    const withList = [...bank(), parentWord('p-1'), parentWord('p-2')];
    s.night.pendingMisses = ['p-1', 'p-2', 'w-m0'];
    startNight(s, withList, NOW);
    expect(s.night.mobs).toEqual(['p-1', 'p-2', 'w-m0']);
    expect(defeatMob(s, 'w-m0')).toBe(false);
    // parent switches list L1 off: its items leave the content pool
    const removed = pruneNight(s, bank());
    expect(removed).toEqual(['p-1', 'p-2']);
    expect(s.night).toEqual({ active: false, mobs: [], lastNightDay: todayKey(NOW), pendingMisses: [], fast: [] });
    // the night really happened and ended
    expect(checkAchievements(s, NOW)).toContain('first-night');
    // and no new night today from leftovers
    expect(shouldStartNight(s, NOW, true, bank())).toBe(false);
  });

  it('ends an active night that has no mobs left even if nothing was removed', () => {
    const s = state();
    s.night = { active: true, mobs: [], lastNightDay: todayKey(NOW), pendingMisses: [], fast: [] };
    expect(pruneNight(s, bank())).toEqual([]);
    expect(s.night.active).toBe(false);
  });

  it('keeps an inactive night inactive and only prunes misses', () => {
    const s = state();
    s.night.pendingMisses = ['gone', 'w-m3'];
    expect(pruneNight(s, bank())).toEqual(['gone']);
    expect(s.night).toEqual({ active: false, mobs: [], lastNightDay: null, pendingMisses: ['w-m3'], fast: [] });
  });

  it('a removed id that is both a mob and a miss is reported once', () => {
    const s = state();
    s.night = { active: true, mobs: ['x', 'w-m0'], lastNightDay: todayKey(NOW), pendingMisses: ['x'], fast: [] };
    expect(pruneNight(s, bank())).toEqual(['x']);
  });
});

describe('no phantom nights (R8)', () => {
  it('shouldStartNight ignores due items that are not in content', () => {
    const s = state();
    seen(s, 'p-old', { due: NOW - DAY, lastSeen: NOW - 2 * 60 * MIN }); // item of a deleted list
    expect(shouldStartNight(s, NOW, true, bank())).toBe(false);
    seen(s, 'w-m1', { due: NOW - MIN, lastSeen: NOW - 2 * 60 * MIN });
    expect(shouldStartNight(s, NOW, true, bank())).toBe(true);
  });

  it('shouldStartNight counts only pending misses that are in content', () => {
    const s = state();
    s.night.pendingMisses = ['gone-1', 'gone-2', 'w-m0'];
    expect(shouldStartNight(s, NOW, false, bank())).toBe(false);
    s.night.pendingMisses.push('w-m1', 'w-m2');
    expect(shouldStartNight(s, NOW, false, bank())).toBe(true);
  });

  it('startNight with nothing to fight: no night, day not consumed, misses pruned, no first-night', () => {
    const s = state();
    s.night.pendingMisses = ['gone-1', 'gone-2', 'gone-3'];
    seen(s, 'p-old', { due: NOW - DAY });
    startNight(s, bank(), NOW);
    expect(s.night).toEqual({ active: false, mobs: [], lastNightDay: null, pendingMisses: [], fast: [] });
    expect(checkAchievements(s, NOW)).not.toContain('first-night');

    const later = state();
    later.night.lastNightDay = '2026-12-01';
    seen(later, 'p-old', { due: NOW - DAY });
    startNight(later, bank(), NOW);
    expect(later.night.lastNightDay).toBe('2026-12-01');
    expect(later.night.active).toBe(false);
  });

  it('startNight prunes stale mobs left over from an older night', () => {
    const s = state();
    s.night = { active: false, mobs: ['gone'], lastNightDay: '2026-12-01', pendingMisses: ['w-m0'], fast: [] };
    startNight(s, bank(), NOW);
    expect(s.night.mobs).toEqual(['w-m0']);
    expect(s.night.active).toBe(true);
    expect(s.night.lastNightDay).toBe(todayKey(NOW));
  });
});
