/**
 * The citadel hub (spelling-advanced-gameplay §1–§4; task U-CITHUB): the six stations with their lock reasons, the tier
 * picker with the suggested tier and the stars, the keys, the seal count, and "יוצאים לדרך" (a run).
 *
 * The screen only draws what core/citadel.ts says (canStartRun, openTiers, suggestTier, sealedCount) and starts a run
 * through startRun + router.go('citadel-station', { station, tier, free }). The model functions are exported without
 * any DOM (stationView, startCheck, lockedText, blockText) so the tests, and any caller, read the same rules.
 *
 * Running a run: the hub is the ONE place that spends the key (or the day's free run) with core startRun. The host
 * (citadel-station.ts) must NOT call startRun again; it reads params.free ('1' | '0') to settle the chest
 * (settleRun opts.free). If the router fails to open the run, the key (or the free run) is given back.
 *
 * Review e1p2: no rules paragraphs (icons instead), locked stations are silhouettes with one chip, and the start
 * button (the bottom of the level picker) is scrolled into view on open and on every station tap.
 *
 * Test ids (data-testid):
 *   citadel-keys (data-keys), citadel-key-rule (the pickaxe → key icon), citadel-key-0..2 (data-lit),
 *   citadel-seals (data-count), citadel-stars-total (data-total),
 *   citadel-stations (the grid), citadel-station-<bridge|duel|detective|forge|arena|scroll>
 *     (button; data-state "open" | "locked", data-free, data-selected), citadel-station-stars-<station>,
 *     citadel-station-chip-<station> (the one "opens after" chip of a locked, silhouette tile),
 *   citadel-detail (data-station, data-tier), citadel-tiers, citadel-tier-<stone|iron|diamond>
 *     (button; data-open, data-suggested, data-selected, data-stars), citadel-tier-hint (the gentle "נסו את דרגת הברזל"),
 *   citadel-locked (the lock reason of a closed station), citadel-cost (data-free), citadel-reason (data-block),
 *   citadel-start (button), back (the header's back button).
 */
import { citadelKeySvg, ringPickaxeSvg, stationIconSvg, tierOreSvg } from '../../art';
import { lockSvg } from '../../art/ui';
import { CITADEL, canStartRun, openTiers, sealedCount, startRun, suggestTier } from '../../core/citadel';
import type { CitadelBlock } from '../../core/citadel';
import { todayKey } from '../../core/state';
import { CITADEL_STATIONS, CITADEL_TIERS } from '../../core/types';
import type { CitadelStation, CitadelTier, SaveState } from '../../core/types';
import { CITADEL_COMMON as C } from '../../i18n/citadel/common';
import { CITADEL_HUB as T } from '../../i18n/citadel/hub';
import { BIOME_NAMES } from '../../i18n/he-game';
import { stoneButton } from '../components/button';
import { screenHeader } from '../components/panel';
import { h, markup, pulse, setChildren } from '../dom';
import { defineScreen } from '../screen-kit';
import './citadel.css';

// ───────────────────────── the model (no DOM) ─────────────────────────

/** The stations that count in the tower (5 × 3 tiers × 3 stars). The scroll is the boss. */
const STAR_STATIONS = CITADEL_STATIONS.filter((s) => s !== 'scroll');
export const MAX_TOWER_STARS = STAR_STATIONS.length * CITADEL_TIERS.length * 3;

export type HubBlock = CitadelBlock | 'not-word-island' | 'scroll-hearts';

export interface TierView {
  tier: CitadelTier;
  open: boolean;
  /** Best stars at this tier, 0..3. */
  stars: number;
  /** Why it is closed (null when open). */
  lockedText: string | null;
}

export interface StationView {
  station: CitadelStation;
  opened: boolean;
  /** Why it is closed (null when opened). */
  lockedText: string | null;
  stars: [number, number, number];
  /** Sum of the three tiers (0..9). */
  starsTotal: number;
  tiers: TierView[];
  suggested: CitadelTier;
  /** The day's free run is still there (an opened station whose last free run was not today). */
  free: boolean;
}

const starsOf = (state: SaveState, station: CitadelStation): [number, number, number] =>
  state.citadel.stars[station] ?? [0, 0, 0];

/** Total stars of the five tower stations (0..45). */
export function towerStars(state: SaveState): number {
  let n = 0;
  for (const s of STAR_STATIONS) for (const v of starsOf(state, s)) n += v;
  return n;
}

/**
 * Why a closed station is closed: it waits for the station before it (stations open in order), else the boss of its
 * biome or the fast lane (the scroll: the boss of the fire biome or the citadel mastered).
 */
