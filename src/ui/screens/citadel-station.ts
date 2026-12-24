/**
 * The citadel station host (task U-CITHOST; plan 2026-12-23 §A.3, §A.4): one run of params.station at params.tier,
 * through the StationFactory of screens/citadel/stations.ts. params: { station, tier, free: '1' | '0', seed?: number }.
 *
 * The hub (citadel.ts) already spent the key or the day's free run (core startRun); the host never spends it again, it
 * only reads `free` to settle the chest (core settleRun opts.free).
 *
 * What the host owns, the same for all six stations:
 * - the header (back, the station's name, the tier), the 3 lanterns, the fuse bar and the stage;
 * - `loseLantern()`: sfx + animation. At 0 the run ends by itself, but one microtask later, so a station that wants to
 *   report a score (the arena) can call `finish` in the same tick as the loss that blew out the last lantern;
 * - `keyboard(on)`: the in-game Hebrew keyboard (never a focusable input). Text arrives in `StationUi.onText(value)`:
 *   the whole text typed so far, after every letter / space / backspace. The ✔ key sends that text followed by one
 *   '\n' (Enter). `keyboard(true)` always starts an empty text, also when the keyboard is already shown (a new word);
 * - `record(item, outcome)`: core recordCitadelWord (stats, mastery, gold seal, night misses, XP);
 * - `fuse(limitMs, onTimeout)`: the burning fuse of the arena and the scroll. It obeys settings.timers: with timers off,
 *   or with no usable limit, there is no fuse and `onTimeout` never fires. Calling it again replaces the old fuse;
 *   `fuse(null, …)` removes it;
 * - `finish(...)`: once. Core settleRun (stars, chest, emeralds, arena best, scroll skin, family shelf), achievements,
 *   then the summary: stars, a chest to open, drops. Leaving through the back button (after a confirm) abandons the run:
 *   no stars, no chest (the words already recorded stay recorded);
 * - the test bridge (exercise-bridge citadelShown), registered at the start and refreshed on every step (a word
 *   recorded, a lantern lost, the keyboard or the fuse changed). `info().step` is the `data-step` of the stage (or of the
 *   first element inside it that has one); without it, 'step-<words recorded so far>'.
 *
 * Testids: back, ct-host (data-station, data-tier, data-lanterns), ct-title, ct-tier, ct-lanterns (data-lit),
 * ct-lantern-0..2 (data-lit), ct-fuse-slot, exercise-fuse (the fuse itself), ct-stage, ct-kb-slot, keyboard + key-*,
 * ct-leave (the confirm dialog), ct-leave-stay, ct-leave-go, ct-summary (data-stars, data-correct, data-new-best,
 * data-skin), ct-stars, ct-headline, ct-words, ct-score, ct-new-best, ct-skin, ct-scroll-won, ct-retry, ct-chest,
 * ct-chest-open, ct-chest-opened, drop-row + drop-<item>, ct-to-hub, ct-to-world.
 */
import { citadelClosed, citadelSettled, citadelShown } from '../../app/exercise-bridge';
import type { CitadelStepInfo } from '../../app/exercise-bridge';
import { chestSvg, lanternSvg } from '../../art';
import { CITADEL, recordCitadelWord, settleRun } from '../../core/citadel';
import { CITADEL_STATIONS, CITADEL_TIERS } from '../../core/types';
import type {
  AchievementId, CitadelReward, CitadelRunResult, CitadelStation, CitadelTier, CitadelWordOutcome, ContentItem, InventoryId, TimerKey,
} from '../../core/types';
import { CITADEL_COMMON as C } from '../../i18n/citadel/common';
import { CITADEL_HOST as T } from '../../i18n/citadel/host';
import { ACHIEVEMENTS, G, SKIN_NAMES } from '../../i18n/he-game';
import { stoneButton } from '../components/button';
import { showDialog } from '../components/dialog';
import { burstFrom, confettiRain, PARTICLE_PALETTES } from '../components/feedback';
import { dropRow } from '../components/drops';
import { createFuse, usableTimer } from '../components/fuse';
import type { FuseView } from '../components/fuse';
import { createHebrewKeyboard } from '../components/keyboard';
import { screenHeader } from '../components/panel';
import { h, markup, pulse } from '../dom';
import { checkAchievements } from '../../core/progression';
import { announceLevelUp } from '../flow';
import { mergeDrops } from '../format';
import { defineScreen } from '../screen-kit';
import type { ScreenEnv } from '../screen-kit';
import { CITADEL_STATIONS_UI } from './citadel/stations';
import type { StationEnv, StationUi } from './citadel/station-api';
import './citadel/host.css';

