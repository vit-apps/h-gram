import { describe, expect, it } from 'vitest';
import {
  activeEvents, buildEventPuzzle, dailyEventReady, dayNumber, EVENT_REWARD, EVENTS, eventPool, eventsOf, eventsVisible,
  finishEvent, grantBossMap, offerDailyEvent, type EventOffer,
} from '../../../src/core/events';
import { nextGoal } from '../../../src/core/goals';
import { newProgress } from '../../../src/core/mastery';
import { createRng } from '../../../src/core/rng';
import { todayKey } from '../../../src/core/state';
import { WORDS } from '../../../src/content/bank-words';
import type { ContentItem, SaveState, WordItem } from '../../../src/core/types';
import { BIOMES, DAY, NOW, RECIPES, sentence, state, word } from './fixtures';

/** Real meadow words that pass the event filter, so the puzzles can really be built. */
const MEADOW: WordItem[] = WORDS.filter((w) => w.biome === 'meadow' && /^[א-ת]{3,6}$/.test(w.text) && w.hint && !w.variants?.length);

function know(s: SaveState, items: readonly ContentItem[], level = 1): void {
  for (const c of items) s.progress[c.id] = { ...newProgress(NOW - DAY), seen: 2, correct: 1, level, due: NOW + DAY, lastSeen: NOW - DAY };
}

function playedRound(s: SaveState, now = NOW, n = 5): void {
  s.stats.daily.push({ day: todayKey(now), exercises: n, correct: n, minutes: 1 });
}

function ready(n = 30): { s: SaveState; content: ContentItem[] } {
  const s = state();
  const content = MEADOW.slice(0, n);
  know(s, content);
  playedRound(s);
  return { s, content };
}

describe('daily event: when it is offered', () => {
  it('is offered after the first full round of the day', () => {
    const { s, content } = ready();
    expect(dailyEventReady(s, content, NOW)).not.toBeNull();
  });

  it('not before the first round of the day', () => {
    const { s, content } = ready();
    s.stats.daily = [];
    expect(dailyEventReady(s, content, NOW)).toBeNull();
    playedRound(s, NOW, 4);
    expect(dailyEventReady(s, content, NOW)).toBeNull();
    s.stats.daily = [{ day: todayKey(NOW - DAY), exercises: 40, correct: 40, minutes: 5 }];
    expect(dailyEventReady(s, content, NOW)).toBeNull();
  });

  it('not during night, nor at 0 hearts', () => {
    const { s, content } = ready();
    s.night.active = true;
    s.night.mobs = [content[0]!.id];
    expect(dailyEventReady(s, content, NOW)).toBeNull();
    expect(eventsVisible(s)).toBe(false);
    s.night.active = false;
    s.night.mobs = [];
    s.hearts = 0;
    expect(dailyEventReady(s, content, NOW)).toBeNull();
    expect(eventsVisible(s)).toBe(false);
  });

  it(`not with fewer than ${EVENTS.minPool} pool words`, () => {
    const { s, content } = ready(EVENTS.minPool - 1);
    expect(dailyEventReady(s, content, NOW)).toBeNull();
    const more = ready(EVENTS.minPool);
    expect(dailyEventReady(more.s, more.content, NOW)).not.toBeNull();
  });

  it('only once per day; again the next day', () => {
    const { s, content } = ready();
    const offer = offerDailyEvent(s, content, NOW, createRng(1));
    expect(offer).toMatchObject({ source: 'daily', day: todayKey(NOW) });
    expect(eventsOf(s).lastDailyDay).toBe(todayKey(NOW));
    expect(eventsOf(s).pending).toHaveLength(1);
    expect(dailyEventReady(s, content, NOW + 60_000)).toBeNull();
    expect(offerDailyEvent(s, content, NOW + 60_000, createRng(2))).toBeNull();
    expect(eventsOf(s).pending).toHaveLength(1);
    playedRound(s, NOW + DAY);
    expect(dailyEventReady(s, content, NOW + DAY)).not.toBeNull();
  });

  it('rotation is stable by day: secret word → letter chest → crossword', () => {
    const { s, content } = ready(60);
    const kinds: string[] = [];
    for (let d = 0; d < 6; d++) {
      const now = NOW + d * DAY;
      playedRound(s, now);
      const k = dailyEventReady(s, content, now);
      expect(dailyEventReady(s, content, now + 3 * 3600_000)).toBe(k);
      kinds.push(k as string);
    }
    const start = EVENTS.rotation.indexOf(kinds[0] as (typeof EVENTS.rotation)[number]);
    expect(kinds).toEqual([0, 1, 2, 3, 4, 5].map((d) => EVENTS.rotation[(start + d) % 3]));
    expect(EVENTS.rotation).toEqual(['secret-word', 'letter-chest', 'crossword']);
    expect(kinds[0]).toBe(EVENTS.rotation[dayNumber(NOW) % 3]);
  });

  it(`at most ${EVENTS.maxPending} offers wait`, () => {
    const { s, content } = ready();
    grantBossMap(s, NOW, createRng(1));
    grantBossMap(s, NOW, createRng(2));
    expect(dailyEventReady(s, content, NOW)).toBeNull();
    expect(grantBossMap(s, NOW, createRng(3))).toBeNull();
    expect(eventsOf(s).pending).toHaveLength(2);
  });
});

