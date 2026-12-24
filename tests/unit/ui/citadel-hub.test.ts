// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Screen } from '../../../src/app/contracts';
import { CITADEL, canStartRun, openTiers, suggestTier } from '../../../src/core/citadel';
import { todayKey } from '../../../src/core/state';
import { CITADEL_STATIONS, CITADEL_TIERS } from '../../../src/core/types';
import type { CitadelStation, CitadelTier, SaveState } from '../../../src/core/types';
import { CITADEL_COMMON as C } from '../../../src/i18n/citadel/common';
import { CITADEL_HUB as T } from '../../../src/i18n/citadel/hub';
import { BIOME_NAMES } from '../../../src/i18n/he-game';
import {
  blockText, citadelScreen, lockedText, MAX_TOWER_STARS, startCheck, stationView, towerStars,
} from '../../../src/ui/screens/citadel';
import { makeHarness, NOW } from './math-harness';
import type { Harness } from './math-harness';

type Params = Record<string, string>;
interface Mounted { root: HTMLElement; screen: Screen; h: Harness }
let mounted: Mounted | null = null;

async function open(h: Harness, params: Params = {}): Promise<Mounted> {
  const root = document.createElement('div');
  document.body.appendChild(root);
  const screen = citadelScreen();
  await screen.mount(root, h.ctx, params);
  mounted = { root, screen, h };
  return mounted;
}
const q = (root: HTMLElement, id: string): HTMLElement | null => root.querySelector(`[data-testid="${id}"]`);
const btn = (root: HTMLElement, id: string): HTMLButtonElement => {
  const el = q(root, id);
  if (!el) throw new Error(`missing ${id}`);
  return el as HTMLButtonElement;
};
const tap = (root: HTMLElement, id: string): void => { btn(root, id).click(); };
const text = (root: HTMLElement, id: string): string => q(root, id)?.textContent ?? '';

/** Opens stations through the store (like core openStations would), keys and stars as given. */
function setup(h: Harness, over: {
  opened?: readonly CitadelStation[]; keys?: number; stars?: Partial<Record<CitadelStation, [number, number, number]>>;
  recent?: Partial<Record<CitadelStation, number[]>>; freeUsed?: readonly CitadelStation[]; hearts?: number;
  night?: boolean; mobs?: string[]; seals?: Record<string, CitadelStation[]>;
} = {}): void {
  h.ctx.store.update((s) => {
    s.citadel.opened = [...(over.opened ?? CITADEL_STATIONS)];
    s.citadel.keys = over.keys ?? 2;
    s.citadel.stars = { ...(over.stars ?? {}) };
    s.citadel.recent = { ...(over.recent ?? {}) };
    s.citadel.dailyFree = {};
    for (const st of over.freeUsed ?? []) s.citadel.dailyFree[st] = todayKey(NOW);
    s.citadel.seals = { ...(over.seals ?? {}) };
    if (over.hearts !== undefined) s.hearts = over.hearts;
    if (over.night) s.night.active = true;
    if (over.mobs) s.night.mobs = over.mobs;
  });
}
const state = (h: Harness): SaveState => h.state();

beforeEach(() => { document.body.replaceChildren(); });
afterEach(() => { mounted?.screen.unmount(); mounted = null; });

// ───────────────────────── the model: every lock reason ─────────────────────────

