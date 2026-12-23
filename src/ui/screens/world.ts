/** World HUD: hearts, XP, mode buttons, hotbar, night banner. One gesture on the island: a tap (ADR-0043). */
import type { AppCtx, ScreenId, WorldTap, WorldView } from '../../app/contracts';
import { invCount, placeBlock } from '../../core/economy';
import { liveOffers } from '../../core/events';
import {
  breakToDrop, collectDrops, approachReady, exploreOf, inReach, markRingUsed, markWalked, NIGHT_APPROACH, REACH,
  skipTutorial,
} from '../../core/explore';
import type { GroundDrop, OreSpot } from '../../core/explore';
import { mustRest } from '../../core/hearts';
import { isSessionStart } from '../../core/scheduler';
import type { BlockId, SaveState } from '../../core/types';
import { BIOME_NAMES, G, MATH_COMMON, MATH_NAV } from '../../i18n/he-game';
import { islandTabSvg } from '../../art/ui';
import { createActionRing } from '../components/action-ring';
import type { ActionRing, RingPlace } from '../components/action-ring';
import { stoneButton } from '../components/button';
import { createHotbar } from '../components/hotbar';
import { createHud } from '../components/hud';
import { installDigitHint, hasMathProgress } from '../components/portal';
import { createTutorialHint } from '../components/tutorial-hint';
import { h, markup, pulse } from '../dom';
import { awardAchievements, currentBossKind, maybeStartNight, pruneExploreNow, spawnOreNow, syncExploreWorld } from '../flow';
import { FAST_APPROACH_SPEED, bossIsReady, goalFor, hudShortcut, monumentRoute, navData, routesOf, tutorialFor, villagerHere } from '../island-nav';
import type { NavTarget } from '../island-nav';
import { itemIdOfMob, syncHotbar } from '../format';
import { defineScreen } from '../screen-kit';
import { session } from '../session';
import { fightMob } from './night';
import { EVENT_EMOJI, MARKER_OF, eventName } from './event-kit';
import '../island-nav.css';

type BlockTap = Extract<WorldTap, { kind: 'block' }>;
type AvatarPos = ReturnType<WorldView['avatarPos']>;
type WalkTarget = Parameters<WorldView['walkTo']>[0];
type WalkResult = Awaited<ReturnType<WorldView['walkTo']>>;

/** Walking to a creature, the villager, the boss or the chest: stop this close, then the encounter starts. */
const ENCOUNTER_STOP = 1.3;
/** Walking to a glowing rock: stop this close (well inside the reach circle), then its ring opens. */
const ORE_STOP = 1.3;
/** A glowing rock far away is reached in two steps; this is the poll for "may the creature move yet?". */
const APPROACH_POLL_MS = 500;

/** The world only lets us register taps, avatar moves and mob contacts, never remove them: register once per world and dispatch to the active screen. */
interface WorldHandlers {
  tap: ((t: WorldTap) => void) | null;
  move: ((p: AvatarPos) => void) | null;
  contact: ((mobId: string) => void) | null;
}
const dispatchers = new WeakMap<WorldView, WorldHandlers>();

function worldHandlers(world: WorldView): WorldHandlers {
  let d = dispatchers.get(world);
  if (!d) {
    const created: WorldHandlers = { tap: null, move: null, contact: null };
    world.onTap((t) => created.tap?.(t));
    world.onAvatarMove((p) => created.move?.(p));
    world.onMobContact((mobId) => created.contact?.(mobId));
    dispatchers.set(world, created);
    d = created;
  }
  return d;
}

