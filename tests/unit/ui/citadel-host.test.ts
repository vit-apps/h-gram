// @vitest-environment happy-dom
/**
 * U-CITHOST: the citadel station host (screens/citadel-station.ts) against a FAKE station. Everything else is real:
 * the store, core citadel (settleRun, recordCitadelWord), the fuse on a manual clock and the Hebrew keyboard.
 * What is pinned: lanterns (3, a loss blows one out, 0 ends the run), finish counts once, the chest, the fuse obeys
 * settings.timers, the keyboard routes text and is never a focusable input, and the test bridge (info / answer / taps /
 * wrongTap / fuse) is live on every step.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Screen } from '../../../src/app/contracts';
import {
  answerCitadel, currentCitadel, currentCitadelTaps, currentCitadelWrongTap,
} from '../../../src/app/exercise-bridge';
import { CITADEL } from '../../../src/core/citadel';
import { todayKey } from '../../../src/core/state';
import type { CitadelStation, CitadelTier, CitadelWordOutcome, ContentItem, SaveState } from '../../../src/core/types';
import { CITADEL_COMMON as C } from '../../../src/i18n/citadel/common';
import { CITADEL_HOST as T } from '../../../src/i18n/citadel/host';
import { G, SKIN_NAMES } from '../../../src/i18n/he-game';
import type { StationEnv, StationUi } from '../../../src/ui/screens/citadel/station-api';
import { makeHarness, NOW } from './math-harness';
import type { Harness } from './math-harness';

// ───────────── the fake station ─────────────

interface Fake {
  env: StationEnv;
  texts: string[];
  answers: boolean[];
  disposed: number;
  solution: { testid: string }[];
  wrong: { testid: string } | null;
}
const hoisted = vi.hoisted(() => ({
  fakes: [] as unknown[],
  throwOnBuild: false,
  /** The last registration the host made with exercise-bridge citadelShown (its fuse getter is not public elsewhere). */
  shown: null as null | { fuse: () => { key: string; limitMs: number; elapsedMs: number; paused: boolean; expired: boolean } | null },
}));
const fakes = hoisted.fakes as Fake[];

vi.mock('../../../src/app/exercise-bridge', async (orig) => {
  const actual = await orig<typeof import('../../../src/app/exercise-bridge')>();
  return {
    ...actual,
    citadelShown: (c: Parameters<typeof actual.citadelShown>[0]) => { hoisted.shown = c; actual.citadelShown(c); },
  };
});

vi.mock('../../../src/ui/screens/citadel/stations', () => {
  const make = (env: StationEnv): StationUi => {
    if (hoisted.throwOnBuild) throw new Error('boom');
    const fake: Fake = {
      env, texts: [], answers: [], disposed: 0,
      solution: [{ testid: 'fake-solve' }], wrong: { testid: 'fake-wrong' },
    };
    hoisted.fakes.push(fake);
    env.stage.replaceChildren(Object.assign(document.createElement('div'), { className: 'fake-station' }));
    env.stage.firstElementChild?.setAttribute('data-testid', 'fake-station');
    return {
      onText: (v) => { fake.texts.push(v); },
      autoAnswer: (c) => { fake.answers.push(c); },
      solution: () => fake.solution,
      wrongTap: () => fake.wrong,
      dispose: () => { fake.disposed += 1; env.stage.replaceChildren(); },
    };
  };
  return { CITADEL_STATIONS_UI: { bridge: make, duel: make, detective: make, forge: make, arena: make, scroll: make } };
});

// the screen is imported AFTER the mock is registered (vi.mock is hoisted above imports)
import { ACHIEVEMENT_MS, citadelStationScreen, starsPhaseMs, stepLabelOf } from '../../../src/ui/screens/citadel-station';

// ───────────── harness ─────────────

interface Mounted { root: HTMLElement; screen: Screen; h: Harness }
let mounted: Mounted | null = null;

async function open(
  over: { station?: CitadelStation; tier?: CitadelTier; free?: boolean; timers?: boolean; params?: Record<string, string> } = {},
): Promise<Mounted & { fake: Fake }> {
  const h = makeHarness({ timers: over.timers });
  const root = document.createElement('div');
  document.body.appendChild(root);
  const screen = citadelStationScreen();
  await screen.mount(root, h.ctx, {
    station: over.station ?? 'bridge', tier: over.tier ?? 'stone', free: over.free ? '1' : '0', seed: '7', ...over.params,
  });
  mounted = { root, screen, h };
  return { ...mounted, fake: fakes[fakes.length - 1] as Fake };
}
const q = (root: HTMLElement, id: string): HTMLElement | null => root.querySelector(`[data-testid="${id}"]`);
const tap = (root: HTMLElement, id: string): void => {
  const el = q(root, id);
  if (!el) throw new Error(`missing ${id}`);
  el.click();
};
const text = (root: HTMLElement, id: string): string => q(root, id)?.textContent ?? '';
const flush = async (): Promise<void> => { await Promise.resolve(); await Promise.resolve(); };