export function lockedText(state: SaveState, station: CitadelStation): string | null {
  if (state.citadel.opened.includes(station)) return null;
  const firstClosed = CITADEL_STATIONS.find((s) => !state.citadel.opened.includes(s));
  if (firstClosed !== undefined && firstClosed !== station) return T.lockedByStation(C.stations[firstClosed]);
  const biome = BIOME_NAMES[CITADEL.openAtBoss[station]];
  if (station === 'scroll') return T.lockedScroll(biome, CITADEL.scrollStars, CITADEL.scrollTier);
  const lane = CITADEL.fastLane[station];
  return T.lockedByBoss(biome, lane.kind, lane.count);
}

/** Why a tier is closed (null when it is open): iron and diamond open with 2 stars on the tier below. */
function tierLockedText(open: readonly CitadelTier[], tier: CitadelTier): string | null {
  if (open.includes(tier)) return null;
  const i = CITADEL_TIERS.indexOf(tier);
  return T.tierLocked(CITADEL.tierOpenStars, CITADEL_TIERS[Math.max(0, i - 1)] as CitadelTier);
}

export function stationView(state: SaveState, station: CitadelStation, now: number): StationView {
  const stars = starsOf(state, station);
  const open = openTiers(state, station);
  const opened = state.citadel.opened.includes(station);
  return {
    station,
    opened,
    lockedText: lockedText(state, station),
    stars,
    starsTotal: stars[0] + stars[1] + stars[2],
    tiers: CITADEL_TIERS.map((tier, i) => ({
      tier, open: open.includes(tier), stars: stars[i] as number, lockedText: tierLockedText(open, tier),
    })),
    suggested: suggestTier(state, station),
    free: opened && state.citadel.dailyFree[station] !== todayKey(now),
  };
}

/** canStartRun, plus the island (the citadel is the word island's) and the scroll's own hearts line. */
export function startCheck(state: SaveState, station: CitadelStation, tier: CitadelTier, now: number):
  { ok: true; free: boolean } | { ok: false; reason: HubBlock } {
  if (state.currentIsland !== 'word') return { ok: false, reason: 'not-word-island' };
  const can = canStartRun(state, station, tier, now);
  if (can.ok) return can;
  if (can.reason === 'no-hearts' && station === 'scroll' && state.hearts > 0) return { ok: false, reason: 'scroll-hearts' };
  return can;
}

/** The sentence under the start button when it is disabled. */
export function blockText(reason: HubBlock): string {
  return T.blocks[reason];
}

// ───────────────────────── the screen ─────────────────────────

const isStation = (v: string | undefined): v is CitadelStation => CITADEL_STATIONS.includes(v as CitadelStation);
const isTier = (v: string | undefined): v is CitadelTier => CITADEL_TIERS.includes(v as CitadelTier);

const stars3 = (n: number): HTMLElement =>
  h('span', { class: 'hub-stars', 'aria-hidden': 'true' },
    [0, 1, 2].map((i) => h('span', { class: ['hub-star', i < n && 'is-on'] }, i < n ? '★' : '☆')));

/** The station the hub opens on: the one in params, else an open one with a free run, else any open one. */
function initialStation(state: SaveState, now: number, param: string | undefined): CitadelStation {
  if (isStation(param)) return param;
  const opened = CITADEL_STATIONS.filter((s) => state.citadel.opened.includes(s));
  const check = (s: CitadelStation) => startCheck(state, s, suggestTier(state, s), now);
  const startable = opened.filter((s) => check(s).ok);
  const free = startable.find((s) => {
    const c = check(s);
    return c.ok && c.free;
  });
  return free ?? startable[0] ?? opened[0] ?? 'bridge';
}

