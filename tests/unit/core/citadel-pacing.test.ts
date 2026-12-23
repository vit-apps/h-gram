import { describe, expect, it } from 'vitest';
import { WORDS } from '../../../src/content/bank-words';
import { SENTENCES } from '../../../src/content/bank-sentences';
import { BIOMES } from '../../../src/content/biomes';
import {
  canStartRun, citadelPool, grantCitadelKey, openStations, recordCitadelWord, settleRun, startRun, suggestTier,
} from '../../../src/core/citadel';
import { planRound } from '../../../src/core/round-plan';
import { createRng } from '../../../src/core/rng';
import { buildRound } from '../../../src/core/scheduler';
import { bossExercises, bossReady, bossWon, recordExercise, winBoss } from '../../../src/core/progression';
import type { CitadelStation, ContentItem, ExerciseSpec, Rng, SaveState } from '../../../src/core/types';
import { CITADEL_TIERS } from '../../../src/core/types';
import { DAY, NOW, state } from './fixtures';

/**
 * Citadel pacing (spelling-advanced-gameplay §4.4) on the real word bank, with the real scheduler, mastery, bosses
 * and citadel rules. One 20-minute session a day: mining rounds of about 1 minute (as in pacing.test.ts), a boss try
 * whenever one is ready, and after every 3 rounds 2 station runs of about 2 minutes (§4.4: 3 rounds → 3 keys →
 * 2–3 runs). The station played is the open one with the fewest stars (the scroll first, until won), at the
 * suggested tier. Hearts and nights are left out (they gate both loops the same way).
 * Child model: [chance of a correct answer, chance a first answer is fast enough to fast-track].
 */
const content: ContentItem[] = [...WORDS, ...SENTENCES];
const KIDS = { strong: [0.95, 0.7], average: [0.8, 0.3], struggling: [0.65, 0.05] } as const;
type Kid = keyof typeof KIDS;
const SEEDS = [1, 2, 3];
const SESSION_MIN = 20;
const RUNS_PER_BLOCK = 2;
const RUN_MIN = 2;
const MAX_DAYS = 45;
const WORDS_PER_RUN = 5;
const SCROLL_WORDS = 20;
/** Each tier up costs this much accuracy (iron drops a scaffold, diamond drops them all: typing, hidden counts). */
const TIER_DROP = 0.1;
/** The scroll's fix pass catches about half of the slips. */
const FIX_PASS = 0.5;

interface Result {
  firstRound: number | null; firstDay: number | null; allFiveDay: number | null; scrollDay: number | null;
  mining: number; keyRuns: number; freeRuns: number; days: number; maxOpenAheadOfBosses: number; log: string[];
}

/** One station run; returns true for a won scroll. */
function playRun(s: SaveState, station: CitadelStation, pc: number, rng: Rng, now: number, free: boolean): boolean {
  const tier = suggestTier(s, station);
  const p = pc - TIER_DROP * CITADEL_TIERS.indexOf(tier);
  const pool = citadelPool(s, content, now).filter((c) => c.kind === 'word');
  if (station === 'scroll') {
    let wrong = 0;
    for (let i = 0; i < SCROLL_WORDS; i++) if (rng.next() >= p && rng.next() >= FIX_PASS) wrong += 1;
    const won = wrong <= 2;
    settleRun(s, { station, tier, lanternsLost: Math.min(3, wrong), completed: won, correctWords: SCROLL_WORDS - wrong, scrollId: 'sc-1' }, rng, now, { free });
    return won;
  }
  let lost = 0;
  let correct = 0;
  for (let i = 0; i < WORDS_PER_RUN && lost < 3; i++) {
    const ok = rng.next() < p;
    const item = pool[i];
    if (item) recordCitadelWord(s, item, ok ? 'produced' : 'wrong', station, now);
    if (ok) correct += 1; else lost += 1;
  }
  settleRun(s, { station, tier, lanternsLost: lost, completed: lost < 3, correctWords: correct }, rng, now, { free });
  return false;
}

function nextStation(s: SaveState, now: number): CitadelStation | null {
  const open = s.citadel.opened.filter((st) => canStartRun(s, st, suggestTier(s, st), now).ok);
  if (open.length === 0) return null;
  if (open.includes('scroll') && s.citadel.scrollsWon.length === 0) return 'scroll';
  const total = (st: CitadelStation) => (s.citadel.stars[st] ?? [0, 0, 0]).reduce((a, b) => a + b, 0);
  return [...open].sort((a, b) => total(a) - total(b))[0] ?? null;
}