function wordItem(h: Harness, n = 0): ContentItem {
  const items = h.ctx.content.all().filter((i) => i.kind === 'word');
  return items[n] as ContentItem;
}
const state = (m: { h: Harness }): SaveState => m.h.state();

beforeEach(() => {
  fakes.length = 0;
  hoisted.throwOnBuild = false;
  hoisted.shown = null;
  document.body.replaceChildren();
});
afterEach(() => {
  mounted?.screen.unmount();
  mounted = null;
  vi.useRealTimers();
});

// ───────────────────────── the frame ─────────────────────────

describe('citadel host: the frame', () => {
  it('builds the station into the stage with the header, the tier and 3 lit lanterns', async () => {
    const { root, fake } = await open({ station: 'duel', tier: 'iron' });
    expect(fakes).toHaveLength(1);
    expect(fake.env.station).toBe('duel');
    expect(fake.env.tier).toBe('iron');
    expect(fake.env.seed).toBe(7);
    expect(q(root, 'ct-stage')!.contains(q(root, 'fake-station'))).toBe(true);
    expect(text(root, 'ct-title')).toBe(C.stations.duel);
    expect(text(root, 'ct-tier')).toBe(C.tierNames.iron);
    expect(q(root, 'back')).not.toBeNull();
    expect(q(root, 'ct-host')!.getAttribute('data-lanterns')).toBe('3');
    for (let i = 0; i < 3; i++) expect(q(root, `ct-lantern-${i}`)!.getAttribute('data-lit')).toBe('true');
    expect(fake.env.lanterns()).toBe(CITADEL.lanterns);
  });

  it('draws a seed when none is given and hands the SAME seed to the station every time', async () => {
    const { fake } = await open({ params: { seed: '' } });
    expect(Number.isInteger(fake.env.seed)).toBe(true);
    expect(fake.env.seed).toBeGreaterThan(0);
  });

  it('a bad station or tier shows a line and a way back, and builds nothing', async () => {
    const { root, h } = await open({ params: { station: 'nope' } });
    expect(fakes).toHaveLength(0);
    expect(q(root, 'ct-unknown')!.textContent).toBe(T.unknownStation);
    tap(root, 'back');
    expect(h.went.at(-1)).toEqual({ id: 'citadel', params: undefined });
    expect(currentCitadel()).toBeNull();
  });

  it('a station that cannot be built toasts the error and goes back to the hub', async () => {
    hoisted.throwOnBuild = true;
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { h } = await open({ station: 'forge' });
    expect(h.toasts).toEqual([G.error]);
    expect(h.went.at(-1)).toEqual({ id: 'citadel', params: { station: 'forge' } });
    expect(currentCitadel()).toBeNull();
    spy.mockRestore();
  });

  it('no focusable input anywhere, with and without the keyboard', async () => {
    const m = await open();
    const bad = 'input, textarea, select, [contenteditable]';
    expect(m.root.querySelectorAll(bad)).toHaveLength(0);
    m.fake.env.keyboard(true);
    expect(q(m.root, 'keyboard')).not.toBeNull();
    expect(m.root.querySelectorAll(bad)).toHaveLength(0);
    // every key stays out of the tab order
    for (const k of Array.from(m.root.querySelectorAll('.kb-key'))) expect(k.getAttribute('tabindex')).toBe('-1');
  });

  it('every interactive element has a testid and no Latin letters are shown', async () => {
    const m = await open();
    m.fake.env.keyboard(true);
    for (const b of Array.from(m.root.querySelectorAll('button'))) expect(b.getAttribute('data-testid')).toBeTruthy();
    const shown = (m.root.textContent ?? '') + Array.from(m.root.querySelectorAll('[aria-label]')).map((e) => e.getAttribute('aria-label')).join(' ');
    expect(shown).not.toMatch(/[A-Za-z]/);
  });
});

// ───────────────────────── lanterns ─────────────────────────

