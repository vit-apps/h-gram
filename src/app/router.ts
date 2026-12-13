import type { AppCtx, Router, Screen, ScreenFactory, ScreenId } from './contracts';

/**
 * Stack router. Screens mount into `root` (the RTL UI layer above the world
 * canvas). Fullscreen screens pause and hide the 3D world.
 */
export function createRouter(
  root: HTMLElement,
  screens: Partial<Record<ScreenId, ScreenFactory>>,
  getCtx: () => AppCtx,
  worldEl: HTMLElement,
  /** True while something (e.g. an exercise overlay) must not be left via the back button. */
  isBackBlocked: () => boolean = () => false,
): Router & { isFullscreen(): boolean } {
  // Android back button (review R9): while away from the hub screens we keep one
  // extra history entry; popping it navigates back inside the game instead of
  // closing the app.
  const HUB = new Set<ScreenId>(['world', 'splash', 'onboarding']);
  const hasHistory = typeof history !== 'undefined' && typeof addEventListener === 'function';
  let guarded = false;
  const syncGuard = () => {
    if (!hasHistory || guarded || HUB.has(activeId)) return;
    try { history.pushState({ hgram: 1 }, ''); guarded = true; } catch { /* ignore */ }
  };
  const stack: { id: ScreenId; params: Record<string, string> }[] = [];
  let active: Screen | null = null;
  let activeId: ScreenId = 'splash';
  let navigating: Promise<void> = Promise.resolve();

  const show = async (id: ScreenId, params: Record<string, string>) => {
    const factory = screens[id];
    if (!factory) throw new Error(`unknown screen ${id}`);
    if (active) {
      try { active.unmount(); } catch (e) { console.error(e); }
    }
    root.replaceChildren();
    const screen = factory();
    active = screen;
    activeId = id;
    root.dataset.screen = id;
    const ctx = getCtx();
    ctx.world.setPaused(screen.fullscreen);
    worldEl.style.visibility = screen.fullscreen ? 'hidden' : 'visible';
    await screen.mount(root, ctx, params);
    syncGuard();
  };

  const enqueue = (fn: () => Promise<void>) => {
    navigating = navigating.then(fn, fn).catch((e) => console.error(e));
    return navigating;
  };

  const router: Router & { isFullscreen(): boolean } = {
    go(id, params = {}) {
      return enqueue(async () => {
        if (id === 'world') stack.length = 0; // world is the hub: reset history
        stack.push({ id, params });
        await show(id, params);
      });
    },
    back() {
      return enqueue(async () => {
        if (stack.length > 1) stack.pop();
        const prev = stack[stack.length - 1] ?? { id: 'world' as ScreenId, params: {} };
        if (stack.length === 0) stack.push(prev);
        await show(prev.id, prev.params);
      });
    },
    current: () => activeId,
    isFullscreen: () => active?.fullscreen ?? false,
  };

  if (hasHistory) {
    addEventListener('popstate', () => {
      guarded = false;
      if (isBackBlocked()) { syncGuardForce(); return; }
      if (HUB.has(activeId)) return; // the guard is used up; the next back leaves the app
      void router.back();
    });
  }
  function syncGuardForce() {
    try { history.pushState({ hgram: 1 }, ''); guarded = true; } catch { /* ignore */ }
  }
  return router;
}
