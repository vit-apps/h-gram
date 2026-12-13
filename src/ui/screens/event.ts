import { showDialog } from '../components/dialog';
/**
 * Special events (ADR-0042). One screen for the three games: it finds the offer, lets the core rebuild
 * the puzzle from the offer's seed, runs the game, hands the results to the core (`finishEvent`) and
 * closes with the treasure chest.
 */
import type { AppCtx } from '../../app/contracts';
import { NO_PUZZLE } from '../../content/puzzle-exclusions';
import { buildEventPuzzle, finishEvent, liveOffers } from '../../core/events';
import type { EventKind, EventOffer, EventPuzzle } from '../../core/events';
import type { Drop } from '../../core/economy';
import { G } from '../../i18n/he-game';
import { screenHeader } from '../components/panel';
import { h } from '../dom';
import { eventClosed, eventShown } from '../event-bridge';
import type { SolveMode } from '../event-bridge';
import type { EventResult } from '../event-model';
import { announceLevelUp, awardAchievements } from '../flow';
import { defineScreen } from '../screen-kit';
import type { ScreenEnv } from '../screen-kit';
import { showEventChest } from './event-chest';
import { playCrossword } from './event-crossword';
import { eventArt, eventName } from './event-kit';
import type { GameEnv } from './event-kit';
import { playLetterChest } from './event-letter-chest';
import { playSecretWord } from './event-secret-word';

/** The offer a world tap or hook asked for: `index` counts the offers the world shows (active ones). */
function findOffer(ctx: AppCtx, params: Record<string, string>): EventOffer | null {
  const offers = liveOffers(ctx.store.get(), ctx.now());
  const index = Math.max(0, Number(params.index ?? 0) || 0);
  const at = offers[index];
  if (at && (!params.source || at.source === params.source)) return at;
  return offers.find((o) => !params.source || o.source === params.source) ?? offers[0] ?? null;
}

function runGame(env: GameEnv, puzzle: EventPuzzle): Promise<EventResult[]> {
  switch (puzzle.kind) {
    case 'crossword': return playCrossword(env, puzzle.crossword.entries);
    case 'secret-word': return playSecretWord(env, puzzle.secret);
    case 'letter-chest': return playLetterChest(env, puzzle.chest);
  }
}

export const eventScreen = defineScreen({
  name: 'event',
  fullscreen: true,
  build(env) {
    // like the mining screen: the game runs on its own, so the router is never blocked by it
    void runEvent(env).catch((e: unknown) => {
      console.error(e);
      env.ctx.toast(G.error);
      void env.ctx.router.go('world');
    });
  },
});

async function runEvent(env: ScreenEnv): Promise<void> {
  const { ctx, el } = env;
  const goHome = (): void => { void ctx.router.go('world'); };
  // Leaving mid-puzzle loses its progress (the offer itself stays): ask first (review finding).
  const confirmLeave = async (): Promise<void> => {
    const choice = await showDialog(el, {
      title: G.events.leaveTitle,
      body: G.events.leaveBody,
      testid: 'event-leave',
      buttons: [
        { id: 'stay', label: G.events.leaveStay, variant: 'green', testid: 'event-leave-stay' },
        { id: 'go', label: G.events.leaveGo, testid: 'event-leave-go' },
      ],
    });
    if (choice === 'go' && env.alive()) goHome();
  };
  const offer = findOffer(ctx, env.params);
  const puzzle = offer ? buildEventPuzzle(offer, ctx.store.get(), ctx.content.all(), NO_PUZZLE, ctx.now()) : null;
  if (!offer || !puzzle) {
    ctx.toast(G.events.notReady);
    goHome();
    return;
  }

  // the core may have fallen back to another game than the offer's kind: play what it built
  const kind: EventKind = puzzle.kind;
  el.dataset.kind = kind;
  const host = h('div', { class: 'ev-host', testid: 'event-host', 'data-kind': kind });
  el.append(
    screenHeader(eventName(kind), () => { void confirmLeave(); }, eventArt(kind)),
    h('p', { class: 'ev-intro', testid: 'event-intro' }, G.events.intros[kind]),
    host,
  );

  const gameEnv: GameEnv = {
    ctx,
    host,
    alive: env.alive,
    onCleanup: env.onCleanup,
    register: (solve: (mode: SolveMode) => void | Promise<void>) => eventShown(kind, solve),
  };
  env.onCleanup(eventClosed);

  const results = await runGame(gameEnv, puzzle);
  if (!env.alive()) return;
  eventClosed();

  // hand every word to the core: mastery, misses for the night, the chest reward
  const xpBefore = ctx.store.get().xp;
  const heartsBefore = ctx.store.get().hearts;
  let reward: { drops: Drop[]; xp: number; clean: boolean } = { drops: [], xp: 0, clean: false };
  ctx.store.update((s) => { reward = finishEvent(s, offer, results, ctx.now(), ctx.rng, kind); });
  announceLevelUp(ctx, xpBefore);
  if (ctx.store.get().hearts > heartsBefore) {
    ctx.audio.sfx('heart-gain');
    ctx.toast(G.hud.heartRegen);
  }

  host.replaceChildren();
  host.className = 'ev-host';
  await showEventChest(
    { ctx, host, alive: env.alive },
    {
      drops: reward.drops,
      xp: reward.xp,
      clean: reward.clean,
      anyMiss: results.some((r) => r.outcome === 'miss'),
    },
  );
  if (!env.alive()) return;
  awardAchievements(ctx);
  goHome();
}