describe('citadel host: lanterns', () => {
  it('a loss blows out one lantern: the count, the picture, the sound, the bridge', async () => {
    const { root, fake, h } = await open();
    expect(fake.env.loseLantern()).toBe(2);
    expect(fake.env.lanterns()).toBe(2);
    expect(h.sfx).toContain('lantern-out');
    expect(q(root, 'ct-lantern-2')!.getAttribute('data-lit')).toBe('false');
    expect(q(root, 'ct-lantern-1')!.getAttribute('data-lit')).toBe('true');
    expect(q(root, 'ct-host')!.getAttribute('data-lanterns')).toBe('2');
    expect(currentCitadel()!.lanterns).toBe(2);
    expect(text(root, 'ct-stage')).toContain(T.lanternOut);
    expect(q(root, 'ct-summary')).toBeNull();
  });

  it('at 0 the run ends: not completed, 0 stars, the summary shows, the bridge closes', async () => {
    const { root, fake, h } = await open({ station: 'duel' });
    expect(fake.env.loseLantern()).toBe(2);
    expect(fake.env.loseLantern()).toBe(1);
    expect(fake.env.loseLantern()).toBe(0);
    await flush();
    expect(q(root, 'ct-summary')).not.toBeNull();
    expect(q(root, 'ct-summary')!.getAttribute('data-stars')).toBe('0');
    expect(text(root, 'ct-headline')).toBe(T.chest.headline[0]);
    expect(q(root, 'ct-retry')).not.toBeNull();
    expect(state({ h }).citadel.stars.duel).toEqual([0, 0, 0]);
    expect(state({ h }).citadel.recent.duel).toEqual([0]);
    expect(fake.disposed).toBe(1);
    expect(currentCitadel()).toBeNull();
  });

  it('after the last lantern more losses change nothing and a late record is ignored', async () => {
    const { fake, h } = await open();
    fake.env.loseLantern(); fake.env.loseLantern(); fake.env.loseLantern();
    expect(fake.env.loseLantern()).toBe(0);
    await flush();
    const before = Object.keys(state({ h }).progress).length;
    fake.env.record(wordItem(h), 'produced');
    expect(Object.keys(state({ h }).progress).length).toBe(before);
    expect(fake.env.loseLantern()).toBe(0);
    expect(state({ h }).citadel.recent.bridge).toEqual([0]);
  });

  it('the station can report a score in the same tick as the loss of the last lantern (the arena)', async () => {
    const { root, fake, h } = await open({ station: 'arena', tier: 'stone' });
    fake.env.loseLantern(); fake.env.loseLantern();
    if (fake.env.loseLantern() === 0) fake.env.finish({ completed: false, correctWords: 5, score: 340 });
    await flush();
    expect(state({ h }).citadel.arenaBest).toBe(340);
    expect(q(root, 'ct-summary')!.getAttribute('data-new-best')).toBe('true');
    expect(q(root, 'ct-new-best')).not.toBeNull();
    expect(text(root, 'ct-score')).toBe(T.chest.score(340));
    expect(text(root, 'ct-words')).toBe(T.chest.words(5));
    // the host's own end of the tick did not settle a second run
    expect(state({ h }).citadel.recent.arena).toEqual([0]);
  });
});

// ───────────────────────── finish ─────────────────────────