describe('offers: expiry and boss maps', () => {
  it('an expired daily offer is dropped; a boss map is kept', () => {
    const { s, content } = ready();
    offerDailyEvent(s, content, NOW, createRng(1));
    const map = grantBossMap(s, NOW, createRng(2));
    expect(map).toMatchObject({ kind: 'crossword', source: 'boss' });
    expect(activeEvents(s, NOW)).toHaveLength(2);
    expect(activeEvents(s, NOW + DAY)).toEqual([map]);
    expect(eventsOf(s).pending).toEqual([map]);
  });

  it('a boss map makes room by dropping a waiting daily offer', () => {
    const { s, content } = ready();
    offerDailyEvent(s, content, NOW, createRng(1));
    grantBossMap(s, NOW, createRng(2));
    grantBossMap(s, NOW, createRng(3));
    expect(eventsOf(s).pending.map((o) => o.source)).toEqual(['boss', 'boss']);
  });

  it('a new save starts with no events', () => {
    expect((state() as SaveState & { events?: unknown }).events).toEqual({ lastDailyDay: null, pending: [], done: {} });
  });

  it('old saves without events get the default lazily', () => {
    const s = state() as SaveState & { events?: unknown };
    delete (s as any).events;
    expect(eventsOf(s as SaveState)).toEqual({ lastDailyDay: null, pending: [], done: {} });
  });

  it('the goal chip points at a waiting event after night and a ready boss', () => {
    const { s, content } = ready();
    expect(nextGoal(s, content, BIOMES, RECIPES, NOW).kind).not.toBe('event');
    grantBossMap(s, NOW, createRng(1));
    expect(nextGoal(s, content, BIOMES, RECIPES, NOW)).toEqual({ kind: 'event', event: 'crossword' });
    s.night.active = true;
    s.night.mobs = [content[0]!.id];
    expect(nextGoal(s, content, BIOMES, RECIPES, NOW).kind).toBe('night');
  });
});

