import type { AppCtx, ScreenId } from './contracts';
import type { SaveState } from '../core/types';
import { createStore } from './store';
import { createRouter } from './router';
import { setDb } from './db-handle';
import { installTestHooks } from './testhooks';
import { currentExercise } from './exercise-bridge';
import { HE_APP } from '../i18n/he';

import { createRng } from '../core/rng';
import { createInitialState } from '../core/state';
import { createContentRegistry } from '../content/registry';
import { generateIsland } from '../world/gen';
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
import { showToast } from '../ui/components/toast';

export function worldIsEmpty(b64: string): boolean {
  try {
    const bin = atob(b64);
    for (let i = 0; i < bin.length; i++) if (bin.charCodeAt(i) !== 0) return false;
    return true;
  } catch {
    return true;
  }
}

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
  if (!state) state = createInitialState(Date.now(), generateIsland(seed));
  // A repaired (migrated) save may come back with an all-air world: regrow the island.
  else if (worldIsEmpty(state.world.blocks)) state.world = generateIsland(seed);

  const store = createStore(state, (s) => saveState(db, s), {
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
  world.load(store.get().world, store.get().biomes.unlocked);
  world.setAvatarSkin(store.get().profile.skin);

  let ctx!: AppCtx;
  const router = createRouter(uiEl, SCREENS, () => ctx, worldEl, () => currentExercise() !== null);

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
  };

  // Persist world edits together with the rest of the state.
  const flushAll = () => {
    store.update((s) => { s.world = world.save(); });
    void store.flush();
  };
  // Every world edit is folded into the debounced save, so a block placed and
  // then a plain reload/kill never loses it (Review Focus #4).
  let worldSaveTimer: ReturnType<typeof setTimeout> | null = null;
  const scheduleWorldSave = () => {
    if (worldSaveTimer) clearTimeout(worldSaveTimer);
    worldSaveTimer = setTimeout(() => {
      worldSaveTimer = null;
      store.update((s) => { s.world = world.save(); });
    }, 150);
  };
  const origSetBlock = world.setBlock.bind(world);
  world.setBlock = (x, y, z, id) => { origSetBlock(x, y, z, id); scheduleWorldSave(); };
  const origExpand = world.expandForBiome.bind(world);
  world.expandForBiome = (biome) => { origExpand(biome); scheduleWorldSave(); };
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

  installTestHooks(ctx, { seed });
  void requestPersistence();
  if (channel !== 'dev') registerSw(channel);

  document.getElementById('boot')?.remove();
  // Returning players get the splash (logo + "play" tap, which also unlocks audio).
  const first: ScreenId = store.get().profile.onboarded ? 'splash' : 'onboarding';
  await router.go(first);
  return ctx;
}