describe('citadel host: finish', () => {
  it('counts once: a second finish, and a loss after it, do not settle again', async () => {
    const { fake, h } = await open({ station: 'bridge' });
    fake.env.finish({ completed: true, correctWords: 3 });
    fake.env.finish({ completed: true, correctWords: 99 });
    fake.env.loseLantern();
    await flush();
    const s = state({ h }).citadel;
    expect(s.recent.bridge).toEqual([3]);
    expect(s.stars.bridge).toEqual([3, 0, 0]);
    // 3 correct words, 2 commons each, plus the apple: 99 would be far more
    const commons = Object.entries(state({ h }).inventory).filter(([id]) => id !== 'apple').reduce((n, [, c]) => n + (c as number), 0);
    expect(commons).toBeGreaterThanOrEqual(6);
    expect(commons).toBeLessThan(40);
    expect(fake.disposed).toBe(1);
  });

  it('stars follow the lanterns lost: none lost = 3, one lost = 2, two lost = 1', async () => {
    for (const [lost, stars] of [[0, 3], [1, 2], [2, 1]] as const) {
      const m = await open({ station: 'detective' });
      for (let i = 0; i < lost; i++) m.fake.env.loseLantern();
      m.fake.env.finish({ completed: true, correctWords: 2 });
      expect(q(m.root, 'ct-summary')!.getAttribute('data-stars')).toBe(String(stars));
      expect(q(m.root, 'ct-stars')!.getAttribute('data-stars')).toBe(String(stars));
      expect(state(m).citadel.stars.detective![0]).toBe(stars);
      expect(text(m.root, 'ct-headline')).toBe(T.chest.headline[stars]);
      m.screen.unmount();
      mounted = null;
    }
  });

  it('the chest: a closed chest first, a tap opens it and shows the drops, the buttons lead on', async () => {
    const { root, fake, h } = await open({ station: 'bridge' });
    fake.env.finish({ completed: true, correctWords: 4 });
    expect(q(root, 'ct-chest-open')).not.toBeNull();
    expect(q(root, 'ct-chest-opened')).toBeNull();
    expect(q(root, 'ct-to-hub')).toBeNull();
    tap(root, 'ct-chest-open');
    expect(h.sfx).toContain('chest-open');
    expect(text(root, 'ct-chest-opened')).toBe(T.chest.opened);
    expect(q(root, 'drop-apple')).not.toBeNull();
    expect(text(root, 'ct-words')).toBe(T.chest.words(4));
    tap(root, 'ct-to-hub');
    expect(h.went.at(-1)).toEqual({ id: 'citadel', params: { station: 'bridge' } });
    tap(root, 'ct-to-world');
    expect(h.went.at(-1)).toEqual({ id: 'world', params: undefined });
  });

  it('the day\'s free run pays the daily rare on top; a paid run does not', async () => {
    const total = (m: { h: Harness }): number =>
      Object.values(m.h.state().inventory as Record<string, number | undefined>).reduce<number>((n, c) => n + (c ?? 0), 0);
    const free = await open({ station: 'bridge', free: true });
    free.fake.env.finish({ completed: true, correctWords: 0 });
    const freeTotal = total(free);
    free.screen.unmount();
    mounted = null;
    const paid = await open({ station: 'bridge', free: false });
    paid.fake.env.finish({ completed: true, correctWords: 0 });
    expect(freeTotal).toBeGreaterThan(total(paid));
  });

  it('the host never spends a key: the hub did', async () => {
    const m = await open({ free: false });
    m.h.ctx.store.update((s) => { s.citadel.keys = 2; s.citadel.dailyFree = { bridge: todayKey(NOW) }; });
    m.fake.env.finish({ completed: true, correctWords: 1 });
    expect(state(m).citadel.keys).toBe(2);
  });

  it('the first scroll win: a won chip, the scroll recorded, the skin announced', async () => {
    const { root, fake, h } = await open({ station: 'scroll', tier: 'stone' });
    fake.env.finish({ completed: true, correctWords: 18, scrollId: 'sc-1' });
    expect(state({ h }).citadel.scrollsWon).toEqual(['sc-1']);
    expect(q(root, 'ct-scroll-won')).not.toBeNull();
    expect(text(root, 'ct-skin')).toBe(T.chest.skin(SKIN_NAMES['citadel-knight']));
    expect(q(root, 'ct-summary')!.getAttribute('data-skin')).toBe('citadel-knight');
    tap(root, 'ct-chest-open');
    expect(q(root, 'drop-emerald')).not.toBeNull();
  });

  it('a forge run with 3 stars shelves the family', async () => {
    const { fake, h } = await open({ station: 'forge' });
    fake.env.finish({ completed: true, correctWords: 4, familyId: 'f-ktv' });
    expect(state({ h }).citadel.families).toEqual(['f-ktv']);
  });

  it('the first 3 stars at a tier pay the emerald, once', async () => {
    const m = await open({ station: 'bridge', tier: 'stone' });
    m.fake.env.finish({ completed: true, correctWords: 3 });
    expect(state(m).citadel.emeraldPaid.bridge).toEqual(['stone']);
    tap(m.root, 'ct-chest-open');
    expect(q(m.root, 'drop-emerald')).not.toBeNull();
  });

  it('achievements are checked after the run (a 3-star duel = duel-flawless)', async () => {
    const { fake, h } = await open({ station: 'duel' });
    fake.env.finish({ completed: true, correctWords: 5 });
    expect(state({ h }).achievements['duel-flawless']).toBeDefined();
    // announced inside the summary (after the chest), never as stacked toasts over the chest
    expect(h.toasts.some((t) => t.includes(G.achievements.unlocked))).toBe(false);
  });
});

// ───────────────────────── the summary in sequence ─────────────────────────