export const citadelScreen = defineScreen({
  name: 'citadel',
  fullscreen: true,
  build(env) {
    const { ctx, el, params } = env;
    let station: CitadelStation = initialStation(ctx.store.get(), ctx.now(), params.station);
    let tier: CitadelTier = isTier(params.tier) ? params.tier : suggestTier(ctx.store.get(), station);
    let starting = false;

    const status = h('section', { class: 'panel hub-status', testid: 'citadel-status' });
    const grid = h('div', { class: 'hub-grid', testid: 'citadel-stations' });
    const detail = h('section', { class: 'panel hub-detail', testid: 'citadel-detail' });

    /** Brings the level picker's bottom (the start button) into view: at 360x640 it sits under the grid. */
    const showPicker = (behavior: ScrollBehavior): void => {
      detail.querySelector<HTMLElement>('[data-testid="citadel-start"]')?.scrollIntoView?.({ block: 'nearest', behavior });
    };

    const selectStation = (next: CitadelStation): void => {
      if (next !== station) {
        station = next;
        tier = suggestTier(ctx.store.get(), next);
      }
      ctx.audio.sfx('tap');
      render();
      const sel = grid.querySelector<HTMLElement>(`[data-testid="citadel-station-${next}"]`);
      if (sel) pulse(sel, 'is-bounce', 400);
      showPicker('smooth');
    };

    const selectTier = (next: CitadelTier): void => {
      tier = next;
      ctx.audio.sfx('tap');
      render();
      const sel = detail.querySelector<HTMLElement>(`[data-testid="citadel-tier-${next}"]`);
      if (sel) pulse(sel, 'is-bounce', 400);
    };

    const start = (): void => {
      if (starting) return;
      const state = ctx.store.get();
      const now = ctx.now();
      const can = startCheck(state, station, tier, now);
      if (!can.ok) {
        ctx.audio.sfx('wrong');
        return;
      }
      starting = true;
      const go = { station, tier };
      const before = { keys: state.citadel.keys, daily: state.citadel.dailyFree[go.station] };
      let free = false;
      ctx.store.update((s) => { free = startRun(s, go.station, go.tier, now).free; });
      ctx.audio.sfx('key');
      void ctx.router
        .go('citadel-station', { station: go.station, tier: go.tier, free: free ? '1' : '0' })
        .catch(() => {
          // the run never opened: nothing was played, so give back what was spent
          ctx.store.update((s) => {
            if (free) {
              if (before.daily === undefined) delete s.citadel.dailyFree[go.station];
              else s.citadel.dailyFree[go.station] = before.daily;
            } else {
              s.citadel.keys = Math.min(CITADEL.maxKeys, Math.max(s.citadel.keys, before.keys));
            }
          });
          ctx.toast(T.startFailed);
        })
        .finally(() => { starting = false; });
    };

    // ───────────── drawing ─────────────

    const drawStatus = (state: SaveState): void => {
      const keys = state.citadel.keys;
      const seals = sealedCount(state);
      const stars = towerStars(state);
      setChildren(
        status,
        h('div', { class: 'hub-keys', testid: 'citadel-keys', 'data-keys': keys, role: 'img', 'aria-label': T.keysAria(keys) },
          h('span', { class: 'hub-key-rule', testid: 'citadel-key-rule', role: 'img', 'aria-label': T.keyRuleAria(CITADEL.maxKeys) },
            markup(ringPickaxeSvg(false), 'hub-rule-ico'),
            h('span', { class: 'hub-rule-arrow', 'aria-hidden': 'true' }),
            markup(citadelKeySvg(), 'hub-rule-ico')),
          h('span', { class: 'hub-key-row', 'aria-hidden': 'true' },
            Array.from({ length: CITADEL.maxKeys }, (_, i) =>
              h('span', { class: ['hub-key', i < keys && 'is-lit'], testid: `citadel-key-${i}`, 'data-lit': String(i < keys) },
                markup(citadelKeySvg(), 'hub-key-ico')))),
          h('span', { class: 'hub-status-text' }, C.keyCount(keys)),
        ),
        h('div', { class: 'hub-seals', testid: 'citadel-seals', 'data-count': seals },
          h('span', { class: 'hub-seal-ico', 'aria-hidden': 'true' }),
          h('span', { class: 'hub-status-text' }, T.sealCount(seals)),
        ),
        h('div', { class: 'hub-total', testid: 'citadel-stars-total', 'data-total': stars },
          h('span', { class: 'hub-total-star', 'aria-hidden': 'true' }, '★'),
          h('span', { class: 'hub-status-text' }, T.starsTotal(stars, MAX_TOWER_STARS)),
        ),
      );
    };

    const drawGrid = (state: SaveState): void => {
      setChildren(grid, CITADEL_STATIONS.map((st) => {
        const v = stationView(state, st, ctx.now());
        const name = C.stations[st];
        return h('button', {
          type: 'button',
          class: ['hub-tile', !v.opened && 'is-locked is-silhouette', st === station && 'is-selected'],
          testid: `citadel-station-${st}`,
          'data-state': v.opened ? 'open' : 'locked',
          'data-free': String(v.free),
          'data-selected': String(st === station),
          'aria-label': T.tileAria(name, v.lockedText),
          onclick: () => selectStation(st),
        },
          h('span', { class: 'hub-tile-art', 'aria-hidden': 'true' }, markup(stationIconSvg(st), 'hub-tile-ico')),
          h('span', { class: 'hub-tile-name' }, name),
          !v.opened
            ? h('span', { class: 'hub-tile-chip chip', testid: `citadel-station-chip-${st}` },
              T.opensAfter(BIOME_NAMES[CITADEL.openAtBoss[st]]))
            : null,
          v.opened
            ? h('span', { class: 'hub-tile-stars', testid: `citadel-station-stars-${st}`, 'data-stars': v.starsTotal },
              '★ ', T.tileStars(v.starsTotal, 9))
            : null,
          v.opened && v.free ? h('span', { class: 'hub-tile-free chip chip-good' }, T.tileFree) : null,
        );
      }));
    };

    const drawDetail = (state: SaveState): void => {
      const now = ctx.now();
      const v = stationView(state, station, now);
      const check = startCheck(state, station, tier, now);
      detail.setAttribute('data-station', station);
      detail.setAttribute('data-tier', tier);

      const tierRow = h('div', { class: 'hub-tiers', testid: 'citadel-tiers' }, v.tiers.map((t) =>
        h('button', {
          type: 'button',
          class: ['hub-tier', !t.open && 'is-locked', t.tier === tier && 'is-selected', t.tier === v.suggested && v.opened && 'is-suggested'],
          testid: `citadel-tier-${t.tier}`,
          'data-open': String(t.open),
          'data-suggested': String(v.opened && t.tier === v.suggested),
          'data-selected': String(t.tier === tier),
          'data-stars': t.stars,
          'aria-label': T.tierStarsAria(C.tiers[t.tier], t.stars),
          onclick: () => selectTier(t.tier),
        },
          t.open
            ? markup(tierOreSvg(t.tier), 'hub-tier-ico')
            : h('span', { class: 'hub-tier-ico hub-tier-lock', 'aria-hidden': 'true' }, markup(lockSvg(), 'hub-lock-ico')),
          h('span', { class: 'hub-tier-name' }, C.tiers[t.tier]),
          stars3(t.stars),
          v.opened && t.tier === v.suggested && t.open ? h('span', { class: 'hub-badge' }, T.suggested) : null,
        )));

      // the gentle step down: the suggestion is lower than the highest open tier
      const highest = (v.tiers.filter((t) => t.open).pop() as TierView).tier;
      const stepDown = v.opened && v.suggested !== highest;
      const selected = v.tiers.find((t) => t.tier === tier) as TierView;

      let cost: HTMLElement | null = null;
      let reason: HTMLElement | null = null;
      if (check.ok) {
        cost = h('p', { class: ['hub-cost', check.free ? 'is-free' : 'is-key'], testid: 'citadel-cost', 'data-free': String(check.free) },
          check.free ? T.freeRun : T.costsKey);
      } else {
        const text = !v.opened ? (v.lockedText as string) : !selected.open ? (selected.lockedText as string) : blockText(check.reason);
        reason = h('p', { class: 'hub-reason', testid: 'citadel-reason', 'data-block': check.reason }, text);
      }

      setChildren(
        detail,
        h('div', { class: 'hub-detail-head' },
          h('span', { class: 'hub-detail-art', 'aria-hidden': 'true' }, markup(stationIconSvg(station), 'hub-detail-ico')),
          h('h2', { class: 'hub-detail-name pixel', testid: 'citadel-detail-name' }, C.stations[station]),
        ),
        h('p', { class: 'note hub-blurb' }, T.blurbs[station]),
        !v.opened ? h('p', { class: 'hub-locked', testid: 'citadel-locked' }, v.lockedText) : null,
        h('h3', { class: 'hub-tier-title' }, T.tierTitle),
        tierRow,
        stepDown ? h('p', { class: 'hub-tier-hint', testid: 'citadel-tier-hint' }, T.tryTier(v.suggested)) : null,
        station === 'scroll' && v.opened ? h('p', { class: 'hub-warn' }, T.scrollHearts) : null,
        cost,
        reason,
        stoneButton({
          label: T.start,
          variant: 'green',
          big: true,
          testid: 'citadel-start',
          aria: T.startAria(C.stations[station], C.tiers[tier]),
          disabled: !check.ok,
          onClick: start,
        }),
      );
      const btn = detail.querySelector<HTMLButtonElement>('[data-testid="citadel-start"]');
      if (btn && check.ok) btn.classList.add('btn-pulse');
    };

    function render(): void {
      const state = ctx.store.get();
      drawStatus(state);
      drawGrid(state);
      drawDetail(state);
    }

    el.append(
      screenHeader(C.name, () => { void ctx.router.back(); }),
      h('div', { class: 'hub' },
        status, grid, detail),
    );
    render();
    if (stationView(ctx.store.get(), station, ctx.now()).opened) showPicker('auto');
    env.onCleanup(ctx.store.subscribe(() => { if (env.alive()) render(); }));
  },
});