describe('citadel hub model: lock reasons', () => {
  it('a closed station names the boss and the fast lane of the first closed station', () => {
    const h = makeHarness();
    setup(h, { opened: ['bridge'] });
    const txt = lockedText(state(h), 'duel') as string;
    expect(txt).toBe(T.lockedByBoss(BIOME_NAMES.forest, 'word', CITADEL.fastLane.duel.count));
    expect(txt).toContain('היער');
    expect(txt).toContain(String(CITADEL.fastLane.duel.count));
    expect(txt).toContain('מילים');
  });

  it('a sentence station names sentences in the fast lane', () => {
    const h = makeHarness();
    setup(h, { opened: [] });
    expect(lockedText(state(h), 'bridge')).toBe(T.lockedByBoss(BIOME_NAMES.meadow, 'sentence', CITADEL.fastLane.bridge.count));
    expect(lockedText(state(h), 'bridge')).toContain('משפטים');
  });

  it('a station behind another closed station waits for it (stations open in order)', () => {
    const h = makeHarness();
    setup(h, { opened: ['bridge'] });
    expect(lockedText(state(h), 'forge')).toBe(T.lockedByStation(C.stations.duel));
    expect(lockedText(state(h), 'scroll')).toBe(T.lockedByStation(C.stations.duel));
  });

  it('the scroll names the fire boss and the mastered citadel once it is next in line', () => {
    const h = makeHarness();
    setup(h, { opened: ['bridge', 'duel', 'detective', 'forge', 'arena'] });
    const txt = lockedText(state(h), 'scroll') as string;
    expect(txt).toBe(T.lockedScroll(BIOME_NAMES.fire, CITADEL.scrollStars, 'diamond'));
    expect(txt).toContain('עולם האש');
    expect(txt).toContain('היהלום');
  });

  it('an open station has no lock text', () => {
    const h = makeHarness();
    setup(h);
    for (const st of CITADEL_STATIONS) expect(lockedText(state(h), st)).toBeNull();
  });

  it('locked: a closed station cannot start', () => {
    const h = makeHarness();
    setup(h, { opened: ['bridge'] });
    expect(startCheck(state(h), 'duel', 'stone', NOW)).toEqual({ ok: false, reason: 'locked' });
  });

  it('tier-locked: iron and diamond are closed on a fresh station', () => {
    const h = makeHarness();
    setup(h);
    expect(startCheck(state(h), 'bridge', 'iron', NOW)).toEqual({ ok: false, reason: 'tier-locked' });
    expect(startCheck(state(h), 'bridge', 'diamond', NOW)).toEqual({ ok: false, reason: 'tier-locked' });
  });

  it('no-key: the day free run is spent and there are no keys', () => {
    const h = makeHarness();
    setup(h, { keys: 0, freeUsed: ['bridge'] });
    expect(startCheck(state(h), 'bridge', 'stone', NOW)).toEqual({ ok: false, reason: 'no-key' });
  });

  it('night: closed at night', () => {
    const h = makeHarness();
    setup(h, { night: true });
    expect(startCheck(state(h), 'bridge', 'stone', NOW)).toEqual({ ok: false, reason: 'night' });
  });

  it('no-hearts: closed at 0 hearts', () => {
    const h = makeHarness();
    setup(h, { hearts: 0 });
    expect(startCheck(state(h), 'bridge', 'stone', NOW)).toEqual({ ok: false, reason: 'no-hearts' });
  });

  it('the scroll with 1-2 hearts has its own reason; the others still open', () => {
    const h = makeHarness();
    setup(h, { hearts: 2 });
    expect(startCheck(state(h), 'scroll', 'stone', NOW)).toEqual({ ok: false, reason: 'scroll-hearts' });
    expect(startCheck(state(h), 'bridge', 'stone', NOW).ok).toBe(true);
    expect(blockText('scroll-hearts')).toContain('3');
  });

  it('mobs-waiting: the scroll refuses while creatures wait', () => {
    const h = makeHarness();
    setup(h, { mobs: ['w-x'] });
    expect(startCheck(state(h), 'scroll', 'stone', NOW)).toEqual({ ok: false, reason: 'mobs-waiting' });
    expect(startCheck(state(h), 'arena', 'stone', NOW).ok).toBe(true);
  });

  it('not-word-island: the citadel is the word island\'s', () => {
    const h = makeHarness({ island: 'math' });
    setup(h);
    expect(startCheck(state(h), 'bridge', 'stone', NOW)).toEqual({ ok: false, reason: 'not-word-island' });
  });

  it('every reason has its own Hebrew sentence, no Latin letters', () => {
    const reasons = ['locked', 'no-key', 'night', 'no-hearts', 'tier-locked', 'mobs-waiting', 'scroll-hearts', 'not-word-island'] as const;
    const texts = reasons.map((r) => blockText(r));
    expect(new Set(texts).size).toBe(reasons.length);
    for (const t of texts) expect(t).not.toMatch(/[A-Za-z]/);
  });

  it('agrees with core canStartRun when the island is the word island', () => {
    const h = makeHarness();
    setup(h, { keys: 1, freeUsed: ['bridge', 'duel'], stars: { duel: [2, 0, 0] } });
    for (const st of CITADEL_STATIONS) {
      for (const tier of CITADEL_TIERS) {
        expect(startCheck(state(h), st, tier, NOW)).toEqual(canStartRun(state(h), st, tier, NOW));
      }
    }
  });
});