export const worldScreen = defineScreen({
  name: 'world',
  fullscreen: false,
  build(env) {
    const { ctx, el } = env;
    const state0 = ctx.store.get();
    const hud = createHud(state0);

    // ── parents' entry: a small gear, hold 1 second ──
    let holdTimer: ReturnType<typeof setTimeout> | null = null;
    const gear = h('button', {
      type: 'button', class: 'gear', tabindex: '-1', testid: 'parents-entry', 'aria-label': G.hud.parents,
      onpointerdown: () => {
        gear.classList.add('holding');
        holdTimer = setTimeout(() => {
          holdTimer = null;
          gear.classList.remove('holding');
          void ctx.router.go('parent-gate');
        }, 1000);
      },
      onpointerup: () => release(true),
      onpointerleave: () => release(false),
      onpointercancel: () => release(false),
    }, h('span', { 'aria-hidden': 'true' }, '⚙'), h('i', { class: 'gear-ring' }));
    function release(tapped: boolean): void {
      gear.classList.remove('holding');
      if (holdTimer) {
        clearTimeout(holdTimer);
        holdTimer = null;
        if (tapped) ctx.toast(G.hud.parentsHold);
      }
    }
    env.onCleanup(() => { if (holdTimer) clearTimeout(holdTimer); });

    // ── the island chip: which island and biome this is; a tap opens the map (U6) ──
    const chipIcon = h('span', { class: 'island-chip-slot', 'aria-hidden': 'true' });
    const chipName = h('span', { class: 'island-chip-name' });
    const islandChip = h('button', {
      type: 'button', class: 'island-chip', testid: 'island-chip',
      onclick: () => { ctx.audio.sfx('tap'); void ctx.router.go('map'); },
    }, chipIcon, chipName);
    let chipSig = '';
    function syncChip(s: SaveState): void {
      const sig = `${s.currentIsland}|${s.biomes.current}`;
      if (sig === chipSig) return;
      chipSig = sig;
      const island = MATH_COMMON.islands[s.currentIsland];
      const biome = BIOME_NAMES[s.biomes.current];
      chipIcon.replaceChildren(markup(islandTabSvg(s.currentIsland), 'island-chip-ico'));
      chipName.textContent = biome;
      islandChip.dataset.island = s.currentIsland;
      islandChip.setAttribute('aria-label', MATH_NAV.chipAria(island, biome));
    }
    syncChip(state0);

    const top = h('div', { class: 'world-top' }, hud.el, islandChip, gear);

    // ── banners ──
    const banners = h('div', { class: 'banners' });

    // ── mode buttons ──
    const mineBtn = stoneButton({
      label: G.hud.mine, icon: '⛏', variant: 'green', stacked: true, testid: 'btn-mining',
      onClick: () => {
        const s = ctx.store.get();
        void ctx.router.go(mustRest(s) ? 'recovery' : routesOf(s).mine);
      },
    });
    const craftBtn = stoneButton({ label: G.hud.craft, icon: '🧰', stacked: true, testid: 'btn-crafting', onClick: () => { void ctx.router.go('crafting'); } });
    const bagBtn = stoneButton({ label: G.hud.bag, icon: '🎒', stacked: true, testid: 'btn-inventory', onClick: () => { void ctx.router.go('inventory'); } });
    // phase 2: one more button next to the bag, per island. Math: the multiplication table (a grid). Word: the citadel,
    // once a station is open, with the key count as a badge. Built once; refresh() shows the one that fits the island.
    const tableBtn = stoneButton({
      label: MATH_NAV.table.label, icon: '🔢', stacked: true, testid: 'btn-table', aria: MATH_NAV.table.aria,
      onClick: () => { ctx.audio.sfx('tap'); void ctx.router.go('math-table'); },
    });
    const keysBadge = h('span', { class: 'btn-badge', testid: 'citadel-keys', 'aria-hidden': 'true' });
    const citadelBtn = stoneButton({
      label: MATH_NAV.citadel.label, icon: '🏰', stacked: true, testid: 'btn-citadel', aria: MATH_NAV.citadel.aria(0),
      onClick: () => { ctx.audio.sfx('tap'); void ctx.router.go('citadel'); },
    });
    citadelBtn.append(keysBadge);
    citadelBtn.classList.add('btn-keyed');
    tableBtn.hidden = true;
    citadelBtn.hidden = true;
    const goalHost = h('div', { class: 'goal-host' });
    const actions = h('div', { class: 'actions' },
      mineBtn,
      craftBtn,
      bagBtn,
      tableBtn,
      citadelBtn,
      stoneButton({ label: G.hud.map, icon: '🗺', stacked: true, testid: 'btn-map', onClick: () => { void ctx.router.go('map'); } }),
      stoneButton({ label: G.hud.film, icon: '📹', stacked: true, testid: 'btn-share', onClick: () => { void ctx.router.go('share'); } }),
    );

    const hotbar = createHotbar((id) => {
      session.selected = id;
      ctx.audio.sfx('tap');
      refresh(ctx.store.get());
    });
    // first steps: one short hint above the goal chip, with a skip button
    const tutorial = createTutorialHint(() => {
      ctx.store.update((st) => { skipTutorial(st); });
      ctx.audio.sfx('tap');
    });
    const bottom = h('div', { class: 'world-bottom' }, tutorial.el, goalHost, actions, hotbar.el);
    el.append(top, banners, bottom);

    let busy = false;
    let bannerSig = '';
    let goalSigPrev = '';
    const placeHint = (): boolean => Date.now() < session.placeHintUntil;
    let bossAwake = false;
    let markerSig = '';
    let islandSeen = state0.currentIsland;

    /** The event that waits for the child, or null while a night or a rest comes first (events never interrupt them). */
    function waitingEvent(s: SaveState): { offer: ReturnType<typeof liveOffers>[number]; index: number } | null {
      // the math island has no events in phase 1
      if (s.currentIsland === 'math' || mustRest(s) || (s.night.active && s.night.mobs.length > 0)) return null;
      const offers = liveOffers(s, ctx.now());
      const offer = offers[0];
      return offer ? { offer, index: 0 } : null;
    }

    function syncEventMarker(s: SaveState): void {
      const ev = waitingEvent(s);
      const sig = ev ? ev.offer.kind : '';
      if (sig === markerSig) return;
      markerSig = sig;
      ctx.world.setEventMarker(ev ? MARKER_OF[ev.offer.kind] : null);
    }

    function refresh(s: SaveState): void {
      hud.update(s);
      syncChip(s);
      if (s.currentIsland !== islandSeen) {
        // the island was switched while this screen is up (the map's portal remounts it, a test hook does not)
        islandSeen = s.currentIsland;
        closeRing();
        syncScene();
      }
      syncEventMarker(s);
      session.hotbar = syncHotbar(session.hotbar, s.inventory as Record<string, number>);
      if (!session.selected || !session.hotbar.includes(session.selected)) session.selected = session.hotbar[0] ?? null;
      hotbar.update(session.hotbar, (id) => invCount(s, id), session.selected);
      tutorial.set(tutorialFor(s));
      if (ring && ringTap) ring.setPlace(placeInfo(ringTap));
      syncApproach(s);

      const routes = routesOf(s);
      const goal = goalFor(s, navData(ctx), ctx.content.recipes(), ctx.now(), currentBossKind(ctx));
      const pulses = (t: NavTarget) => (goal.target === t ? ' banner-pulse' : '');

      // compact chips in ONE row under the HUD; each keeps its full text as the aria-label
      const chip = (cls: string, testid: string, icon: string, label: string, aria: string, to: ScreenId, target: NavTarget): HTMLElement =>
        h('button', { type: 'button', class: `banner ${cls}${pulses(target)}`, testid, 'aria-label': aria, onclick: () => { void ctx.router.go(to); } },
          h('span', { class: 'banner-ico', 'aria-hidden': 'true' }, icon), h('span', { class: 'banner-text' }, label));
      const rows: HTMLElement[] = [];
      if (mustRest(s)) {
        rows.push(chip('banner-rest', 'rest-banner', '😴', G.hud.chipRest, `${G.hud.needRest} · ${G.hud.needRestBtn}`, 'recovery', 'rest'));
      }
      if (s.night.active && s.night.mobs.length > 0) {
        const mobs = G.mobs(s.night.mobs.length);
        rows.push(chip('banner-night', 'night-banner', '🌙', G.hud.chipNight(mobs), G.hud.nightBanner(mobs), 'night', 'night'));
      }
      if (bossAwake) {
        rows.push(chip('banner-boss', 'boss-banner', '🐉', G.hud.chipBoss, G.hud.bossAppears, routes.boss, 'boss'));
      }
      const waiting = waitingEvent(s);
      if (waiting) {
        const { offer, index } = waiting;
        rows.push(chip('banner-event banner-pulse', 'event-banner', EVENT_EMOJI[offer.kind], eventName(offer.kind), G.events.chip, 'event', 'event'));
        rows[rows.length - 1]!.dataset.event = offer.kind;
        rows[rows.length - 1]!.onclick = () => { void ctx.router.go('event', { source: offer.source, index: String(index) }); };
      }
      if (villagerHere(s, ctx.now())) {
        rows.push(s.currentIsland === 'math'
          ? chip('banner-villager', 'quest-banner', '📜', MATH_COMMON.builder, MATH_NAV.builderHere, routes.villager, 'quest')
          : chip('banner-villager', 'quest-banner', '🧑‍🌾', G.hud.chipVillager, G.hud.villagerHere, routes.villager, 'quest'));
      }
      // rebuild only when something changed, so a tap is never swallowed by a re-render
      const sig = rows.map((r) => r.dataset.testid ?? r.getAttribute('data-testid')).join('|') + `:${s.night.mobs.length}:${goal.target}:${waiting?.offer.kind ?? ''}:${s.currentIsland}`;
      if (sig !== bannerSig) {
        bannerSig = sig;
        banners.replaceChildren(...rows);
      }

      mineBtn.classList.toggle('btn-pulse', goal.target === 'mine' && !placeHint());
      craftBtn.classList.toggle('btn-pulse', goal.target === 'craft' && !placeHint());
      syncShortcut(s, goal.target);

      // one tappable goal: "what do I do next?"
      // while a first-steps tutorial chip is up, the goal chip stays hidden so two chips never compete
      const tutorialOn = tutorialFor(s) !== null;
      const goalSig = tutorialOn && !placeHint() ? 'tutorial' : placeHint() ? 'place' : `${goal.kind}|${goal.text}|${goal.route}|${goal.recipe ?? ''}|${JSON.stringify(goal.params ?? null)}`;
      if (goalSig !== goalSigPrev) {
        goalSigPrev = goalSig;
        goalHost.replaceChildren(...(tutorialOn && !placeHint() ? [] : [placeHint()
          ? h('div', { class: 'goal-chip goal-place', testid: 'place-hint', role: 'status' }, h('span', { class: 'goal-ico', 'aria-hidden': 'true' }, '👆'), h('span', { class: 'goal-text' }, G.hud.placeHint))
          : h('button', {
            type: 'button', class: `goal-chip goal-${goal.kind}`, testid: 'goal-chip', 'data-goal': goal.kind, 'data-route': goal.route,
            onclick: () => {
              if (goal.kind === 'ore') {
                const ore = exploreOf(ctx.store.get()).ores.find((o) => o.id === goal.oreId);
                if (ore) void goToOre(ore);
                return;
              }
              void ctx.router.go(goal.route, goal.params ?? (goal.recipe ? { recipe: goal.recipe } : undefined));
            },
          }, h('span', { class: 'goal-ico', 'aria-hidden': 'true' }, goal.icon), h('span', { class: 'goal-text' }, goal.text))]));
      }
    }

    /** Shows the island's own HUD shortcut (table or citadel), the key count, and the pulse of a goal that points at it. */
    let shortcutSig = '';
    function syncShortcut(s: SaveState, target: NavTarget): void {
      const sc = hudShortcut(s);
      const table = sc?.kind === 'table';
      const citadel = sc?.kind === 'citadel';
      const keys = citadel ? sc.keys : 0;
      const sig = `${table}|${citadel}|${keys}`;
      if (sig !== shortcutSig) {
        shortcutSig = sig;
        tableBtn.hidden = !table;
        citadelBtn.hidden = !citadel;
        keysBadge.textContent = String(keys);
        keysBadge.classList.toggle('btn-badge-empty', keys <= 0);
        citadelBtn.setAttribute('aria-label', MATH_NAV.citadel.aria(keys));
        citadelBtn.dataset.keys = String(keys);
      }
      tableBtn.classList.toggle('btn-pulse', table && target === 'table' && !placeHint());
      citadelBtn.classList.toggle('btn-pulse', citadel && target === 'citadel' && !placeHint());
    }

    function syncScene(): void {
      const s = ctx.store.get();
      ctx.world.setAvatarSkin(s.profile.skin);
      ctx.world.setVillager(villagerHere(s, ctx.now()));
      bossAwake = bossIsReady(s, navData(ctx));
      ctx.world.setBoss(bossAwake ? currentBossKind(ctx) : null);
      markerSig = '?';
      syncEventMarker(s);
    }

    // ── the action ring: a tap on a block near the figure opens two buttons ──
    let ring: ActionRing | null = null;
    let ringTap: BlockTap | null = null;

    const oreAt = (x: number, y: number, z: number): OreSpot | undefined =>
      exploreOf(ctx.store.get()).ores.find((o) => o.x === x && o.y === y && o.z === z);

    function placeInfo(t: BlockTap): RingPlace {
      const block = session.selected;
      const count = block ? invCount(ctx.store.get(), block) : 0;
      // an empty hotbar means nothing to choose from: send the child to mine (ADR-0043)
      if (session.hotbar.length === 0) return { state: 'out-of-blocks', block: null, count: 0 };
      if (!block) return { state: 'no-block', block: null, count: 0 };
      if (count <= 0) return { state: 'out-of-blocks', block, count: 0 };
      if (!t.place) return { state: 'no-room', block, count };
      return { state: 'ok', block, count };
    }

    /** The block's place on screen, in px inside this screen's container (null when it is off screen). */
    function anchorOf(t: { x: number; y: number; z: number }): { x: number; y: number } | null {
      const p = ctx.world.project(t.x + 0.5, t.y + 0.5, t.z + 0.5);
      if (!p) return null;
      const host = el.getBoundingClientRect();
      const canvas = ctx.world.canvas().getBoundingClientRect();
      return { x: p.x + canvas.left - host.left, y: p.y + canvas.top - host.top };
    }

    function closeRing(): void {
      if (!ring) return;
      ring.destroy();
      ring = null;
      ringTap = null;
      ctx.world.highlight(null);
    }

    function openRing(t: BlockTap): void {
      closeRing();
      const isOre = !!oreAt(t.x, t.y, t.z);
      ringTap = t;
      ring = createActionRing({
        host: el,
        anchor: anchorOf(t),
        ore: isOre,
        place: placeInfo(t),
        onBreak: () => breakFromRing(t),
        onPlace: () => placeFromRing(t),
        onClose: closeRing,
      });
      ctx.world.highlight({ x: t.x, y: t.y, z: t.z });
      ctx.audio.sfx('tap');
    }

    function ringUsed(): void {
      if (tutorialFor(ctx.store.get()) !== null) ctx.store.update((st) => { markRingUsed(st); });
    }

    function startOreRound(ore: OreSpot): void {
      closeRing();
      const s = ctx.store.get();
      // the math island's glowing rock is the minecart ride; the word island's a 3-word mini round
      void ctx.router.go(mustRest(s) ? 'recovery' : routesOf(s).ore, mustRest(s) ? undefined : { ore: String(ore.id) });
    }

    function breakFromRing(t: BlockTap): void {
      const ore = oreAt(t.x, t.y, t.z);
      if (ore) { startOreRound(ore); return; }
      let drop: GroundDrop | null = null;
      ctx.store.update((st) => { drop = breakToDrop(st, t.block, t.x, t.y, t.z); });
      if (!drop) {
        // only the island's bottom layer is refused
        ctx.toast(G.hud.noBreakBottom);
        return;
      }
      ctx.world.setBlock(t.x, t.y, t.z, null);
      ctx.world.burst(t.x, t.y, t.z, t.block);
      ctx.audio.sfx('break');
      pruneExploreNow(ctx); // drops above the broken block fall down onto the ground
      ctx.world.setDrops(exploreOf(ctx.store.get()).drops);
      ringUsed();
      closeRing();
    }

    function placeFromRing(t: BlockTap): void {
      const block: BlockId | null = session.selected;
      const at = t.place;
      if (!block || !at) { ring?.setPlace(placeInfo(t)); return; }
      let ok = false;
      ctx.store.update((st) => { ok = placeBlock(st, block); });
      if (!ok) { ring?.setPlace(placeInfo(t)); return; }
      session.placeHintUntil = 0;
      ctx.world.setBlock(at.x, at.y, at.z, block);
      pruneExploreNow(ctx); // a drop under the new block is lifted on top of it, never buried
      ctx.world.setDrops(exploreOf(ctx.store.get()).drops);
      ctx.audio.sfx('place');
      awardAchievements(ctx);
      ringUsed();
      closeRing();
    }

    // a drag (rotate or zoom) closes the ring: it would point at the wrong place
    const canvas = ctx.world.canvas();
    canvas.addEventListener('pointerdown', closeRing);
    env.onCleanup(() => canvas.removeEventListener('pointerdown', closeRing));

    // ── walking ──
    /** Walk to a target; the first real walk ends the first tutorial step. */
    async function walk(target: WalkTarget, stopWithin?: number): Promise<WalkResult> {
      closeRing();
      const from = ctx.world.avatarPos();
      const result = await ctx.world.walkTo(target, stopWithin);
      if (!env.alive()) return 'cancelled';
      const to = ctx.world.avatarPos();
      if (Math.hypot(to.x - from.x, to.z - from.z) >= 1 && tutorialFor(ctx.store.get()) === 'walk') {
        ctx.store.update((st) => { markWalked(st); });
      }
      return result;
    }

    /** Walk next to a glowing rock; its ring (just the pickaxe) opens on arrival. */
    async function goToOre(ore: OreSpot): Promise<void> {
      if (busy) return;
      const result = await walk({ x: ore.x, z: ore.z }, ORE_STOP);
      if (result === 'cancelled' || busy || !env.alive()) return;
      const me = ctx.world.avatarPos();
      if (!oreAt(ore.x, ore.y, ore.z) || !inReach(me, ore)) return;
      openRing({ kind: 'block', x: ore.x, y: ore.y, z: ore.z, block: ore.block, place: null, inReach: true });
    }

    // ── encounters: creature, villager, boss, chest ──
    let encounterSeq = 0;
    let approachOn = false;
    let approachTimer: ReturnType<typeof setTimeout> | null = null;
    let nightSince = ctx.now();

    function stopApproach(): void {
      if (approachTimer) { clearTimeout(approachTimer); approachTimer = null; }
      if (approachOn) { approachOn = false; ctx.world.setMobApproach(null); }
    }

    const nightWithMobs = (s: SaveState): boolean => s.night.active && s.night.mobs.length > 0;

    /** At night, after the grace time and the cooldown, one creature drifts toward the figure. */
    function armApproach(): void {
      if (approachTimer) { clearTimeout(approachTimer); approachTimer = null; }
      if (approachOn || busy || !env.alive() || !nightWithMobs(ctx.store.get())) return;
      if (!approachReady(ctx.now(), nightSince, session.lastFightEndAt)) {
        approachTimer = setTimeout(armApproach, APPROACH_POLL_MS);
        return;
      }
      approachOn = true;
      // timed (fast) creatures drift in quicker, unless the parent turned the timers off
      const fastSpeed = ctx.store.get().settings.timers ? FAST_APPROACH_SPEED : undefined;
      ctx.world.setMobApproach({ speed: NIGHT_APPROACH.speed, ...(fastSpeed === undefined ? {} : { fastSpeed }), contactDist: NIGHT_APPROACH.contactDist });
      ctx.toast(G.night.mobNear);
    }

    let nightWas = nightWithMobs(state0);
    function syncApproach(s: SaveState): void {
      const night = nightWithMobs(s);
      if (night === nightWas) return;
      nightWas = night;
      if (night) { nightSince = ctx.now(); armApproach(); } else stopApproach();
    }

    function startFight(mobId: string): void {
      if (busy) return;
      busy = true;
      encounterSeq += 1;
      closeRing();
      stopApproach();
      tutorial.setHidden(true);
      void fightMob(ctx, el, itemIdOfMob(mobId))
        .catch((e: unknown) => console.error(e))
        .finally(() => {
          busy = false;
          session.lastFightEndAt = ctx.now();
          if (!env.alive()) return;
          tutorial.setHidden(false);
          syncScene();
          refresh(ctx.store.get());
          armApproach();
        });
    }

    /** Walk up to something, then run its flow. It starts even when the figure could only get near (terrain never blocks an encounter). */
    async function approach(target: WalkTarget, then: () => void): Promise<void> {
      const seq = encounterSeq;
      const result = await walk(target, ENCOUNTER_STOP);
      if (result === 'cancelled' || busy || seq !== encounterSeq || !env.alive()) return;
      then();
    }

    // ── taps on the island ──
    const onTap = (t: WorldTap): void => {
      if (busy) return;
      switch (t.kind) {
        case 'ground':
          void walk({ x: t.x, z: t.z });
          return;
        case 'block': {
          if (t.inReach) { openRing(t); return; }
          // far away: walk there (a glowing rock opens its ring on arrival)
          const ore = oreAt(t.x, t.y, t.z);
          if (ore) void goToOre(ore);
          else void walk({ x: t.x, z: t.z });
          return;
        }
        case 'drop':
          void walk({ dropId: t.dropId });
          return;
        case 'mob':
          void approach({ mobId: t.mobId }, () => startFight(t.mobId));
          return;
        case 'villager':
          void approach({ actor: 'villager' }, () => { void ctx.router.go(routesOf(ctx.store.get()).villager); });
          return;
        case 'boss':
          void approach({ actor: 'boss' }, () => { void ctx.router.go(routesOf(ctx.store.get()).boss); });
          return;
        case 'table':
        case 'citadel': {
          // the frame (math island) or the tower (word island); a tap for the other island's monument is stale
          const route = monumentRoute(t.kind, ctx.store.get().currentIsland);
          if (!route) return;
          void approach({ actor: route.actor }, () => { void ctx.router.go(route.screen); });
          return;
        }
        case 'event':
          void approach({ actor: 'event' }, () => {
            const ev = waitingEvent(ctx.store.get());
            if (ev) void ctx.router.go('event', { source: ev.offer.source, index: String(ev.index) });
          });
          return;
      }
    };

    // ── walking over a drop picks it up ──
    function bumpCounts(ids: readonly string[]): void {
      for (const id of new Set(ids)) {
        const slot = hotbar.el.querySelector<HTMLElement>(`[data-block="${id}"]`);
        pulse(slot ?? bagBtn, 'bump', 380);
      }
    }
    const onMove = (p: AvatarPos): void => {
      const drops = exploreOf(ctx.store.get()).drops;
      if (drops.length === 0) return;
      // cheap pre-check: the core rule (0.7 around the cell centre) is only run when a drop is near
      if (!drops.some((d) => Math.abs(d.x + 0.5 - p.x) < 1.2 && Math.abs(d.z + 0.5 - p.z) < 1.2)) return;
      let got: GroundDrop[] = [];
      ctx.store.update((st) => { got = collectDrops(st, p); });
      if (got.length === 0) return;
      for (const d of got) ctx.world.collectFx(d.id);
      ctx.world.setDrops(exploreOf(ctx.store.get()).drops);
      ctx.audio.sfx('pickup');
      bumpCounts(got.map((d) => d.item));
    };

    // ── a creature reached the figure ──
    const onContact = (mobId: string): void => {
      if (busy || !approachOn) return;
      if (!approachReady(ctx.now(), nightSince, session.lastFightEndAt)) return;
      startFight(mobId);
    };

    const handlers = worldHandlers(ctx.world);
    handlers.tap = onTap;
    handlers.move = onMove;
    handlers.contact = onContact;
    env.onCleanup(() => {
      if (handlers.tap === onTap) handlers.tap = null;
      if (handlers.move === onMove) handlers.move = null;
      if (handlers.contact === onContact) handlers.contact = null;
      closeRing();
      stopApproach();
      ctx.world.showReach(false);
      ctx.world.setCameraFollow(false);
    });

    // ── mount-time scene sync ──
    session.worldMounted = true;
    // the very first math exercise gets a pulsing finger under the ones column
    if (state0.currentIsland === 'math' && !hasMathProgress(state0)) installDigitHint(ctx);
    maybeStartNight(ctx, isSessionStart(ctx.store.get(), ctx.now()));
    syncScene();
    // walking, drops and glowing rocks (ADR-0043): the reach circle and the soft camera are on only here
    ctx.world.setReach(REACH);
    ctx.world.showReach(true);
    ctx.world.setCameraFollow(true);
    pruneExploreNow(ctx);
    spawnOreNow(ctx, 'daily');
    syncExploreWorld(ctx);
    refresh(ctx.store.get());
    armApproach();
    ctx.audio.music(ctx.store.get().night.active ? 'night' : 'day');
    if (Date.now() - session.heartGainAt < 4000) {
      session.heartGainAt = 0;
      setTimeout(() => hud.hearts.animateGain(), 400);
    }
    const unsub = ctx.store.subscribe((s) => refresh(s));
    if (placeHint()) {
      const t = setTimeout(() => { if (env.alive()) refresh(ctx.store.get()); }, session.placeHintUntil - Date.now() + 50);
      env.onCleanup(() => clearTimeout(t));
    }
    env.onCleanup(unsub);
    env.onCleanup(() => { markerSig = '?'; ctx.world.setEventMarker(null); });
  },
});