describe('citadel host: the summary plays in sequence (stars, chest, achievements)', () => {
  const visible = (el: HTMLElement | null): boolean => {
    for (let n: HTMLElement | null = el; n; n = n.parentElement) if (n.hidden) return false;
    return !!el;
  };
  const phase = (root: HTMLElement): string | null => q(root, 'ct-summary')!.getAttribute('data-phase');

  it('the stars row always has 3 centred slots; the earned ones are filled', async () => {
    for (const [words, stars] of [[5, 3], [0, 0]] as const) {
      const m = await open({ station: 'duel' });
      if (stars === 0) { m.fake.env.loseLantern(); m.fake.env.loseLantern(); m.fake.env.loseLantern(); await flush(); }
      else m.fake.env.finish({ completed: true, correctWords: words });
      const row = q(m.root, 'ct-stars')!;
      const slots = row.querySelectorAll('.ct-sum-star');
      expect(slots).toHaveLength(3);
      expect(row.querySelectorAll('.ct-sum-star.is-on')).toHaveLength(stars);
      // every slot shows the same star glyph, so an empty slot is a grey star, not a missing one
      slots.forEach((s) => expect(s.textContent).toBe('★'));
      m.screen.unmount();
      mounted = null;
    }
  });

  it('first the stars alone: the chest and its button wait, then show by themselves', async () => {
    vi.useFakeTimers();
    const { root, fake } = await open({ station: 'duel' });
    fake.env.finish({ completed: true, correctWords: 5 });
    expect(phase(root)).toBe('stars');
    expect(visible(q(root, 'ct-chest'))).toBe(false);
    expect(visible(q(root, 'ct-chest-open'))).toBe(false);
    vi.advanceTimersByTime(starsPhaseMs(3));
    expect(phase(root)).toBe('chest');
    expect(visible(q(root, 'ct-chest'))).toBe(true);
    expect(visible(q(root, 'ct-chest-open'))).toBe(true);
  });

  it('a tap during the stars skips straight to the chest', async () => {
    vi.useFakeTimers();
    const { root, fake } = await open({ station: 'duel' });
    fake.env.finish({ completed: true, correctWords: 5 });
    q(root, 'ct-summary')!.click();
    expect(phase(root)).toBe('chest');
    expect(visible(q(root, 'ct-chest-open'))).toBe(true);
  });

  it('achievements come after the chest opens, one at a time, and a tap skips to the next', async () => {
    vi.useFakeTimers();
    const { root, fake, h } = await open({ station: 'duel' });
    fake.env.finish({ completed: true, correctWords: 5 });
    const earned = Object.keys(state({ h }).achievements);
    expect(earned.length).toBeGreaterThan(0);
    vi.advanceTimersByTime(starsPhaseMs(3));
    expect(q(root, 'ct-ach')).toBeNull();
    tap(root, 'ct-chest-open');
    // the buttons are there at once; the achievement banner has its own slot between the drops and the buttons
    expect(q(root, 'ct-to-hub')).not.toBeNull();
    const banner = q(root, 'ct-ach')!;
    expect(banner).not.toBeNull();
    expect(q(root, 'ct-chest')!.contains(banner)).toBe(false);
    const order = (a: HTMLElement, b: HTMLElement): boolean =>
      !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(order(q(root, 'drop-row')!, banner)).toBe(true);
    expect(order(banner, q(root, 'ct-to-hub')!)).toBe(true);
    expect(phase(root)).toBe('achievements');
    expect(banner.querySelectorAll('[data-testid^="ct-ach-item"]')).toHaveLength(1);
    expect(banner.getAttribute('data-index')).toBe('0');
    expect(banner.textContent).toContain(G.achievements.unlocked);
    if (earned.length > 1) {
      vi.advanceTimersByTime(ACHIEVEMENT_MS);
      expect(banner.getAttribute('data-index')).toBe('1');
      expect(banner.querySelectorAll('[data-testid^="ct-ach-item"]')).toHaveLength(1);
    }
    // tapping skips: tap through all that are left
    for (let i = 0; i < earned.length; i += 1) if (q(root, 'ct-ach')) q(root, 'ct-ach')!.click();
    expect(q(root, 'ct-ach')).toBeNull();
    expect(phase(root)).toBe('done');
    expect(h.sfx.filter((s) => s === 'unlock').length).toBeGreaterThanOrEqual(earned.length);
  });

  it('with no new achievement the summary is done once the chest opens', async () => {
    vi.useFakeTimers();
    const first = await open({ station: 'duel' });
    first.fake.env.finish({ completed: true, correctWords: 5 });
    const saved = first.h.state();
    first.screen.unmount();
    mounted = null;
    const m = await open({ station: 'duel' });
    m.h.ctx.store.update((s) => { s.achievements = { ...saved.achievements }; s.citadel = saved.citadel; });
    m.fake.env.finish({ completed: true, correctWords: 5 });
    vi.advanceTimersByTime(starsPhaseMs(3));
    tap(m.root, 'ct-chest-open');
    expect(q(m.root, 'ct-ach')).toBeNull();
    expect(phase(m.root)).toBe('done');
  });

  it('leaving the screen mid-run settles nothing and closes the bridge', async () => {
    const m = await open();
    expect(currentCitadel()).not.toBeNull();
    m.screen.unmount();
    mounted = null;
    expect(currentCitadel()).toBeNull();
    expect(state(m).citadel.recent.bridge).toBeUndefined();
    expect(m.fake.disposed).toBe(1);
    m.fake.env.finish({ completed: true, correctWords: 3 });
    expect(state(m).citadel.recent.bridge).toBeUndefined();
  });
});

