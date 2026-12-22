import { describe, expect, it } from 'vitest';
import type { ItemRef, SaveState } from '../../../src/core/types';
import { FAST_MOB, isFastMob, pickFastMobs } from '../../../src/core/timer';
import { defeatMob, dueItems, pruneNight, shouldStartNight, startNight } from '../../../src/core/scheduler';
import { todayKey } from '../../../src/core/state';
import { DAY, MIN, NOW, state } from './fixtures';

const DAY1 = '2026-12-13';

/** A state that already had a night on this island (so fast mobs are possible). */
function veteran(): SaveState {
  const s = state();
  s.night.lastNightDay = '2026-12-01';
  return s;
}

function setLevel(s: SaveState, id: string, level: number, extra: Partial<SaveState['progress'][string]> = {}): void {
  s.progress[id] = { level, box: 1, due: NOW + DAY, streak: 0, seen: 3, correct: 2, wrong: 1, lastSeen: NOW - DAY, ...extra };
}

/** Ids for which the 1-in-3 roll hits (or misses) on `day` (found through the public API, single-mob nights). */
function idsWhere(hit: boolean, n: number, day = DAY1, prefix = 'w-x'): string[] {
  const out: string[] = [];
  for (let i = 0; out.length < n; i++) {
    const s = veteran();
    const id = `${prefix}${i}`;
    setLevel(s, id, 1);
    if ((pickFastMobs(s, [id], day).length === 1) === hit) out.push(id);
  }
  return out;
}