describe('citadel hub model: tiers, stars, suggestion', () => {
  it('stone is open, iron after 2 stars at stone, diamond after 2 stars at iron', () => {
    const h = makeHarness();
    setup(h, { stars: { bridge: [1, 0, 0], duel: [2, 0, 0], detective: [3, 2, 0], forge: [3, 1, 0] } });
    const open = (st: CitadelStation): boolean[] => stationView(state(h), st, NOW).tiers.map((t) => t.open);
    expect(open('bridge')).toEqual([true, false, false]);
    expect(open('duel')).toEqual([true, true, false]);
    expect(open('detective')).toEqual([true, true, true]);
    expect(open('forge')).toEqual([true, true, false]);
    expect(open('arena')).toEqual([true, false, false]);
  });

  it('a closed tier says how to open it: 2 stars at the tier below', () => {
    const h = makeHarness();
    setup(h, { stars: { duel: [2, 0, 0] } });
    const v = stationView(state(h), 'duel', NOW);
    expect(v.tiers[0]!.lockedText).toBeNull();
    expect(v.tiers[1]!.lockedText).toBeNull();
    expect(v.tiers[2]!.lockedText).toBe(T.tierLocked(2, 'iron'));
    const fresh = stationView(state(h), 'bridge', NOW);
    expect(fresh.tiers[1]!.lockedText).toBe(T.tierLocked(2, 'stone'));
    expect(fresh.tiers[1]!.lockedText).toContain('שני כוכבים');
  });

  it('suggests the highest open tier, and one down after two weak runs', () => {
    const h = makeHarness();
    setup(h, { stars: { duel: [3, 2, 0], forge: [3, 2, 0] }, recent: { forge: [3, 1, 0] } });
    expect(stationView(state(h), 'duel', NOW).suggested).toBe('diamond');
    expect(stationView(state(h), 'forge', NOW).suggested).toBe('iron');
    expect(stationView(state(h), 'bridge', NOW).suggested).toBe('stone');
    expect(stationView(state(h), 'duel', NOW).suggested).toBe(suggestTier(state(h), 'duel'));
  });

  it('counts the stars of a station and of the tower', () => {
    const h = makeHarness();
    setup(h, { stars: { bridge: [3, 2, 1], arena: [3, 0, 0], scroll: [3, 3, 3] } });
    expect(stationView(state(h), 'bridge', NOW).starsTotal).toBe(6);
    expect(towerStars(state(h))).toBe(9);
    expect(MAX_TOWER_STARS).toBe(45);
  });

  it('the free run is on until it is used today', () => {
    const h = makeHarness();
    setup(h, { freeUsed: ['duel'] });
    expect(stationView(state(h), 'bridge', NOW).free).toBe(true);
    expect(stationView(state(h), 'duel', NOW).free).toBe(false);
    setup(h, { opened: ['bridge'] });
    expect(stationView(state(h), 'duel', NOW).free).toBe(false);
  });
});

// ───────────────────────── the screen ─────────────────────────

