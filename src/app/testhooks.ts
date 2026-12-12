import type { AppCtx, ScreenId } from './contracts';
import type { SaveState } from '../core/types';
import { answerCurrent, currentExercise } from './exercise-bridge';

/**
 * Test hooks: window.__hgram, only when the URL has ?testhooks=1 (ADR-0021).
 * They let e2e tests set up state and answer exercises through the real UI path.
 */
export function installTestHooks(ctx: AppCtx, info: { seed: number }): void {
  if (new URLSearchParams(location.search).get('testhooks') !== '1') return;
  const api = {
    seed: info.seed,
    state: (): SaveState => structuredClone(ctx.store.get()),
    setState: (patch: Partial<SaveState>) => ctx.store.update((s) => { Object.assign(s, patch); }),
    world: () => ctx.world.debug(),
    go: (id: ScreenId, params?: Record<string, string>) => ctx.router.go(id, params),
    screen: () => ctx.router.current(),
    currentExercise,
    answerCurrent,
    flush: () => ctx.store.flush(),
    content: () => ctx.content.all().length,
  };
  (window as unknown as { __hgram: typeof api }).__hgram = api;
}