// ───────────────────────── leaving ─────────────────────────

describe('citadel host: the back button', () => {
  it('asks first; staying carries on and settles nothing', async () => {
    const { root, fake, h } = await open();
    tap(root, 'back');
    expect(q(root, 'ct-leave')).not.toBeNull();
    tap(root, 'ct-leave-stay');
    await flush();
    expect(h.went).toHaveLength(0);
    fake.env.finish({ completed: true, correctWords: 1 });
    expect(q(root, 'ct-summary')).not.toBeNull();
  });

  it('leaving goes back to the hub: no stars, no chest, the words stay recorded', async () => {
    const { root, fake, h } = await open({ station: 'forge' });
    fake.env.record(wordItem(h), 'produced');
    tap(root, 'back');
    tap(root, 'ct-leave-go');
    await flush();
    expect(h.went.at(-1)).toEqual({ id: 'citadel', params: { station: 'forge' } });
    expect(state({ h }).citadel.stars.forge).toBeUndefined();
    expect(state({ h }).progress[wordItem(h).id]?.correct).toBe(1);
    // a late finish of the station does nothing
    fake.env.finish({ completed: true, correctWords: 1 });
    expect(q(root, 'ct-summary')).toBeNull();
  });
});

// ───────────────────────── words ─────────────────────────

describe('citadel host: record', () => {
  it('produced and chosen are correct words, wrong and helped are misses, timeout is nothing', async () => {
    const { fake, h } = await open({ station: 'duel' });
    const items = [0, 1, 2, 3, 4].map((n) => wordItem(h, n));
    const outcomes: CitadelWordOutcome[] = ['produced', 'chosen', 'wrong', 'helped', 'timeout'];
    outcomes.forEach((o, i) => fake.env.record(items[i] as ContentItem, o));
    const p = state({ h }).progress;
    expect(p[items[0]!.id]?.correct).toBe(1);
    expect(p[items[1]!.id]?.correct).toBe(1);
    expect(p[items[2]!.id]?.wrong).toBe(1);
    expect(p[items[3]!.id]?.wrong).toBe(1);
    expect(p[items[4]!.id]).toBeUndefined();
  });

  it('a produced bank word gets the seal for this station', async () => {
    const { fake, h } = await open({ station: 'arena' });
    const item = wordItem(h);
    fake.env.record(item, 'produced');
    expect(state({ h }).citadel.seals[item.id]).toEqual(['arena']);
  });

  it('if the lanterns run out, the correct words so far are what the chest counts', async () => {
    const { root, fake, h } = await open();
    fake.env.record(wordItem(h, 0), 'produced');
    fake.env.record(wordItem(h, 1), 'chosen');
    fake.env.record(wordItem(h, 2), 'wrong');
    fake.env.loseLantern(); fake.env.loseLantern(); fake.env.loseLantern();
    await flush();
    expect(text(root, 'ct-words')).toBe(T.chest.words(2));
    expect(q(root, 'ct-summary')!.getAttribute('data-correct')).toBe('2');
  });
});

// ───────────────────────── the fuse ─────────────────────────