describe('citadel hub screen: layout and status', () => {
  it('draws the six stations in order, the three keys, the seals and the star total', async () => {
    const h = makeHarness();
    setup(h, { keys: 2, stars: { bridge: [3, 1, 0] }, seals: { 'w-a': ['bridge', 'duel', 'arena'], 'w-b': ['bridge'] } });
    const { root } = await open(h);
    const ids = Array.from(root.querySelectorAll('[data-testid^="citadel-station-"]'))
      .map((e) => e.getAttribute('data-testid'))
      .filter((id) => !id!.startsWith('citadel-station-stars-'));
    expect(ids).toEqual(CITADEL_STATIONS.map((s) => `citadel-station-${s}`));
    expect(q(root, 'citadel-keys')!.getAttribute('data-keys')).toBe('2');
    expect([0, 1, 2].map((i) => q(root, `citadel-key-${i}`)!.getAttribute('data-lit'))).toEqual(['true', 'true', 'false']);
    expect(text(root, 'citadel-keys')).toContain(C.keyCount(2));
    expect(q(root, 'citadel-seals')!.getAttribute('data-count')).toBe('1');
    expect(text(root, 'citadel-seals')).toBe(T.sealCount(1));
    expect(q(root, 'citadel-stars-total')!.getAttribute('data-total')).toBe('4');
    expect(text(root, 'citadel-stars-total')).toContain(T.starsTotal(4, 45));
    expect(text(root, 'citadel-station-stars-bridge')).toContain(T.tileStars(4, 9));
  });

  it('shows the title and a back button that goes back', async () => {
    const h = makeHarness();
    setup(h);
    const router = h.ctx.router as { back: () => Promise<void> };
    const back = vi.spyOn(router, 'back');
    const { root } = await open(h);
    expect(root.querySelector('.screen-title')!.textContent).toBe(C.name);
    tap(root, 'back');
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('a closed station is marked locked and its reason is shown on tap', async () => {
    const h = makeHarness();
    setup(h, { opened: ['bridge'] });
    const { root } = await open(h);
    expect(q(root, 'citadel-station-duel')!.getAttribute('data-state')).toBe('locked');
    expect(q(root, 'citadel-station-bridge')!.getAttribute('data-state')).toBe('open');
    tap(root, 'citadel-station-duel');
    expect(q(root, 'citadel-detail')!.getAttribute('data-station')).toBe('duel');
    expect(text(root, 'citadel-locked')).toBe(lockedText(state(h), 'duel'));
    expect(btn(root, 'citadel-start').disabled).toBe(true);
    expect(q(root, 'citadel-reason')!.getAttribute('data-block')).toBe('locked');
    expect(text(root, 'citadel-reason')).toBe(lockedText(state(h), 'duel'));
  });

  it('opens on a station with a free run, or the station from params', async () => {
    const h = makeHarness();
    setup(h, { freeUsed: ['bridge', 'duel'] });
    const a = await open(h);
    expect(q(a.root, 'citadel-detail')!.getAttribute('data-station')).toBe('detective');
    a.screen.unmount();
    mounted = null;
    const b = await open(h, { station: 'arena', tier: 'stone' });
    expect(q(b.root, 'citadel-detail')!.getAttribute('data-station')).toBe('arena');
  });

  it('a free-run chip sits on the tiles that still have one', async () => {
    const h = makeHarness();
    setup(h, { freeUsed: ['duel'] });
    const { root } = await open(h);
    expect(q(root, 'citadel-station-bridge')!.getAttribute('data-free')).toBe('true');
    expect(q(root, 'citadel-station-bridge')!.textContent).toContain(T.tileFree);
    expect(q(root, 'citadel-station-duel')!.getAttribute('data-free')).toBe('false');
    expect(q(root, 'citadel-station-duel')!.textContent).not.toContain(T.tileFree);
  });

  it('every interactive element has a data-testid, no input or focusable field, no Latin text or label', async () => {
    const h = makeHarness();
    setup(h, { stars: { bridge: [3, 2, 0] } });
    const { root } = await open(h);
    for (const b of Array.from(root.querySelectorAll('button'))) expect(b.getAttribute('data-testid')).toBeTruthy();
    expect(root.querySelector('input, textarea, select, [contenteditable], [tabindex]')).toBeNull();
    expect(root.textContent).not.toMatch(/[A-Za-z]/);
    for (const el of Array.from(root.querySelectorAll('[aria-label], [title], [alt], [placeholder]'))) {
      const v = ['aria-label', 'title', 'alt', 'placeholder'].map((a) => el.getAttribute(a) ?? '').join('');
      expect(v).not.toMatch(/[A-Za-z]/);
    }
  });
});

describe('citadel hub screen: tier picker and suggestion', () => {
  it('shows each tier with its stars, locks the closed ones and says why', async () => {
    const h = makeHarness();
    setup(h, { stars: { bridge: [3, 0, 0] } });
    const { root } = await open(h, { station: 'bridge' });
    const t = (tier: CitadelTier): HTMLElement => q(root, `citadel-tier-${tier}`)!;
    expect(t('stone').getAttribute('data-stars')).toBe('3');
    expect(t('stone').getAttribute('data-open')).toBe('true');
    expect(t('iron').getAttribute('data-open')).toBe('true');
    expect(t('diamond').getAttribute('data-open')).toBe('false');
    expect(t('stone').querySelectorAll('.hub-star.is-on').length).toBe(3);
    expect(t('iron').querySelectorAll('.hub-star.is-on').length).toBe(0);
    tap(root, 'citadel-tier-diamond');
    expect(text(root, 'citadel-reason')).toBe(T.tierLocked(2, 'iron'));
    expect(btn(root, 'citadel-start').disabled).toBe(true);
    tap(root, 'citadel-tier-iron');
    expect(q(root, 'citadel-reason')).toBeNull();
    expect(btn(root, 'citadel-start').disabled).toBe(false);
  });

  it('preselects and badges the suggested tier (the highest open one)', async () => {
    const h = makeHarness();
    setup(h, { stars: { duel: [3, 2, 0] } });
    const { root } = await open(h, { station: 'duel' });
    expect(q(root, 'citadel-detail')!.getAttribute('data-tier')).toBe('diamond');
    expect(q(root, 'citadel-tier-diamond')!.getAttribute('data-suggested')).toBe('true');
    expect(q(root, 'citadel-tier-diamond')!.textContent).toContain(T.suggested);
    expect(q(root, 'citadel-tier-stone')!.getAttribute('data-suggested')).toBe('false');
    expect(q(root, 'citadel-tier-stone')!.textContent).not.toContain(T.suggested);
    expect(q(root, 'citadel-tier-hint')).toBeNull();
  });

  it('after two weak runs it suggests one tier down, gently, and never forces it', async () => {
    const h = makeHarness();
    setup(h, { stars: { forge: [3, 2, 0] }, recent: { forge: [1, 0] } });
    const { root } = await open(h, { station: 'forge' });
    expect(q(root, 'citadel-detail')!.getAttribute('data-tier')).toBe('iron');
    expect(q(root, 'citadel-tier-iron')!.getAttribute('data-suggested')).toBe('true');
    expect(text(root, 'citadel-tier-hint')).toBe(T.tryTier('iron'));
    expect(text(root, 'citadel-tier-hint')).toContain('נסו את דרגת הברזל');
    // the child may still pick the higher open tier
    tap(root, 'citadel-tier-diamond');
    expect(q(root, 'citadel-detail')!.getAttribute('data-tier')).toBe('diamond');
    expect(btn(root, 'citadel-start').disabled).toBe(false);
  });

  it('a params tier is used, and a station change takes that station\'s suggestion', async () => {
    const h = makeHarness();
    setup(h, { stars: { duel: [3, 2, 0], forge: [2, 0, 0] } });
    const { root } = await open(h, { station: 'duel', tier: 'stone' });
    expect(q(root, 'citadel-detail')!.getAttribute('data-tier')).toBe('stone');
    tap(root, 'citadel-station-forge');
    expect(q(root, 'citadel-detail')!.getAttribute('data-tier')).toBe('iron');
    expect(q(root, 'citadel-station-forge')!.getAttribute('data-selected')).toBe('true');
    expect(q(root, 'citadel-station-duel')!.getAttribute('data-selected')).toBe('false');
    expect(text(root, 'citadel-detail-name')).toBe(C.stations.forge);
  });

  it('opening iron: the picker follows the stars of the saved game', async () => {
    const h = makeHarness();
    setup(h, { stars: { bridge: [1, 0, 0] } });
    const { root } = await open(h, { station: 'bridge' });
    expect(q(root, 'citadel-tier-iron')!.getAttribute('data-open')).toBe('false');
    h.ctx.store.update((s) => { s.citadel.stars.bridge = [2, 0, 0]; });
    expect(openTiers(state(h), 'bridge')).toEqual(['stone', 'iron']);
    expect(q(root, 'citadel-tier-iron')!.getAttribute('data-open')).toBe('true');
  });

  it('the scroll warns that hearts are at stake', async () => {
    const h = makeHarness();
    setup(h);
    const { root } = await open(h, { station: 'scroll' });
    expect(q(root, 'citadel-detail')!.textContent).toContain(T.scrollHearts);
    tap(root, 'citadel-station-bridge');
    expect(q(root, 'citadel-detail')!.textContent).not.toContain(T.scrollHearts);
  });
});

describe('citadel hub screen: why Start is disabled', () => {
  const cases: { name: string; over: Parameters<typeof setup>[1]; station: CitadelStation; block: string }[] = [
    { name: 'no key', over: { keys: 0, freeUsed: ['bridge'] }, station: 'bridge', block: 'no-key' },
    { name: 'night', over: { night: true }, station: 'bridge', block: 'night' },
    { name: 'no hearts', over: { hearts: 0 }, station: 'bridge', block: 'no-hearts' },
    { name: 'scroll with 2 hearts', over: { hearts: 2 }, station: 'scroll', block: 'scroll-hearts' },
    { name: 'creatures waiting', over: { mobs: ['w-x'] }, station: 'scroll', block: 'mobs-waiting' },
  ];
  for (const c of cases) {
    it(`${c.name}: the reason is shown and the button is disabled`, async () => {
      const h = makeHarness();
      setup(h, c.over);
      const { root } = await open(h, { station: c.station, tier: 'stone' });
      expect(btn(root, 'citadel-start').disabled).toBe(true);
      expect(q(root, 'citadel-reason')!.getAttribute('data-block')).toBe(c.block);
      expect(text(root, 'citadel-reason')).toBe(blockText(c.block as never));
      expect(q(root, 'citadel-cost')).toBeNull();
      // a disabled button starts nothing
      btn(root, 'citadel-start').click();
      expect(h.went).toEqual([]);
    });
  }

  it('on the math island the start is closed with its own reason', async () => {
    const h = makeHarness({ island: 'math' });
    setup(h);
    const { root } = await open(h, { station: 'bridge' });
    expect(btn(root, 'citadel-start').disabled).toBe(true);
    expect(q(root, 'citadel-reason')!.getAttribute('data-block')).toBe('not-word-island');
  });

  it('a click on a start that became blocked after drawing does nothing and plays the wrong sound', async () => {
    const h = makeHarness();
    setup(h);
    const { root } = await open(h, { station: 'bridge' });
    const start = btn(root, 'citadel-start');
    // the state changes without a store notification (e.g. the hearts ran out elsewhere)
    state(h).hearts = 0;
    start.click();
    expect(h.went).toEqual([]);
    expect(h.sfx).toContain('wrong');
    expect(state(h).citadel.keys).toBe(2);
  });
});

// ───────────────────────── starting a run ─────────────────────────

describe('citadel hub screen: starting a run', () => {
  it('the first run of the day at a station is free: no key spent, the day is marked, the host is opened', async () => {
    const h = makeHarness();
    setup(h, { keys: 2 });
    const { root } = await open(h, { station: 'bridge', tier: 'stone' });
    expect(q(root, 'citadel-cost')!.getAttribute('data-free')).toBe('true');
    expect(text(root, 'citadel-cost')).toBe(T.freeRun);
    tap(root, 'citadel-start');
    expect(state(h).citadel.keys).toBe(2);
    expect(state(h).citadel.dailyFree.bridge).toBe(todayKey(NOW));
    expect(h.went).toEqual([{ id: 'citadel-station', params: { station: 'bridge', tier: 'stone', free: '1' } }]);
    expect(h.sfx).toContain('key');
  });

  it('a second run the same day spends one key', async () => {
    const h = makeHarness();
    setup(h, { keys: 2, freeUsed: ['duel'] });
    const { root } = await open(h, { station: 'duel', tier: 'stone' });
    expect(q(root, 'citadel-cost')!.getAttribute('data-free')).toBe('false');
    expect(text(root, 'citadel-cost')).toBe(T.costsKey);
    tap(root, 'citadel-start');
    expect(state(h).citadel.keys).toBe(1);
    expect(h.went).toEqual([{ id: 'citadel-station', params: { station: 'duel', tier: 'stone', free: '0' } }]);
  });

  it('the free run is per station: another station is still free, keys untouched', async () => {
    const h = makeHarness();
    setup(h, { keys: 1, freeUsed: ['bridge'] });
    const { root } = await open(h, { station: 'duel', tier: 'stone' });
    tap(root, 'citadel-start');
    expect(state(h).citadel.keys).toBe(1);
    expect(h.went[0]!.params).toEqual({ station: 'duel', tier: 'stone', free: '1' });
  });

  it('passes the picked tier and spends the key for an iron run', async () => {
    const h = makeHarness();
    setup(h, { keys: 3, freeUsed: ['arena'], stars: { arena: [2, 0, 0] } });
    const { root } = await open(h, { station: 'arena' });
    tap(root, 'citadel-tier-stone');
    tap(root, 'citadel-tier-iron');
    tap(root, 'citadel-start');
    expect(h.went).toEqual([{ id: 'citadel-station', params: { station: 'arena', tier: 'iron', free: '0' } }]);
    expect(state(h).citadel.keys).toBe(2);
  });

  it('a double tap starts one run and spends one key', async () => {
    const h = makeHarness();
    setup(h, { keys: 3, freeUsed: ['bridge'] });
    let release: () => void = () => undefined;
    const router = h.ctx.router as { go: (id: string, p?: Params) => Promise<void> };
    const calls: string[] = [];
    router.go = (id: string): Promise<void> => {
      calls.push(id);
      return new Promise((res) => { release = res; });
    };
    const { root } = await open(h, { station: 'bridge', tier: 'stone' });
    const start = btn(root, 'citadel-start');
    start.click();
    start.click();
    expect(calls).toEqual(['citadel-station']);
    expect(state(h).citadel.keys).toBe(2);
    release();
  });

  it('with the last key it can still start; with none left the next start is closed', async () => {
    const h = makeHarness();
    setup(h, { keys: 1, freeUsed: ['bridge'] });
    const { root } = await open(h, { station: 'bridge', tier: 'stone' });
    tap(root, 'citadel-start');
    expect(state(h).citadel.keys).toBe(0);
    // the store notified: the screen redraws closed
    await vi.waitFor(() => expect(btn(root, 'citadel-start').disabled).toBe(true));
    expect(q(root, 'citadel-reason')!.getAttribute('data-block')).toBe('no-key');
    expect(q(root, 'citadel-keys')!.getAttribute('data-keys')).toBe('0');
  });

  it('gives the key back when the router fails to open the run', async () => {
    const h = makeHarness();
    setup(h, { keys: 2, freeUsed: ['duel'] });
    (h.ctx.router as unknown as { go: () => Promise<void> }).go = () => Promise.reject(new Error('boom'));
    const { root } = await open(h, { station: 'duel', tier: 'stone' });
    tap(root, 'citadel-start');
    await vi.waitFor(() => expect(h.toasts).toContain(T.startFailed));
    expect(state(h).citadel.keys).toBe(2);
  });

  it('gives the free run back when the router fails, and restores yesterday\'s mark', async () => {
    const h = makeHarness();
    setup(h, { keys: 2 });
    h.ctx.store.update((s) => { s.citadel.dailyFree.bridge = '2020-01-01'; });
    (h.ctx.router as unknown as { go: () => Promise<void> }).go = () => Promise.reject(new Error('boom'));
    const { root } = await open(h, { station: 'bridge', tier: 'stone' });
    tap(root, 'citadel-start');
    await vi.waitFor(() => expect(h.toasts).toContain(T.startFailed));
    expect(state(h).citadel.dailyFree.bridge).toBe('2020-01-01');
    expect(state(h).citadel.keys).toBe(2);
    // and a fresh start works again after the failure
    (h.ctx.router as { go: (id: string, p?: Params) => Promise<void> }).go = async (id, p) => { h.went.push({ id: id as never, params: p }); };
    await vi.waitFor(() => expect(btn(root, 'citadel-start').disabled).toBe(false));
    tap(root, 'citadel-start');
    expect(h.went.length).toBe(1);
  });

  it('never opens the phone keyboard: no focusable field, no focus call on start', async () => {
    const h = makeHarness();
    setup(h);
    const { root } = await open(h);
    tap(root, 'citadel-start');
    expect(root.querySelector('input, textarea')).toBeNull();
  });
});

describe('citadel hub screen: live updates', () => {
  it('redraws when the keys change in the store, and stops after unmount', async () => {
    const h = makeHarness();
    setup(h, { keys: 0 });
    const { root, screen } = await open(h);
    expect(q(root, 'citadel-keys')!.getAttribute('data-keys')).toBe('0');
    h.ctx.store.update((s) => { s.citadel.keys = 3; });
    expect(q(root, 'citadel-keys')!.getAttribute('data-keys')).toBe('3');
    expect(text(root, 'citadel-keys')).toContain(C.keyCount(3));
    screen.unmount();
    mounted = null;
    expect(() => h.ctx.store.update((s) => { s.citadel.keys = 1; })).not.toThrow();
  });
});

// ───────────── review e1p2 (citadel hub): icons over rules text, silhouettes, the picker in view ─────────────

describe('citadel hub screen: a child sees stations, not rules', () => {
  it('no rules paragraphs: the key rule is an icon (mining round → key) beside three key slots', async () => {
    const h = makeHarness();
    setup(h, { opened: ['bridge'], keys: 1 });
    const { root } = await open(h);
    expect(root.textContent).not.toMatch(/סיבוב כרייה|תחנות שונות|עד 3/);
    expect(root.querySelector('.hub-hint, .hub-lead')).toBeNull();
    const rule = q(root, 'citadel-key-rule');
    expect(rule, 'the key rule icon').not.toBeNull();
    expect(rule!.getAttribute('role')).toBe('img');
    expect(rule!.getAttribute('aria-label')).toBe(T.keyRuleAria(CITADEL.maxKeys));
    expect(rule!.querySelectorAll('svg').length).toBeGreaterThanOrEqual(2);
    expect((rule!.textContent ?? '').trim()).toBe('');
    expect(root.querySelectorAll('[data-testid^="citadel-key-"][data-lit]').length).toBe(CITADEL.maxKeys);
  });

  it('a locked station is a silhouette with one "opens after" chip and no padlock', async () => {
    const h = makeHarness();
    setup(h, { opened: ['bridge'] });
    const { root } = await open(h);
    expect(root.querySelector('.hub-tile-lock')).toBeNull();
    expect(q(root, 'citadel-station-chip-bridge')).toBeNull();
    for (const st of CITADEL_STATIONS.filter((s) => s !== 'bridge')) {
      const tile = q(root, `citadel-station-${st}`)!;
      expect(tile.classList.contains('is-silhouette'), st).toBe(true);
      const chips = tile.querySelectorAll('.chip');
      expect(chips.length, st).toBe(1);
      expect(chips[0]!.getAttribute('data-testid')).toBe(`citadel-station-chip-${st}`);
      expect(chips[0]!.textContent).toBe(T.opensAfter(BIOME_NAMES[CITADEL.openAtBoss[st]]));
      expect(tile.getAttribute('aria-label')).toBe(T.tileAria(C.stations[st], lockedText(state(h), st)));
    }
    expect(q(root, 'citadel-station-bridge')!.classList.contains('is-silhouette')).toBe(false);
  });

  it('the level picker is scrolled into view on open and when a station is tapped', async () => {
    const h = makeHarness();
    setup(h, { opened: ['bridge', 'duel'] });
    const calls: Array<{ id: string | null; cls: string; opts: unknown }> = [];
    const spy = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(function (this: HTMLElement, o?: unknown) {
      calls.push({ id: this.getAttribute('data-testid'), cls: this.className, opts: o });
    });
    try {
      const { root } = await open(h);
      expect(calls.some((c) => c.id === 'citadel-start'), 'the start button is brought into view on open').toBe(true);
      calls.length = 0;
      tap(root, 'citadel-station-duel');
      expect(calls.some((c) => c.id === 'citadel-start'), 'the start button is brought into view on a tap').toBe(true);
    } finally {
      spy.mockRestore();
    }
  });
});