describe('pickFastMobs (gameplay §4.1)', () => {
  it('is deterministic for (itemId, nightDay)', () => {
    const mobs = ['w-a', 'w-b', 'm-add.2', 'f-3x7', 's-run'];
    const a = veteran();
    const b = veteran();
    for (const id of mobs) { setLevel(a, id, 1); setLevel(b, id, 1); }
    expect(pickFastMobs(a, mobs, DAY1)).toEqual(pickFastMobs(b, mobs, DAY1));
    expect(pickFastMobs(a, mobs, DAY1)).toEqual(pickFastMobs(a, mobs, DAY1));
  });

  it('about 1 in 3 over 3,000 ids (between 28% and 38%), on several days', () => {
    for (const day of [DAY1, '2026-12-14', '2027-01-01']) {
      let fast = 0;
      for (let i = 0; i < 3000; i++) {
        const s = veteran();
        const id = i % 2 ? `w-word${i}` : `f-${2 + (i % 8)}x${i}`;
        setLevel(s, id, 1);
        fast += pickFastMobs(s, [id], day).length;
      }
      expect(fast / 3000).toBeGreaterThan(0.28);
      expect(fast / 3000).toBeLessThan(0.38);
    }
  });

  it('the same item is fast on some nights and not on others', () => {
    let fastNights = 0;
    for (let d = 1; d <= 60; d++) {
      const s = veteran();
      setLevel(s, 'w-shulchan', 1);
      const day = todayKey(NOW + d * DAY);
      fastNights += pickFastMobs(s, ['w-shulchan'], day).length;
    }
    expect(fastNights).toBeGreaterThan(5);
    expect(fastNights).toBeLessThan(55);
  });

  it('never on the island\'s first-ever night', () => {
    const s = state(); // lastNightDay null
    const ids = idsWhere(true, 6);
    for (const id of ids) setLevel(s, id, 2);
    expect(pickFastMobs(s, ids, DAY1)).toEqual([]);
  });

  it('never for a level-0 item (word missing-letter, math guided, fact-choose) or an unseen one', () => {
    const s = veteran();
    const ids = idsWhere(true, 2);
    setLevel(s, ids[0] as string, 0);
    // ids[1] has no progress at all
    expect(pickFastMobs(s, ids, DAY1)).toEqual([]);
    setLevel(s, ids[1] as string, 1);
    expect(pickFastMobs(s, ids, DAY1)).toEqual([ids[1]]);
  });

  it('at most 2 per night, the first in mob order', () => {
    const s = veteran();
    const ids = idsWhere(true, 6);
    for (const id of ids) setLevel(s, id, 1);
    expect(FAST_MOB.maxPerNight).toBe(2);
    expect(pickFastMobs(s, ids, DAY1)).toEqual(ids.slice(0, 2));
  });

  it('≥ 3 mobs and none qualifying → the highest-level mob is forced fast', () => {
    const s = veteran();
    const ids = idsWhere(false, 4);
    setLevel(s, ids[0] as string, 1);
    setLevel(s, ids[1] as string, 3);
    setLevel(s, ids[2] as string, 2);
    setLevel(s, ids[3] as string, 3);
    expect(pickFastMobs(s, ids.slice(0, 3), DAY1)).toEqual([ids[1]]);
    // ties: the first in mob order
    expect(pickFastMobs(s, ids, DAY1)).toEqual([ids[1]]);
  });

  it('the force rule never picks a level-0 mob', () => {
    const s = veteran();
    const ids = idsWhere(false, 4);
    for (const id of ids) setLevel(s, id, 0);
    expect(pickFastMobs(s, ids, DAY1)).toEqual([]);
    setLevel(s, ids[3] as string, 1);
    expect(pickFastMobs(s, ids, DAY1)).toEqual([ids[3]]);
  });

  it('a level-0 item that rolls fast does not count as qualifying (the force rule still applies)', () => {
    const s = veteran();
    const [hit] = idsWhere(true, 1);
    const miss = idsWhere(false, 2);
    setLevel(s, hit as string, 0);
    setLevel(s, miss[0] as string, 1);
    setLevel(s, miss[1] as string, 2);
    expect(pickFastMobs(s, [hit as string, ...miss], DAY1)).toEqual([miss[1]]);
  });

  it('fewer than 3 mobs and none qualifying → no fast mob', () => {
    const s = veteran();
    const ids = idsWhere(false, 2);
    for (const id of ids) setLevel(s, id, 2);
    expect(pickFastMobs(s, ids, DAY1)).toEqual([]);
  });

  it('works with word ids and math ids alike', () => {
    const w = idsWhere(true, 1, DAY1, 'w-');
    const m = idsWhere(true, 1, DAY1, 'm-add.');
    const f = idsWhere(true, 1, DAY1, 'f-3x');
    const s = veteran();
    for (const id of [...w, ...m, ...f]) setLevel(s, id, 1);
    expect(pickFastMobs(s, [...m, ...f], DAY1)).toEqual([...m, ...f]);
    expect(pickFastMobs(s, [...w, ...m], DAY1)).toEqual([...w, ...m]);
  });

  it('with timers off no mob is fast', () => {
    const s = veteran();
    s.settings.timers = false;
    const ids = idsWhere(true, 3);
    for (const id of ids) setLevel(s, id, 2);
    expect(pickFastMobs(s, ids, DAY1)).toEqual([]);
  });

  it('duplicate mob ids never give duplicate fast ids', () => {
    const s = veteran();
    const [id] = idsWhere(true, 1);
    setLevel(s, id as string, 1);
    expect(pickFastMobs(s, [id as string, id as string, id as string], DAY1)).toEqual([id]);
  });

  it('property: fast ⊆ mobs, ≤ 2, never level 0, nothing on a first night', () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    for (let run = 0; run < 500; run++) {
      const s = rnd() < 0.2 ? state() : veteran();
      const n = Math.floor(rnd() * 7);
      const mobs = Array.from({ length: n }, (_, i) => (rnd() < 0.5 ? `w-r${run}-${i}` : `m-add.${run}${i}`));
      for (const id of mobs) if (rnd() < 0.9) setLevel(s, id, Math.floor(rnd() * 4));
      const fast = pickFastMobs(s, mobs, todayKey(NOW + run * DAY));
      expect(fast.length).toBeLessThanOrEqual(FAST_MOB.maxPerNight);
      expect(new Set(fast).size).toBe(fast.length);
      for (const id of fast) {
        expect(mobs).toContain(id);
        expect(s.progress[id]?.level ?? 0).toBeGreaterThan(0);
      }
      if (s.night.lastNightDay === null) expect(fast).toEqual([]);
      // after the first night, a night of ≥ 3 mobs with any level ≥ 1 always has a fast one
      const anyEligible = mobs.some((id) => (s.progress[id]?.level ?? 0) > 0);
      if (s.night.lastNightDay !== null && mobs.length >= FAST_MOB.forceFromMobs && anyEligible) {
        expect(fast.length).toBeGreaterThan(0);
      }
    }
  });
});

