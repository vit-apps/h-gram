import type { Page } from '@playwright/test';
import { buildEventPuzzle, type EventKind, type EventOffer, type EventPuzzle } from '../../src/core/events';
import { NO_PUZZLE } from '../../src/content/puzzle-exclusions';
import { REGISTRY, knownProgress } from './helpers';
import { expect, tid, type Game } from './fixtures';

/** Local day key exactly as the app computes it (in the page's time zone). */
export function pageToday(page: Page): Promise<string> {
  return page.evaluate(() => {
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  });
}

/** Every built-in meadow word counts as answered correctly (events only use known words). */
export async function seedKnownWords(game: Game, opts: { biomes?: string[] } = {}): Promise<void> {
  const biomes = opts.biomes ?? ['meadow'];
  const now = Date.now();
  const progress: Record<string, unknown> = {};
  for (const b of biomes) {
    for (const it of REGISTRY.byBiome(b as any).filter((i) => i.source === 'builtin')) {
      progress[it.id] = { ...knownProgress(it.kind === 'word' ? 2 : 1, now), seen: 5, correct: 4, wrong: 1 };
    }
  }
  await game.page.evaluate(([p, bs]) => {
    const hg = (window as any).__hgram;
    const st = hg.state();
    const unlocked = Array.from(new Set([...st.biomes.unlocked, ...(bs as string[])]));
    hg.setState({ progress: p, hearts: 5, biomes: { ...st.biomes, unlocked } });
  }, [progress, biomes] as const);
}

/** Put an event offer into the save (what the UI does after a round / a boss win). */
export async function addOffer(game: Game, kind: EventKind, source: 'daily' | 'boss' = 'daily', seed = 4242, day?: string): Promise<EventOffer> {
  const today = day ?? (await pageToday(game.page));
  const offer: EventOffer = { kind, source, day: today, seed };
  await game.page.evaluate((o) => {
    const hg = (window as any).__hgram;
    const st = hg.state();
    const ev = st.events ?? { lastDailyDay: null, pending: [], done: {} };
    ev.pending = [...ev.pending, o];
    hg.setState({ events: ev });
  }, offer);
  return offer;
}

/** The puzzle the app builds for an offer (same pure code, same save, same content). */
export async function puzzleFor(game: Game, offer: EventOffer): Promise<EventPuzzle> {
  const st = await game.state();
  const p = buildEventPuzzle(offer, st, REGISTRY.all(), NO_PUZZLE, Date.now());
  expect(p, 'a puzzle can be built from the seeded words').not.toBeNull();
  return p!;
}

/** Find a seed whose puzzle satisfies `ok` (deterministic scan, so the test stays stable). */
export async function seedWhere(game: Game, kind: EventKind, ok: (p: EventPuzzle) => boolean, max = 300): Promise<number> {
  const st = await game.state();
  const day = await pageToday(game.page);
  for (let seed = 1; seed <= max; seed++) {
    const p = buildEventPuzzle({ kind, source: 'daily', day, seed }, st, REGISTRY.all(), NO_PUZZLE, Date.now());
    if (p && p.kind === kind && ok(p)) return seed;
  }
  throw new Error(`no seed for ${kind} within ${max}`);
}

export async function openEvent(game: Game, source: 'daily' | 'boss' = 'daily'): Promise<void> {
  await game.go('event', { source, index: '0' });
  await expect(game.page.locator(tid('event-host'))).toBeVisible();
  await game.page.waitForTimeout(400);
}

/** Open the chest at the end and go back to the world with real taps. */
export async function takeChest(game: Game): Promise<void> {
  const p = game.page;
  await expect(p.locator(tid('event-chest-open'))).toBeVisible({ timeout: 15_000 });
  await p.locator(tid('event-chest-open')).click();
  await expect(p.locator(tid('event-chest-opened'))).toBeVisible();
  await p.locator(tid('event-chest-done')).click();
  await expect(p.locator('#ui')).toHaveAttribute('data-screen', 'world');
}

export const inv = (st: any, id: string): number => (st.inventory?.[id] as number | undefined) ?? 0;

/** A missed word waits in pendingMisses, and once a night starts it is one of tonight's mobs. */
export const missed = (st: any, id: string): boolean => st.night.pendingMisses.includes(id) || st.night.mobs.includes(id);

/** Solve every crossword entry with real taps: tap the clue, type the whole word, press the check key. */
export async function solveCrosswordByTaps(game: Game, entries: { answer: string }[]): Promise<void> {
  const p = game.page;
  for (let i = 0; i < entries.length; i++) {
    await p.locator(tid(`cw-clue-${i}`)).click();
    await game.typeOnKeyboard(entries[i]!.answer);
    await p.locator(tid('key-submit')).click();
    await expect(p.locator(tid(`cw-clue-${i}`))).toHaveAttribute('data-done', 'solved', { timeout: 5000 });
    await p.waitForTimeout(120);
  }
}