function simulate(kid: Kid, seed: number): Result {
  const [pc, pf] = KIDS[kid];
  const rng = createRng(seed);
  const s = state();
  const res: Result = {
    firstRound: null, firstDay: null, allFiveDay: null, scrollDay: null, mining: 0, keyRuns: 0, freeRuns: 0, days: 0,
    maxOpenAheadOfBosses: 0, log: [],
  };
  const open = (day: number) => {
    for (const st of openStations(s, content)) res.log.push(`${st} d${day}`);
    res.maxOpenAheadOfBosses = Math.max(res.maxOpenAheadOfBosses, s.citadel.opened.length - s.biomes.bossesBeaten.length);
  };
  let round = 0;
  for (let day = 1; day <= MAX_DAYS && res.scrollDay === null; day++) {
    res.days = day;
    let now = NOW + (day - 1) * DAY;
    let minutes = 0;
    for (let r = 0; minutes < SESSION_MIN; r++) {
      minutes += 1;
      round += 1;
      now += 60_000;
      const plan = planRound(s, content, buildRound(s, content, rng, now), rng);
      for (const p of plan) {
        const fresh = (s.progress[p.itemId]?.seen ?? 0) === 0;
        const correct = rng.next() < pc;
        const timeMs = fresh && rng.next() < pf ? 5_000 : 15_000;
        recordExercise(s, { spec: { type: p.type, itemId: p.itemId } as ExerciseSpec, correct, timeMs, replayed: false }, now);
      }
      res.mining += 1;
      s.hearts = 5;
      s.night.pendingMisses = [];
      if (bossReady(s, content, BIOMES)) {
        const right = bossExercises(s, content, rng).filter(() => rng.next() < pc).length;
        if (bossWon(right)) { winBoss(s, BIOMES); res.log.push(`boss d${day}`); }
      }
      open(day);
      grantCitadelKey(s);
      if (res.firstRound === null && s.citadel.opened.length > 0) { res.firstRound = round; res.firstDay = day; }
      if (r % 3 !== 2) continue;
      for (let k = 0; k < RUNS_PER_BLOCK && res.scrollDay === null; k++) {
        const st = nextStation(s, now);
        if (!st) break;
        const { free } = startRun(s, st, suggestTier(s, st), now);
        if (free) res.freeRuns += 1; else res.keyRuns += 1;
        minutes += RUN_MIN;
        now += RUN_MIN * 60_000;
        if (playRun(s, st, pc, rng, now, free)) { res.scrollDay = day; res.log.push(`scroll won d${day}`); }
        open(day);
        if (res.allFiveDay === null && s.citadel.opened.length >= 5) res.allFiveDay = day;
      }
      if (res.allFiveDay === null && s.citadel.opened.length >= 5) res.allFiveDay = day;
    }
  }
  return res;
}

const cache = new Map<Kid, Result[]>();
const runs = (kid: Kid) => {
  if (!cache.has(kid)) cache.set(kid, SEEDS.map((seed) => simulate(kid, seed)));
  return cache.get(kid) as Result[];
};
/** Mean over the seeds; a run that never got there counts as MAX_DAYS + 1 (or 999 rounds). */
const mean = (kid: Kid, f: (r: Result) => number | null, miss = MAX_DAYS + 1) =>
  runs(kid).reduce((a, r) => a + (f(r) ?? miss), 0) / SEEDS.length;
const why = (kid: Kid) => runs(kid).map((r) => r.log.join(' ')).join('\n');

describe('citadel pacing (gameplay §4.4)', () => {
  it('strong reader: station 1 in session 1 (about round 11), all 5 by about session 4–7, a scroll won in week 1–2', () => {
    expect(mean('strong', (r) => r.firstRound, 999), why('strong')).toBeLessThanOrEqual(15);
    expect(mean('strong', (r) => r.firstDay), why('strong')).toBe(1);
    expect(mean('strong', (r) => r.allFiveDay), why('strong')).toBeLessThanOrEqual(8);
    const scroll = mean('strong', (r) => r.scrollDay);
    expect(scroll, why('strong')).toBeGreaterThanOrEqual(5);
    expect(scroll, why('strong')).toBeLessThanOrEqual(14);
  });

  it('average reader: station 1 in session 2–3 (about round 33), all 5 in about week 3–4, a scroll in about week 4', () => {
    const first = mean('average', (r) => r.firstDay);
    expect(first, why('average')).toBeGreaterThanOrEqual(2);
    expect(first, why('average')).toBeLessThanOrEqual(4);
    const all = mean('average', (r) => r.allFiveDay);
    expect(all, why('average')).toBeGreaterThanOrEqual(14);
    expect(all, why('average')).toBeLessThanOrEqual(30);
    const scroll = mean('average', (r) => r.scrollDay);
    expect(scroll, why('average')).toBeGreaterThanOrEqual(18);
    expect(scroll, why('average')).toBeLessThanOrEqual(35);
  });

  it('struggling reader: station 1 in about session 4–5; the rest follows the bosses (fast lanes never run ahead)', () => {
    const first = mean('struggling', (r) => r.firstDay);
    expect(first, why('struggling')).toBeGreaterThanOrEqual(3);
    expect(first, why('struggling')).toBeLessThanOrEqual(7);
    for (const r of runs('struggling')) expect(r.maxOpenAheadOfBosses, r.log.join(' ')).toBeLessThanOrEqual(1);
  });

  it('keys keep mining the core loop: key runs never outnumber mining rounds; the citadel is about half the time', () => {
    for (const kid of Object.keys(KIDS) as Kid[]) {
      for (const r of runs(kid)) {
        expect(r.keyRuns).toBeLessThanOrEqual(r.mining);
        expect(r.freeRuns).toBeLessThanOrEqual(r.days * 6);
      }
      const all = runs(kid);
      const citadel = all.reduce((a, r) => a + (r.keyRuns + r.freeRuns) * RUN_MIN, 0);
      const mining = all.reduce((a, r) => a + r.mining, 0);
      const share = citadel / (citadel + mining);
      expect(share, kid).toBeLessThanOrEqual(0.62);
    }
  });
});