describe('night.fast through the scheduler', () => {
  const pool = (ids: string[]): ItemRef[] => ids.map((id) => ({ id }));

  it('startNight fills night.fast with pickFastMobs(mobs, today)', () => {
    const s = veteran();
    const ids = idsWhere(true, 2, todayKey(NOW));
    const others = idsWhere(false, 2, todayKey(NOW), 'w-y');
    for (const id of [...ids, ...others]) setLevel(s, id, 1);
    s.night.pendingMisses = [...others, ...ids];
    startNight(s, pool([...ids, ...others]), NOW);
    expect(s.night.active).toBe(true);
    expect(s.night.mobs).toEqual([...others, ...ids]);
    expect(s.night.fast).toEqual(ids);
    expect(s.night.lastNightDay).toBe(todayKey(NOW));
  });

  it('the island\'s first night has no fast mobs (and the next night can)', () => {
    const s = state();
    const ids = idsWhere(true, 3, todayKey(NOW));
    for (const id of ids) setLevel(s, id, 2);
    s.night.pendingMisses = [...ids];
    startNight(s, pool(ids), NOW);
    expect(s.night.active).toBe(true);
    expect(s.night.fast).toEqual([]);
    for (const id of ids) defeatMob(s, id);
    expect(s.night.active).toBe(false);

    const later = NOW + 2 * DAY;
    const ids2 = idsWhere(true, 2, todayKey(later), 'w-z');
    for (const id of ids2) setLevel(s, id, 1);
    s.night.pendingMisses = [...ids2];
    startNight(s, pool(ids2), later);
    expect(s.night.fast).toEqual(ids2);
  });

  it('an empty night leaves fast empty', () => {
    const s = veteran();
    s.night.fast = ['stale'];
    startNight(s, pool([]), NOW);
    expect(s.night.active).toBe(false);
    expect(s.night.fast).toEqual([]);
  });

  it('defeatMob drops the id from fast; fast ⊆ mobs after every defeat', () => {
    const s = veteran();
    const ids = idsWhere(true, 3, todayKey(NOW));
    for (const id of ids) setLevel(s, id, 1);
    s.night.pendingMisses = [...ids];
    startNight(s, pool(ids), NOW);
    expect(s.night.fast).toEqual(ids.slice(0, 2));
    defeatMob(s, ids[0] as string);
    expect(s.night.fast).toEqual([ids[1]]);
    for (const id of s.night.fast) expect(s.night.mobs).toContain(id);
    defeatMob(s, ids[2] as string);
    expect(s.night.fast).toEqual([ids[1]]);
    expect(defeatMob(s, ids[1] as string)).toBe(true);
    expect(s.night.fast).toEqual([]);
  });

  it('defeating a mob that is not fast leaves fast untouched', () => {
    const s = veteran();
    s.night = { active: true, mobs: ['w-a', 'w-b'], lastNightDay: todayKey(NOW), pendingMisses: [], fast: ['w-b'] };
    defeatMob(s, 'w-a');
    expect(s.night.fast).toEqual(['w-b']);
  });

  it('pruneNight keeps fast ⊆ mobs', () => {
    const s = veteran();
    s.night = { active: true, mobs: ['w-a', 'p-1', 'm-add.2'], lastNightDay: todayKey(NOW), pendingMisses: [], fast: ['p-1', 'm-add.2'] };
    pruneNight(s, pool(['w-a', 'm-add.2']));
    expect(s.night.mobs).toEqual(['w-a', 'm-add.2']);
    expect(s.night.fast).toEqual(['m-add.2']);
  });

  it('pruning with the union pool keeps math mobs and their fast flag (Review Focus #2)', () => {
    const s = veteran();
    s.night = { active: true, mobs: ['m-add.1', 'f-2x5'], lastNightDay: todayKey(NOW), pendingMisses: ['m-sub.1'], fast: ['f-2x5'] };
    const union = pool(['w-a', 'w-b', 'm-add.1', 'f-2x5', 'm-sub.1']);
    expect(pruneNight(s, union)).toEqual([]);
    expect(s.night).toEqual({ active: true, mobs: ['m-add.1', 'f-2x5'], lastNightDay: todayKey(NOW), pendingMisses: ['m-sub.1'], fast: ['f-2x5'] });
  });

  it('a night pruned to nothing also clears fast', () => {
    const s = veteran();
    s.night = { active: true, mobs: ['p-1'], lastNightDay: todayKey(NOW), pendingMisses: [], fast: ['p-1'] };
    pruneNight(s, pool(['w-a']));
    expect(s.night.active).toBe(false);
    expect(s.night.fast).toEqual([]);
  });

  it('night functions take plain ItemRefs (math catalog items)', () => {
    const s = veteran();
    setLevel(s, 'm-add.1', 1, { due: NOW - 5 * MIN });
    setLevel(s, 'f-2x5', 1, { due: NOW - 10 * MIN });
    setLevel(s, 'w-a', 1, { due: NOW - 20 * MIN }); // a word item: not in the math pool
    const mathPool = pool(['m-add.1', 'f-2x5', 'm-add.2']);
    expect(dueItems(s, mathPool, NOW)).toEqual(['f-2x5', 'm-add.1']);
    expect(shouldStartNight(s, NOW, true, mathPool)).toBe(true);
    startNight(s, mathPool, NOW);
    expect(s.night.mobs).toEqual(['f-2x5', 'm-add.1']);
    for (const id of s.night.fast) expect(s.night.mobs).toContain(id);
  });

  it('a reload (JSON round trip) keeps the same fast mobs', () => {
    const s = veteran();
    const ids = idsWhere(true, 1, todayKey(NOW));
    const rest = idsWhere(false, 3, todayKey(NOW), 'w-q');
    for (const id of [...ids, ...rest]) setLevel(s, id, 1);
    s.night.pendingMisses = [...rest, ...ids];
    startNight(s, pool([...rest, ...ids]), NOW);
    const reloaded = JSON.parse(JSON.stringify(s)) as SaveState;
    expect(reloaded.night.fast).toEqual(s.night.fast);
    // the stored list wins even if levels change during the night
    for (const id of rest) setLevel(reloaded, id, 0);
    for (const id of s.night.fast) expect(isFastMob(reloaded, id)).toBe(true);
  });
});

describe('isFastMob (what the world and the fight header show)', () => {
  it('true only for a fast id of an active night with timers on', () => {
    const s = veteran();
    s.night = { active: true, mobs: ['w-a', 'w-b'], lastNightDay: todayKey(NOW), pendingMisses: [], fast: ['w-a'] };
    expect(isFastMob(s, 'w-a')).toBe(true);
    expect(isFastMob(s, 'w-b')).toBe(false);
    expect(isFastMob(s, 'w-c')).toBe(false);
    s.settings.timers = false;
    expect(isFastMob(s, 'w-a')).toBe(false); // the parent switch turns the marking off mid-night
    s.settings.timers = true;
    s.night.active = false;
    expect(isFastMob(s, 'w-a')).toBe(false);
  });

  it('a save without night.fast (old shape) has no fast mobs', () => {
    const s = veteran();
    s.night = { active: true, mobs: ['w-a'], lastNightDay: todayKey(NOW), pendingMisses: [] } as unknown as SaveState['night'];
    expect(isFastMob(s, 'w-a')).toBe(false);
    expect(defeatMob(s, 'w-a')).toBe(true);
    expect(s.night.fast).toEqual([]);
  });
});