describe('eventPool', () => {
  const base = (): { s: SaveState; content: ContentItem[] } => {
    const content: ContentItem[] = [
      word('w-a', 'חתול', { hint: 'רמז' }),
      word('w-b', 'כלב', { hint: 'רמז' }),
      word('w-c', 'כלב', { hint: 'רמז', id: 'w-c' }),
      word('w-space', 'בית ספר', { hint: 'רמז' }),
      word('w-geresh', 'צ׳יפס', { hint: 'רמז' }),
      word('w-maqaf', 'בית־ספר', { hint: 'רמז' }),
      word('w-hyphen', 'אל-על', { hint: 'רמז' }),
      word('w-short', 'גן', { hint: 'רמז' }),
      word('w-long', 'מטוסאות', { hint: 'רמז' }),
      word('w-nohint', 'פרה'),
      word('w-unknown', 'סוס', { hint: 'רמז' }),
      word('w-mom', 'אמא', { hint: 'רמז', variants: ['אימא'] }),
      word('w-locked', 'גמל', { hint: 'רמז', biome: 'desert' }),
      word('w-mob', 'דובי', { hint: 'רמז' }),
      word('w-excl', 'ענן', { hint: 'רמז' }),
      word('p-l1-0', 'שושנה', { hint: 'רמז', source: 'parent', listId: 'l1' }),
      word('p-l2-0', 'חרצית', { hint: 'רמז', source: 'parent', listId: 'l2' }),
      sentence('s-a', 'החתול שותה', ['שותה']),
    ];
    const s = state();
    know(s, content.filter((c) => c.id !== 'w-unknown'));
    s.parentLists = [
      { id: 'l1', title: 'א', createdAt: NOW, active: true, items: [], questDone: false },
      { id: 'l2', title: 'ב', createdAt: NOW, active: false, items: [], questDone: false },
    ];
    s.night.mobs = ['w-mob'];
    return { s, content };
  };

  it('keeps only known single words of 3–6 Hebrew letters with a hint, from unlocked biomes or active lists', () => {
    const { s, content } = base();
    const ids = eventPool(s, content, NOW, ['w-excl']).map((w) => w.id).sort();
    expect(ids).toEqual(['p-l1-0', 'w-a', 'w-b', 'w-mom'].sort());
  });

  it('de-duplicates by text (two כלב items never both appear)', () => {
    const { s, content } = base();
    const texts = eventPool(s, content, NOW, []).map((w) => w.text);
    expect(texts.filter((t) => t === 'כלב')).toHaveLength(1);
    expect(new Set(texts).size).toBe(texts.length);
  });

  it('crossword and secret-word pools drop items with variants; the letter chest keeps them', () => {
    const { s, content } = base();
    expect(eventPool(s, content, NOW, [], 'crossword').some((w) => w.id === 'w-mom')).toBe(false);
    expect(eventPool(s, content, NOW, [], 'secret-word').some((w) => w.id === 'w-mom')).toBe(false);
    expect(eventPool(s, content, NOW, [], 'letter-chest').some((w) => w.id === 'w-mom')).toBe(true);
  });

  it('weaker and overdue words come first', () => {
    const s = state();
    const content = MEADOW.slice(0, 4);
    know(s, content, 4);
    s.progress[content[2]!.id]!.level = 1;
    s.progress[content[3]!.id]!.due = NOW - DAY;
    const ids = eventPool(s, content, NOW, []).map((w) => w.id);
    expect(ids.slice(0, 2)).toEqual([content[3]!.id, content[2]!.id]);
  });
});

describe('buildEventPuzzle', () => {
  const offer = (kind: EventOffer['kind'], seed: number): EventOffer => ({ kind, source: 'daily', day: todayKey(NOW), seed });

  it('rebuilds the same puzzle from the same seed', () => {
    const { s, content } = ready(60);
    for (const k of EVENTS.rotation) {
      const a = buildEventPuzzle(offer(k, 42), s, content, [], NOW);
      expect(a).not.toBeNull();
      expect(buildEventPuzzle(offer(k, 42), s, content, [], NOW)).toEqual(a);
    }
  });

  it('each kind builds its own puzzle on a good pool', () => {
    const { s, content } = ready(80);
    for (const k of EVENTS.rotation) expect(buildEventPuzzle(offer(k, 7), s, content, [], NOW)?.kind).toBe(k);
  });

  it('falls back crossword → letter chest → secret word', () => {
    const s = state();
    // one 4-letter word and nothing that crosses or fits inside it
    const content = [word('w-1', 'חתול', { hint: 'רמז' })];
    know(s, content);
    expect(buildEventPuzzle(offer('crossword', 1), s, content, [], NOW)?.kind).toBe('secret-word');
    expect(buildEventPuzzle(offer('letter-chest', 1), s, content, [], NOW)?.kind).toBe('secret-word');
    expect(buildEventPuzzle(offer('crossword', 1), state(), content, [], NOW)).toBeNull();
  });

  it('never uses excluded ids or tonight’s mobs', () => {
    const { s, content } = ready(60);
    const exclude = content.slice(0, 30).map((c) => c.id);
    s.night.mobs = content.slice(30, 40).map((c) => c.id);
    const banned = new Set([...exclude, ...s.night.mobs]);
    for (let seed = 1; seed < 15; seed++) {
      for (const k of EVENTS.rotation) {
        const p = buildEventPuzzle(offer(k, seed), s, content, exclude, NOW);
        const ids = !p ? [] : p.kind === 'crossword' ? p.crossword.entries.map((e) => e.itemId)
          : p.kind === 'secret-word' ? [p.secret.itemId] : p.chest.targets.map((t) => t.itemId);
        for (const id of ids) expect(banned.has(id)).toBe(false);
      }
    }
  });
});

