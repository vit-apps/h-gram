import type { AppCtx, ScreenId } from './contracts';
import type { IslandId, SaveState, WorldSave } from '../core/types';
import { createStore } from './store';
import { createRouter } from './router';
import { setDb } from './db-handle';
import { installTestHooks } from './testhooks';
import { currentExercise } from './exercise-bridge';
import { HE_APP } from '../i18n/he';
import { pickClock } from './clock';
import { createIslandSwitcher, createWorldFold, worldForBoot, wrapWorldEdits } from './island-switch';
import { createStructureSync, reconcileMath, reconcileMathAtBoot } from './phase2-sync';

import { createRng } from '../core/rng';
import { createInitialState } from '../core/state';
import { createContentRegistry } from '../content/registry';
import { generateIsland, generateMathIsland } from '../world/gen';
import { createWorldView } from '../world/view';
import { ART } from '../art/index';
import { createAudio } from '../audio/index';
import { detectChannel } from '../platform/channel';
import { openDb } from '../data/db';
import { loadState, saveState } from '../data/save';
import { getAudio } from '../data/audio-store';
import { createTts } from '../platform/tts';
import { createStt } from '../platform/stt';
import { requestPersistence } from '../platform/persist';
import { registerSw } from '../platform/pwa';
import { SCREENS } from '../ui/screens/index';
import { runExerciseOverlay } from '../ui/screens/exercise';
import { runMathOverlay } from '../ui/screens/math/overlay';
import { createMathRegistry } from '../math/index';
import { showToast } from '../ui/components/toast';
import { syncExploreWorld, syncNightWorld } from '../ui/flow';

export { worldIsEmpty } from './island-switch';

/** Full-page Hebrew notice when the save can't be read. Resolves with the user's choice. */
function showLoadFailure(): Promise<'retry' | 'fresh'> {
  return new Promise((resolve) => {
    const el = document.getElementById('boot') ?? document.body.appendChild(document.createElement('div'));
    el.id = 'boot';
    el.replaceChildren();
    const box = document.createElement('div');
    box.setAttribute('style', 'max-width:320px;text-align:center;line-height:1.5;padding:16px');
    const p = document.createElement('p');
    p.textContent = HE_APP.loadFailed;
    const mk = (label: string, testid: string, bg: string, onClick: () => void) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.dataset.testid = testid;
      b.setAttribute('style', `display:block;width:100%;margin-top:12px;min-height:52px;font:800 20px sans-serif;color:#fff;background:${bg};border:3px solid #111;border-radius:6px`);
      b.addEventListener('click', onClick);
      return b;
    };
    let confirmFresh = false;
    const fresh = mk(HE_APP.loadFresh, 'load-fresh', '#7a5634', () => {
      if (!confirmFresh) { confirmFresh = true; fresh.textContent = HE_APP.loadFreshConfirm; return; }
      resolve('fresh');
    });
    box.append(p, mk(HE_APP.loadRetry, 'load-retry', '#3b8526', () => resolve('retry')), fresh);
    el.appendChild(box);
  });
}

function seedFromUrl(): number | null {
  const s = new URLSearchParams(location.search).get('seed');
  return s && /^\d+$/.test(s) ? Number(s) : null;
}