/** The fuse of the arena and the scroll is a dictation-style fuse; FuseDebug.key says so. */
const FUSE_KEY: TimerKey = 'hear-type';

const isStation = (v: string | undefined): v is CitadelStation => CITADEL_STATIONS.includes(v as CitadelStation);
const isTier = (v: string | undefined): v is CitadelTier => CITADEL_TIERS.includes(v as CitadelTier);

/** The seed of a run: params.seed (tests), else a draw from the app's rng. */
function seedOf(env: ScreenEnv): number {
  const raw = env.params.seed;
  const n = Number(raw);
  return raw !== undefined && /^\d+$/.test(raw) && Number.isSafeInteger(n) ? n : env.ctx.rng.int(1, 0x7fffffff);
}

/** The station's own step label: `data-step` on the stage or on the first element inside it that has one. */
export function stepLabelOf(stage: HTMLElement, recorded: number): string {
  const marked = stage.hasAttribute('data-step') ? stage : stage.querySelector<HTMLElement>('[data-step]');
  return marked?.getAttribute('data-step') || `step-${recorded}`;
}

/** One star pops every STAR_STEP_MS; the pop itself lasts STAR_POP_MS (host.css ct-star-pop). */
const STAR_STEP_MS = 280;
const STAR_POP_MS = 550;
/** Each new achievement stays this long in its banner (a tap skips to the next). */
export const ACHIEVEMENT_MS = 1200;
/** How long the stars play alone before the chest shows (a tap on the summary skips it). */
export const starsPhaseMs = (stars: number): number => Math.max(0, stars - 1) * STAR_STEP_MS + STAR_POP_MS + 250;

/** Always 3 slots (an empty slot is a grey star), so a perfect run never reads as "1 of 3". */
const starsRow = (n: number): HTMLElement =>
  h('div', { class: 'ct-sum-stars', testid: 'ct-stars', 'data-stars': n, role: 'img', 'aria-label': T.chest.starsAria(n) },
    [0, 1, 2].map((i) => h('span', {
      class: ['ct-sum-star', i < n && 'is-on'], style: { '--i': i }, 'aria-hidden': 'true',
    }, '★')));

// ───────────────────────── the summary (stars, chest, drops) ─────────────────────────

/**
 * The summary plays in sequence, so nothing ever covers the chest or the buttons (data-phase on ct-summary):
 * 'stars' (the stars alone; the chest waits, hidden) → 'chest' (the closed chest and its button) → after the tap,
 * the loot flies out of the chest into the drop row, then 'achievements' (each new one in its own banner slot between
 * the drops and the buttons, ACHIEVEMENT_MS each, a tap skips) → 'done'. Achievements are never toasts here.
 */