describe('citadel host: the fuse', () => {
  it('burns on the game clock, calls onTimeout once, and shows in the bridge', async () => {
    const { root, fake, h } = await open({ station: 'arena' });
    const timeouts = vi.fn();
    fake.env.fuse(5000, timeouts);
    expect(q(root, 'exercise-fuse')).not.toBeNull();
    expect(q(root, 'ct-fuse-slot')!.contains(q(root, 'exercise-fuse'))).toBe(true);
    const dbg = h.clock.now();
    h.clock.advance(2000);
    expect(timeouts).not.toHaveBeenCalled();
    expect(h.clock.now()).toBe(dbg + 2000);
    h.clock.advance(3100);
    expect(timeouts).toHaveBeenCalledTimes(1);
    h.clock.advance(10_000);
    expect(timeouts).toHaveBeenCalledTimes(1);
    expect(h.sfx).toContain('fuse-pop');
  });

  it('the bridge reports the fuse (key, limit, elapsed, expired) and null without one', async () => {
    const { fake, h } = await open({ station: 'scroll' });
    expect(hoisted.shown!.fuse()).toBeNull();
    fake.env.fuse(4000, () => undefined);
    h.clock.advance(1000);
    expect(hoisted.shown!.fuse()).toMatchObject({ limitMs: 4000, elapsedMs: 1000, paused: false, expired: false });
    h.clock.advance(3500);
    expect(hoisted.shown!.fuse()).toMatchObject({ expired: true });
    fake.env.fuse(null, () => undefined);
    expect(hoisted.shown!.fuse()).toBeNull();
  });

  it('timers off: no fuse is drawn and onTimeout never fires', async () => {
    const { root, fake, h } = await open({ station: 'arena', timers: false });
    const timeouts = vi.fn();
    fake.env.fuse(1000, timeouts);
    expect(q(root, 'exercise-fuse')).toBeNull();
    h.clock.advance(60_000);
    expect(timeouts).not.toHaveBeenCalled();
  });

  it('a null or unusable limit means no fuse', async () => {
    const { root, fake, h } = await open({ station: 'arena' });
    const timeouts = vi.fn();
    for (const limit of [null, 0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
      fake.env.fuse(limit, timeouts);
      expect(q(root, 'exercise-fuse')).toBeNull();
    }
    h.clock.advance(60_000);
    expect(timeouts).not.toHaveBeenCalled();
  });

  it('a new fuse replaces the old one: the old one never fires; fuse(null) removes it', async () => {
    const { root, fake, h } = await open({ station: 'arena' });
    const first = vi.fn();
    const second = vi.fn();
    fake.env.fuse(3000, first);
    h.clock.advance(1000);
    fake.env.fuse(3000, second);
    expect(root.querySelectorAll('[data-testid="exercise-fuse"]')).toHaveLength(1);
    h.clock.advance(2500);
    expect(first).not.toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();
    h.clock.advance(1000);
    expect(second).toHaveBeenCalledTimes(1);
    fake.env.fuse(3000, first);
    fake.env.fuse(null, first);
    expect(q(root, 'exercise-fuse')).toBeNull();
    h.clock.advance(10_000);
    expect(first).not.toHaveBeenCalled();
  });

  it('finish stops the fuse for good', async () => {
    const { root, fake, h } = await open({ station: 'arena' });
    const timeouts = vi.fn();
    fake.env.fuse(1000, timeouts);
    fake.env.finish({ completed: true, correctWords: 1, score: 10 });
    expect(q(root, 'exercise-fuse')).toBeNull();
    h.clock.advance(5000);
    expect(timeouts).not.toHaveBeenCalled();
  });

  it('the leave dialog holds the fuse and staying lets it burn on', async () => {
    const { root, fake, h } = await open({ station: 'arena' });
    const timeouts = vi.fn();
    fake.env.fuse(2000, timeouts);
    tap(root, 'back');
    h.clock.advance(10_000);
    expect(timeouts).not.toHaveBeenCalled();
    tap(root, 'ct-leave-stay');
    await flush();
    h.clock.advance(2100);
    expect(timeouts).toHaveBeenCalledTimes(1);
  });
});

// ───────────────────────── the keyboard ─────────────────────────

describe('citadel host: the keyboard', () => {
  it('is off until a station asks; on shows the Hebrew keys; off removes them', async () => {
    const { root, fake } = await open({ station: 'arena' });
    expect(q(root, 'keyboard')).toBeNull();
    fake.env.keyboard(true);
    expect(q(root, 'keyboard')).not.toBeNull();
    expect(q(root, 'key-א')).not.toBeNull();
    expect(q(root, 'ct-kb-slot')!.contains(q(root, 'keyboard'))).toBe(true);
    fake.env.keyboard(false);
    expect(q(root, 'keyboard')).toBeNull();
  });

  it('routes the whole text after every key, space and backspace', async () => {
    const { root, fake, h } = await open({ station: 'forge' });
    fake.env.keyboard(true);
    tap(root, 'key-כ');
    tap(root, 'key-ת');
    tap(root, 'key-ב');
    tap(root, 'key-backspace');
    tap(root, 'key-space');
    tap(root, 'key-ב');
    expect(fake.texts).toEqual(['כ', 'כת', 'כתב', 'כת', 'כת ', 'כת ב']);
    expect(h.sfx.filter((s) => s === 'tap')).toHaveLength(6);
  });

  it('the submit key sends the text and one newline; the text is kept', async () => {
    const { root, fake } = await open({ station: 'forge' });
    fake.env.keyboard(true);
    tap(root, 'key-ש');
    tap(root, 'key-submit');
    tap(root, 'key-ב');
    expect(fake.texts).toEqual(['ש', 'ש\n', 'שב']);
  });

  it('keyboard(true) again starts an empty text (a new word) and keeps the same keyboard', async () => {
    const { root, fake } = await open({ station: 'forge' });
    fake.env.keyboard(true);
    tap(root, 'key-ש');
    const kb = q(root, 'keyboard');
    fake.env.keyboard(true);
    expect(q(root, 'keyboard')).toBe(kb);
    tap(root, 'key-ל');
    expect(fake.texts).toEqual(['ש', 'ל']);
    fake.env.keyboard(false);
    fake.env.keyboard(true);
    tap(root, 'key-ם');
    expect(fake.texts.at(-1)).toBe('ם');
  });

  it('a key press never moves focus, and a finished run drops the keyboard', async () => {
    const { root, fake } = await open({ station: 'forge' });
    fake.env.keyboard(true);
    tap(root, 'key-ש');
    expect(document.activeElement === document.body || document.activeElement === null).toBe(true);
    fake.env.finish({ completed: true, correctWords: 1 });
    expect(q(root, 'keyboard')).toBeNull();
  });

  it('the keys of a station\'s solution() exist on screen (tap them for real)', async () => {
    const { root, fake } = await open({ station: 'forge' });
    fake.env.keyboard(true);
    fake.solution = [{ testid: 'key-ש' }, { testid: 'key-ל' }, { testid: 'key-ם' }];
    for (const t of currentCitadelTaps()!) tap(root, t.testid);
    expect(fake.texts).toEqual(['ש', 'של', 'שלם']);
  });
});

// ───────────────────────── the test bridge ─────────────────────────

describe('citadel host: the test bridge', () => {
  it('reports info (station, tier, step, lanterns) from the start', async () => {
    await open({ station: 'detective', tier: 'diamond' });
    expect(currentCitadel()).toEqual({ station: 'detective', tier: 'diamond', step: 'step-0', lanterns: 3 });
  });

  it('the step is the data-step of the stage or of an element in it, else the words recorded so far', async () => {
    const { root, fake, h } = await open({ station: 'bridge' });
    expect(currentCitadel()!.step).toBe('step-0');
    fake.env.record(wordItem(h), 'produced');
    expect(currentCitadel()!.step).toBe('step-1');
    q(root, 'fake-station')!.setAttribute('data-step', 'block-3');
    expect(currentCitadel()!.step).toBe('block-3');
    q(root, 'ct-stage')!.setAttribute('data-step', 'gap-1');
    expect(currentCitadel()!.step).toBe('gap-1');
    expect(stepLabelOf(document.createElement('div'), 4)).toBe('step-4');
  });

  it('answer(true / false) goes through the station\'s autoAnswer', async () => {
    const { fake } = await open();
    expect(answerCitadel(true)).toBe(true);
    expect(answerCitadel(false)).toBe(true);
    expect(fake.answers).toEqual([true, false]);
  });

  it('taps and wrongTap are read live from the station', async () => {
    const { fake } = await open();
    expect(currentCitadelTaps()).toEqual([{ testid: 'fake-solve' }]);
    expect(currentCitadelWrongTap()).toEqual({ testid: 'fake-wrong' });
    fake.solution = [{ testid: 'a' }, { testid: 'b' }];
    fake.wrong = null;
    expect(currentCitadelTaps()).toEqual([{ testid: 'a' }, { testid: 'b' }]);
    expect(currentCitadelWrongTap()).toBeNull();
  });

  it('after a lantern loss and a word the bridge still answers (refreshed on every step)', async () => {
    const { fake, h } = await open();
    fake.env.loseLantern();
    fake.env.record(wordItem(h), 'chosen');
    expect(currentCitadel()!.lanterns).toBe(2);
    expect(answerCitadel(true)).toBe(true);
    expect(fake.answers).toEqual([true]);
  });

  it('is closed once the run is finished or the screen is gone', async () => {
    const a = await open();
    a.fake.env.finish({ completed: true, correctWords: 1 });
    expect(currentCitadel()).toBeNull();
    expect(answerCitadel(true)).toBe(false);
    expect(currentCitadelTaps()).toBeNull();
    expect(currentCitadelWrongTap()).toBeNull();
    a.screen.unmount();
    mounted = null;
    const b = await open();
    expect(currentCitadel()).not.toBeNull();
    b.screen.unmount();
    mounted = null;
    expect(currentCitadel()).toBeNull();
  });

  it('a second run replaces the first one in the bridge', async () => {
    const a = await open({ station: 'bridge' });
    a.screen.unmount();
    mounted = null;
    await open({ station: 'scroll', tier: 'iron' });
    expect(currentCitadel()).toMatchObject({ station: 'scroll', tier: 'iron' });
  });
});