export async function boot(): Promise<AppCtx> {
  const channel = detectChannel(location);
  const worldEl = document.getElementById('world')!;
  const uiEl = document.getElementById('ui')!;
  const overlayEl = document.getElementById('overlay')!;

  const dbP = openDb(channel);
  setDb(dbP);
  const db = await dbP;

  const urlSeed = seedFromUrl();
  const seed = urlSeed ?? ((Date.now() ^ (Math.random() * 1e9)) >>> 0);
  const rng = createRng(seed);

  let state: SaveState | null = null;
  try {
    state = await loadState(db);
  } catch (e) {
    // A save exists but could not be read (transient storage error, or damaged
    // beyond repair: a corrupt-<ts> copy is kept). NEVER fall through to a new
    // game here, because the first write would overwrite the child's progress
    // (review R3).
    console.error(e);
    const choice = await showLoadFailure();
    if (choice === 'retry') { location.reload(); return new Promise<AppCtx>(() => {}); }
    state = null; // explicit "start over" by the user; the damaged copy stays in the DB
  }
  // A fresh world per island. The math island is generated on its first visit (core switchIsland).
  const makeWorld = (id: IslandId): WorldSave => (id === 'math' ? generateMathIsland(seed) : generateIsland(seed));
  if (!state) state = createInitialState(Date.now(), makeWorld('word'));
  // A repaired (migrated) save may come back with an all-air world: regrow the CURRENT island.
  else state.world = worldForBoot(state, makeWorld);

  // the save.loadRecord test hook writes a raw record and reloads: nothing may overwrite it in between
  let savesFrozen = false;
  const store = createStore(state, (s) => (savesFrozen ? Promise.resolve() : saveState(db, s)), {
    onError: (e) => { console.error(e); showToast(overlayEl, HE_APP.saveError); },
  });

  const content = createContentRegistry();
  content.refreshParentItems(store.get());

  const audio = createAudio();
  audio.setVolumes(store.get().settings.sfxVolume, store.get().settings.musicVolume);
  const tts = createTts(
    async (id) => (await getAudio(db, id)) ?? undefined,
    () => store.get().settings.speechRate,
  );
  const stt = createStt(() => store.get().settings.voiceInput);

  const world = createWorldView(ART);
  world.mount(worldEl);
  // boot shows the island the child left off on, with that island's palette
  world.load(store.get().world, store.get().biomes.unlocked, store.get().currentIsland);
  world.setAvatarSkin(store.get().profile.skin);

  // Every world edit is folded into the debounced save (state.world = the current island), so a block
  // placed and then a plain reload/kill never loses it. A switch folds first and cancels the timer.
  const fold = createWorldFold(store, world);
  wrapWorldEdits(world, fold);

  // phase 2 (A2): unlocks and awakened bosses under today's catalog, then the table frame and the citadel tower.
  // After the fold is installed: a biome opened here is folded into state.world at once (same persist as the unlock).
  const math = createMathRegistry();
  reconcileMathAtBoot({ store, world, math, content, fold });

  let ctx!: AppCtx;
  const router = createRouter(uiEl, SCREENS, () => ctx, worldEl, () => currentExercise() !== null);
  const switchIsland = createIslandSwitcher({
    store,
    world,
    fold,
    makeWorld,
    // the world screen re-derives villager, boss, event marker, approach and the session night on mount;
    // until then the view must not keep showing the old island's creatures, drops or actors
    resync: () => {
      reconcileMath({ store, world, math, content });
      structures.sync(true);
      world.setMobApproach(null);
      world.setVillager(false);
      world.setBoss(null);
      world.setEventMarker(null);
      syncNightWorld(ctx, false);
      syncExploreWorld(ctx);
    },
    show: () => router.go('world'),
    busy: () => currentExercise() !== null,
  });

  ctx = {
    channel,
    store,
    content,
    rng,
    tts,
    stt,
    audio,
    world,
    now: () => Date.now(),
    router,
    runExercise: async (spec, opts) => {
      // The overlay covers the island: pause rendering to save battery.
      world.setPaused(true);
      try {
        return await runExerciseOverlay(overlayEl, ctx, spec, opts);
      } finally {
        world.setPaused(router.isFullscreen());
      }
    },
    toast: (text) => showToast(overlayEl, text),
    math,
    // real, or manual under ?testhooks=1&fakeclock=1 (ADR-0048)
    clock: pickClock(location.search),
    runMath: async (spec, opts) => {
      world.setPaused(true);
      try {
        return await runMathOverlay(overlayEl, ctx, spec, opts);
      } finally {
        world.setPaused(router.isFullscreen());
      }
    },
    switchIsland,
  };

  const structures = createStructureSync({ store, world, math });

  // Persist world edits together with the rest of the state.
  const flushAll = () => {
    fold.foldNow();
    void store.flush();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushAll();
  });
  addEventListener('pagehide', flushAll);

  // First user gesture unlocks audio (autoplay policy).
  const unlock = () => { audio.unlock(); removeEventListener('pointerdown', unlock, true); };
  addEventListener('pointerdown', unlock, true);

  if (channel === 'preview') {
    const ribbon = document.createElement('div');
    ribbon.className = 'preview-ribbon';
    ribbon.textContent = HE_APP.previewRibbon;
    ribbon.setAttribute('style',
      'position:fixed;top:0;inset-inline-start:0;z-index:9999;pointer-events:none;background:#c2410c;color:#fff;' +
      'font:700 12px sans-serif;padding:2px 10px;border-end-end-radius:8px;opacity:.85');
    document.body.appendChild(ribbon);
  }

  installTestHooks(ctx, { seed, freezeSaves: () => { savesFrozen = true; } });
  void requestPersistence();
  if (channel !== 'dev') registerSw(channel);

  document.getElementById('boot')?.remove();
  // Returning players get the splash (logo + "play" tap, which also unlocks audio).
  const first: ScreenId = store.get().profile.onboarded ? 'splash' : 'onboarding';
  await router.go(first);
  return ctx;
}