function showSummary(
  env: ScreenEnv, run: CitadelRunResult, reward: CitadelReward, hostRoot: HTMLElement, earned: readonly AchievementId[],
): void {
  const { ctx, el } = env;
  hostRoot.hidden = true;
  const art = h('div', { class: 'ct-sum-art is-closed', testid: 'ct-chest' }, markup(chestSvg(false), 'ct-sum-ico'));
  const openBtn = stoneButton({ label: T.chest.open, icon: '🗝️', variant: 'gold', big: true, testid: 'ct-chest-open' });
  const body = h('div', { class: 'ct-sum-body' }, openBtn);
  art.hidden = true;
  body.hidden = true;
  const timers: ReturnType<typeof setTimeout>[] = [];
  const later = (ms: number, fn: () => void): void => {
    timers.push(setTimeout(() => { if (env.alive()) fn(); }, ms));
  };
  env.onCleanup(() => timers.forEach(clearTimeout));

  const chips: HTMLElement[] = [
    h('div', { class: 'chip', testid: 'ct-words' }, T.chest.words(run.correctWords)),
  ];
  if (run.station === 'arena') chips.push(h('div', { class: 'chip', testid: 'ct-score' }, T.chest.score(Math.floor(run.score ?? 0))));
  if (reward.newBest) chips.push(h('div', { class: 'chip chip-gold chip-reveal', testid: 'ct-new-best' }, '🏆 ', T.chest.newBest));
  if (run.station === 'scroll' && run.completed) chips.push(h('div', { class: 'chip chip-good', testid: 'ct-scroll-won' }, T.chest.scrollWon));
  if (reward.skin) chips.push(h('div', { class: 'chip chip-gold chip-reveal', testid: 'ct-skin' }, T.chest.skin(SKIN_NAMES[reward.skin])));

  const sum = h('section', {
    class: 'ct-sum', testid: 'ct-summary', role: 'region', 'aria-label': T.chest.aria,
    'data-stars': reward.stars, 'data-correct': run.correctWords, 'data-new-best': String(reward.newBest), 'data-skin': reward.skin ?? '',
  },
    h('h2', { class: 'ct-sum-title pixel' }, T.chest.title),
    h('p', { class: 'ct-sum-station' }, `${C.stations[run.station]} · ${C.tierNames[run.tier]}`),
    starsRow(reward.stars),
    h('p', { class: 'ct-sum-headline', testid: 'ct-headline' }, T.chest.headline[reward.stars] ?? T.chest.headline[1]),
    h('div', { class: 'ct-sum-chips' }, chips),
    reward.stars === 0 ? h('p', { class: 'note', testid: 'ct-retry' }, T.chest.retry) : null,
    art,
    body,
  );
  el.append(sum);
  sum.setAttribute('data-phase', 'stars');

  const showChest = (): void => {
    if (sum.getAttribute('data-phase') !== 'stars') return;
    sum.setAttribute('data-phase', 'chest');
    sum.classList.add('is-stars-done');
    art.hidden = false;
    body.hidden = false;
  };
  later(starsPhaseMs(reward.stars), showChest);
  sum.addEventListener('click', showChest);

  /** The achievements, one at a time, in a slot of their own (a tap skips to the next). */
  const playAchievements = (): HTMLElement | null => {
    if (earned.length === 0) {
      sum.setAttribute('data-phase', 'done');
      return null;
    }
    sum.setAttribute('data-phase', 'achievements');
    const slot = h('button', { type: 'button', class: 'ct-sum-ach', testid: 'ct-ach', 'aria-live': 'polite' });
    let index = -1;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const next = (): void => {
      if (timer) clearTimeout(timer);
      index += 1;
      const id = earned[index];
      if (id === undefined) {
        slot.remove();
        sum.setAttribute('data-phase', 'done');
        return;
      }
      const a = ACHIEVEMENTS[id];
      ctx.audio.sfx('unlock');
      slot.setAttribute('data-index', String(index));
      slot.replaceChildren(h('span', { class: 'ct-sum-ach-item', testid: `ct-ach-item-${id}` },
        h('span', { class: 'ct-sum-ach-ico', 'aria-hidden': 'true' }, a.icon), ` ${G.achievements.unlocked} ${a.name}`));
      timer = setTimeout(() => { if (env.alive()) next(); }, ACHIEVEMENT_MS);
      timers.push(timer);
    };
    slot.addEventListener('click', (e) => { e.stopPropagation(); next(); });
    next();
    return slot;
  };

  if (reward.stars >= 2 || reward.skin || reward.newBest) {
    confettiRain(sum, reward.stars === 3 ? 56 : 32);
    ctx.audio.sfx('victory');
  } else if (reward.stars === 1) {
    ctx.audio.sfx('level-up');
  }
  if (reward.skin) ctx.audio.sfx('unlock');
  if (reward.newBest) ctx.audio.sfx('combo');

  openBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    showChest();
    openBtn.disabled = true;
    ctx.audio.sfx('chest-open');
    art.classList.remove('is-closed');
    art.classList.add('is-open');
    art.replaceChildren(markup(chestSvg(true), 'ct-sum-ico'));
    void burstFrom(sum, art, { count: 28, palette: [...PARTICLE_PALETTES.gold, '#7fe05a', '#6ab4f0'], spread: 170 });
    const drops = mergeDrops([
      ...Object.entries(reward.items).map(([id, count]) => ({ id: id as InventoryId, count: count as number })),
      ...(reward.emeralds > 0 ? [{ id: 'emerald' as InventoryId, count: reward.emeralds }] : []),
    ]);
    const loot = dropRow(drops);
    loot.classList.add('ct-sum-loot');
    body.replaceChildren(
      h('div', { class: 'ct-sum-opened pixel', testid: 'ct-chest-opened' }, T.chest.opened),
      ...[loot, playAchievements()].filter((n): n is HTMLElement => n !== null),
      h('div', { class: 'ct-sum-actions' },
        stoneButton({
          label: T.chest.toHub, variant: 'green', big: true, testid: 'ct-to-hub',
          onClick: () => { void ctx.router.go('citadel', { station: run.station }); },
        }),
        stoneButton({
          label: T.chest.toWorld, variant: 'stone', big: true, testid: 'ct-to-world',
          onClick: () => { void ctx.router.go('world'); },
        }),
      ),
    );
  });
}

// ───────────────────────── the screen ─────────────────────────