describe('finishEvent: words and the chest', () => {
  const sum = (drops: { id: string; count: number }[], id: string) => drops.filter((d) => d.id === id).reduce((a, d) => a + d.count, 0);
  const commons = (drops: { id: string; count: number }[]) =>
    drops.filter((d) => !['emerald', 'apple', 'iron', 'gold', 'diamond'].includes(d.id)).reduce((a, d) => a + d.count, 0);

  function setup(kind: EventOffer['kind'], source: EventOffer['source'] = 'daily') {
    const { s, content } = ready();
    const offer: EventOffer = { kind, source, day: todayKey(NOW), seed: 5 };
    eventsOf(s).pending.push(offer);
    return { s, content, offer };
  }

  it('clean secret word: emerald, apple, a rare and a common ×2 for the word; +2 XP', () => {
    const { s, content, offer } = setup('secret-word');
    const id = content[0]!.id;
    const before = s.progress[id]!.correct;
    const r = finishEvent(s, offer, [{ itemId: id, outcome: 'correct' }], NOW, createRng(3));
    expect(r.clean).toBe(true);
    expect(sum(r.drops, 'emerald')).toBe(EVENT_REWARD.emerald);
    expect(sum(r.drops, 'apple')).toBe(EVENT_REWARD.apple);
    expect(sum(r.drops, 'iron')).toBe(2);
    expect(commons(r.drops)).toBe(EVENT_REWARD.commonPerCorrect);
    expect(r.xp).toBe(2);
    expect(s.progress[id]!.correct).toBe(before + 1);
    expect(s.inventory.emerald).toBe(1);
    expect(eventsOf(s).pending).toEqual([]);
    expect(eventsOf(s).done['secret-word']).toBe(1);
  });

  it('unsolved secret word: the emerald is still given (plus common ×3, no apple), the word becomes a pending miss', () => {
    const { s, content, offer } = setup('secret-word');
    const id = content[0]!.id;
    const r = finishEvent(s, offer, [{ itemId: id, outcome: 'miss' }], NOW, createRng(3));
    expect(r.clean).toBe(false);
    expect(sum(r.drops, 'emerald')).toBe(1);
    expect(commons(r.drops)).toBe(EVENT_REWARD.unsolvedCommon);
    expect(s.night.pendingMisses).toContain(id);
    expect(s.hearts).toBe(5);
  });

  it('crossword with one reveal is still clean; with two it is not', () => {
    const one = setup('crossword');
    const ids = one.content.slice(0, 4).map((c) => c.id);
    const r1 = finishEvent(one.s, one.offer, ids.map((itemId, i) => ({ itemId, outcome: i === 0 ? 'miss' : 'correct' })), NOW, createRng(1));
    expect(r1.clean).toBe(true);
    expect(commons(r1.drops)).toBe(3 * EVENT_REWARD.commonPerCorrect);
    const two = setup('crossword');
    const r2 = finishEvent(two.s, two.offer, ids.map((itemId, i) => ({ itemId, outcome: i < 2 ? 'miss' : 'correct' })), NOW, createRng(1));
    expect(r2.clean).toBe(false);
    expect(sum(r2.drops, 'iron') + sum(r2.drops, 'gold') + sum(r2.drops, 'diamond')).toBe(0);
    expect(sum(r2.drops, 'emerald')).toBe(1);
  });

  it('letter chest is clean only when every word was found', () => {
    const a = setup('letter-chest');
    const ids = a.content.slice(0, 3).map((c) => c.id);
    expect(finishEvent(a.s, a.offer, ids.map((itemId) => ({ itemId, outcome: 'correct' })), NOW, createRng(1)).clean).toBe(true);
    const b = setup('letter-chest');
    expect(finishEvent(b.s, b.offer, ids.map((itemId, i) => ({ itemId, outcome: i ? 'correct' : 'miss' })), NOW, createRng(1)).clean).toBe(false);
  });

  it('the rare grows with the biomes: iron ×2, gold, diamond; the boss map adds one more', () => {
    const rareOf = (unlocked: SaveState['biomes']['unlocked'], source: EventOffer['source']) => {
      const { s, content, offer } = setup('secret-word', source);
      s.biomes.unlocked = unlocked;
      const r = finishEvent(s, offer, [{ itemId: content[0]!.id, outcome: 'correct' }], NOW, createRng(1));
      return { iron: sum(r.drops, 'iron'), gold: sum(r.drops, 'gold'), diamond: sum(r.drops, 'diamond') };
    };
    expect(rareOf(['meadow'], 'daily')).toEqual({ iron: 2, gold: 0, diamond: 0 });
    expect(rareOf(['meadow', 'forest'], 'daily')).toEqual({ iron: 0, gold: 1, diamond: 0 });
    expect(rareOf(['meadow', 'forest', 'desert'], 'daily')).toEqual({ iron: 0, gold: 0, diamond: 1 });
    expect(rareOf(['meadow', 'forest'], 'boss')).toEqual({ iron: 0, gold: 2, diamond: 0 });
  });

  it('the boss map gives its extra rare even when not clean', () => {
    const { s, content, offer } = setup('crossword', 'boss');
    const r = finishEvent(s, offer, content.slice(0, 4).map((c) => ({ itemId: c.id, outcome: 'miss' as const })), NOW, createRng(1));
    expect(sum(r.drops, 'iron')).toBe(2);
  });

  it('is deterministic for a given seed', () => {
    const run = () => {
      const { s, content, offer } = setup('letter-chest');
      const r = finishEvent(s, offer, content.slice(0, 4).map((c) => ({ itemId: c.id, outcome: 'correct' as const })), NOW, createRng(11));
      return { r, inv: s.inventory, progress: s.progress };
    };
    expect(run()).toEqual(run());
  });

  it('never touches hearts; practice leaves the level as it was', () => {
    const { s, content, offer } = setup('secret-word');
    s.hearts = 2;
    const id = content[0]!.id;
    const level = s.progress[id]!.level;
    finishEvent(s, offer, [{ itemId: id, outcome: 'practice' }], NOW, createRng(1));
    expect(s.hearts).toBe(2);
    expect(s.progress[id]!.level).toBe(level);
  });
});

describe('finishEvent: guards', () => {
  it('finishing the same offer twice pays once', () => {
    const { s, content } = ready();
    const offer = grantBossMap(s, NOW, createRng(1))!;
    const res = [{ itemId: content[0]!.id, outcome: 'correct' as const }];
    expect(finishEvent(s, offer, res, NOW, createRng(1)).drops.length).toBeGreaterThan(0);
    const inv = structuredClone(s.inventory);
    expect(finishEvent(s, offer, res, NOW, createRng(1))).toEqual({ drops: [], xp: 0, clean: false });
    expect(s.inventory).toEqual(inv);
  });

  it('a fallback puzzle counts under the kind actually played', () => {
    const { s, content } = ready();
    const offer = grantBossMap(s, NOW, createRng(1))!;
    finishEvent(s, offer, [{ itemId: content[0]!.id, outcome: 'correct' }], NOW, createRng(1), 'secret-word');
    expect(eventsOf(s).done).toEqual({ 'secret-word': 1 });
  });
});
