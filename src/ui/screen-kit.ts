import type { AppCtx, Screen, ScreenFactory } from '../app/contracts';
import { h } from './dom';
import { ensureTheme } from './theme';

export interface ScreenEnv {
  /** Container this screen owns inside the router's root. */
  el: HTMLElement;
  ctx: AppCtx;
  params: Record<string, string>;
  /** false after unmount: async flows must stop touching the DOM. */
  alive(): boolean;
  onCleanup(fn: () => void): void;
}

/** Builds a Screen from a build function; handles container creation and cleanup. */
export function defineScreen(opts: {
  name: string;
  fullscreen: boolean;
  build(env: ScreenEnv): void | Promise<void>;
}): ScreenFactory {
  return (): Screen => {
    let container: HTMLElement | null = null;
    let live = false;
    const cleanups: (() => void)[] = [];
    return {
      fullscreen: opts.fullscreen,
      async mount(root, ctx, params) {
        live = true;
        ensureTheme();
        container = h('div', {
          class: ['screen', `screen-${opts.name}`, opts.fullscreen ? 'screen-full' : 'screen-over'],
          testid: `screen-${opts.name}`,
        });
        root.appendChild(container);
        await opts.build({
          el: container,
          ctx,
          params,
          alive: () => live,
          onCleanup: (fn) => { cleanups.push(fn); },
        });
      },
      unmount() {
        live = false;
        for (const fn of cleanups.splice(0)) {
          try { fn(); } catch (e) { console.error(e); }
        }
        container?.remove();
        container = null;
      },
    };
  };
}