export const citadelStationScreen = defineScreen({
  name: 'citadel-station',
  fullscreen: true,
  build(env) {
    const { ctx, el, params } = env;
    if (!isStation(params.station) || !isTier(params.tier)) {
      el.append(screenHeader(C.name, () => { void ctx.router.go('citadel'); }),
        h('p', { class: 'lead', testid: 'ct-unknown' }, T.unknownStation));
      return;
    }
    const station: CitadelStation = params.station;
    const tier: CitadelTier = params.tier;
    const free = params.free === '1';
    const seed = seedOf(env);

    let finished = false;
    /** The lanterns ran out: no more losses or words; the host finishes at the end of the tick unless the station does. */
    let ranOut = false;
    let lanterns: number = CITADEL.lanterns;
    let correctWords = 0;
    let recorded = 0;
    let ui: StationUi | null = null;
    let fuse: FuseView | null = null;
    let typed = '';
    let kb: HTMLElement | null = null;
    let leaving = false;

    // ───────────── the frame ─────────────

    const lanternEls = Array.from({ length: CITADEL.lanterns }, (_, i) =>
      h('span', { class: 'ct-lantern', testid: `ct-lantern-${i}`, 'data-lit': 'true', 'aria-hidden': 'true' }));
    const lanternRow = h('div', { class: 'ct-lanterns', testid: 'ct-lanterns', role: 'img', 'aria-label': T.lanternsAria }, lanternEls);
    const fuseSlot = h('div', { class: 'ct-fuse-slot', testid: 'ct-fuse-slot' });
    const stage = h('div', { class: 'ct-stage', testid: 'ct-stage' });
    const kbSlot = h('div', { class: 'ct-kb-slot', testid: 'ct-kb-slot' });
    const root = h('div', { class: 'ct-host', testid: 'ct-host', 'data-station': station, 'data-tier': tier },
      h('div', { class: 'ct-bar' }, lanternRow, fuseSlot), stage, kbSlot);

    const header = screenHeader(C.stations[station], () => { void askLeave(); },
      h('span', { class: 'ct-tier', testid: 'ct-tier', 'data-tier': tier }, C.tierNames[tier]));
    header.querySelector('h1')?.setAttribute('data-testid', 'ct-title');

    const drawLanterns = (): void => {
      root.setAttribute('data-lanterns', String(lanterns));
      lanternRow.setAttribute('data-lit', String(lanterns));
      lanternRow.setAttribute('aria-label', `${T.lanternsAria}: ${C.lanternsLeft(lanterns)}`);
      lanternEls.forEach((l, i) => {
        const lit = i < lanterns;
        if (l.getAttribute('data-lit') === String(lit) && l.firstChild) return;
        l.setAttribute('data-lit', String(lit));
        l.classList.toggle('is-lit', lit);
        l.classList.toggle('is-out', !lit);
        l.replaceChildren(markup(lanternSvg(lit), 'ct-lantern-ico'));
      });
    };
    drawLanterns();

    // ───────────── the test bridge (§A.4) ─────────────

    const info = (): CitadelStepInfo => ({ station, tier, step: stepLabelOf(stage, recorded), lanterns });
    const publish = (): void => {
      if (finished) return;
      citadelShown({
        info,
        answer: (correct) => { if (!finished) ui?.autoAnswer(correct); },
        taps: () => (finished ? [] : ui?.solution() ?? []),
        wrongTap: () => (finished ? null : ui?.wrongTap() ?? null),
        fuse: () => fuse?.debug() ?? null,
      });
    };

    // ───────────── the station's env ─────────────

    const stopFuse = (): void => {
      fuse?.stop();
      fuse = null;
      fuseSlot.replaceChildren();
    };

    const setKeyboard = (on: boolean): void => {
      typed = '';
      if (!on) {
        kb = null;
        kbSlot.replaceChildren();
        return;
      }
      if (kb) return;
      const send = (text: string): void => { if (!finished) ui?.onText?.(text); };
      kb = createHebrewKeyboard({
        sfx: () => ctx.audio.sfx('tap'),
        onKey: (ch) => { typed += ch; send(typed); },
        onSpace: () => { typed += ' '; send(typed); },
        onBackspace: () => { typed = typed.slice(0, -1); send(typed); },
        onSubmit: () => send(`${typed}\n`),
      });
      kbSlot.replaceChildren(kb);
    };

    const finish: StationEnv['finish'] = (r) => {
      if (finished) return;
      finished = true;
      stopFuse();
      setKeyboard(false);
      citadelClosed();
      try { ui?.dispose(); } catch (e) { console.error(e); }
      const run: CitadelRunResult = {
        station, tier,
        lanternsLost: CITADEL.lanterns - lanterns,
        completed: r.completed,
        correctWords: Math.max(0, Math.floor(r.correctWords)),
        ...(r.score !== undefined ? { score: r.score } : {}),
        ...(r.scrollId !== undefined ? { scrollId: r.scrollId } : {}),
        ...(r.familyId !== undefined ? { familyId: r.familyId } : {}),
      };
      let reward: CitadelReward = { stars: 0, items: {}, emeralds: 0, newBest: false, skin: null };
      ctx.store.update((s) => { reward = settleRun(s, run, ctx.rng, ctx.now(), { free }); });
      // checked now, but announced inside the summary after the chest (never as toasts stacked over it)
      let earned: AchievementId[] = [];
      ctx.store.update((s) => { earned = checkAchievements(s, ctx.now(), {}); });
      citadelSettled(reward);
      if (env.alive()) showSummary(env, run, reward, root, earned);
    };

    const stationEnv: StationEnv = {
      ctx, stage, station, tier, seed,
      keyboard(on) {
        if (finished) return;
        setKeyboard(on);
        publish();
      },
      lanterns: () => lanterns,
      loseLantern() {
        if (finished || ranOut) return lanterns;
        lanterns = Math.max(0, lanterns - 1);
        ctx.audio.sfx('lantern-out');
        drawLanterns();
        const out = lanternEls[lanterns];
        if (out) pulse(out, 'is-popping', 600);
        pulse(stage, 'is-shake', 400);
        const note = h('div', { class: 'ct-note', 'aria-hidden': 'true' }, T.lanternOut);
        stage.append(note);
        setTimeout(() => note.remove(), 1200);
        if (lanterns === 0) {
          ranOut = true;
          // one microtask of grace: a station that has a score to report calls finish() right after this returns
          void Promise.resolve().then(() => finish({ completed: false, correctWords }));
        }
        publish();
        return lanterns;
      },
      record(item: ContentItem, outcome: CitadelWordOutcome) {
        if (finished) return;
        recorded += 1;
        if (outcome === 'produced' || outcome === 'chosen') correctWords += 1;
        const before = ctx.store.get();
        const xpBefore = before.xp;
        const heartsBefore = before.hearts;
        ctx.store.update((s) => { recordCitadelWord(s, item, outcome, station, ctx.now()); });
        announceLevelUp(ctx, xpBefore);
        if (ctx.store.get().hearts > heartsBefore) {
          ctx.audio.sfx('heart-gain');
          ctx.toast(G.hud.heartRegen);
        }
        publish();
      },
      fuse(limitMs, onTimeout) {
        if (finished) return;
        stopFuse();
        const timer = ctx.store.get().settings.timers && limitMs !== null ? usableTimer({ key: FUSE_KEY, limitMs }) : null;
        if (timer) {
          let burnt = false;
          const f = createFuse(ctx.clock, timer.limitMs, () => {
            if (burnt || finished || fuse !== f) return;
            burnt = true;
            ctx.audio.sfx('fuse-pop');
            onTimeout();
          }, FUSE_KEY);
          fuse = f;
          fuseSlot.replaceChildren(f.el);
          if (leaving) f.pause('leave');
        }
        publish();
      },
      finish,
    };

    // ───────────── leaving ─────────────

    async function askLeave(): Promise<void> {
      if (finished || leaving) return;
      leaving = true;
      fuse?.pause('leave');
      const choice = await showDialog(el, {
        title: T.leave.title,
        body: h('p', null, T.leave.body),
        testid: 'ct-leave',
        buttons: [
          { id: 'stay', label: T.leave.stay, variant: 'green', testid: 'ct-leave-stay' },
          { id: 'go', label: T.leave.go, variant: 'stone', testid: 'ct-leave-go' },
        ],
      });
      leaving = false;
      if (!env.alive() || finished) return;
      if (choice === 'go') {
        finished = true; // abandoned: nothing is settled, and a late call of the station does nothing
        void ctx.router.go('citadel', { station });
        return;
      }
      fuse?.resume('leave');
    }

    // ───────────── go ─────────────

    el.append(header, root);
    env.onCleanup(() => {
      finished = true;
      stopFuse();
      kb = null;
      try { ui?.dispose(); } catch (e) { console.error(e); }
      citadelClosed();
    });
    try {
      ui = CITADEL_STATIONS_UI[station](stationEnv);
    } catch (e) {
      console.error(e);
      finished = true;
      ctx.toast(G.error);
      void ctx.router.go('citadel', { station });
      return;
    }
    publish();
  },
});
