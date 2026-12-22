/** Rest: at 0 hearts, easy recovery exercises bring a heart back. Nothing is ever taken away. */
import type { ContentItem } from '../../core/types';
import { mustRest } from '../../core/hearts';
import { isMathItemId } from '../../core/islands';
import { G } from '../../i18n/he-game';
import { MATH_FLOWS } from '../../i18n/math/flows';
import { stoneButton } from '../components/button';
import { h, markup } from '../dom';
import { runRecovery } from '../flow';
import { onMathIsland, runMathRecovery } from '../math-flow';
import { defineScreen } from '../screen-kit';
import type { ScreenEnv } from '../screen-kit';
import { skinPreviewSvg } from '../../art/ui';

/** Which item to recover with: the missed one, else a pending miss, else something the child has seen, else a starter word. */
function pickItem(env: ScreenEnv, preferred: string | undefined, skip: Set<string>): ContentItem | undefined {
  const { ctx } = env;
  const s = ctx.store.get();
  const candidates = [
    preferred,
    ...s.night.pendingMisses.slice().reverse(),
    ...s.night.mobs,
    ...Object.keys(s.progress).reverse(),
  ];
  for (const id of candidates) {
    if (!id || skip.has(id)) continue;
    const item = ctx.content.get(id);
    if (item) return item;
  }
  return ctx.content.all().find((i) => i.kind === 'word' && i.source === 'builtin' && i.grade === 2) ?? ctx.content.all()[0];
}

/**
 * Which math item to recover with (the math island): the missed one, else a pending miss, else something the child
 * has seen, else the first catalog exercise not tried yet. Only math ids of the catalog; never a word.
 */
export function pickMathItem(env: ScreenEnv, preferred: string | undefined, skip: Set<string>): string {
  const { ctx } = env;
  const s = ctx.store.get();
  const candidates = [
    preferred,
    ...s.night.pendingMisses.slice().reverse(),
    ...s.night.mobs,
    ...Object.keys(s.progress).reverse(),
  ];
  for (const id of candidates) {
    if (!id || skip.has(id) || !isMathItemId(id) || !ctx.math.get(id)) continue;
    return id;
  }
  // nothing seen yet (or all tried): the easiest exercises first, never the same one twice in a row
  return ctx.math.catalog().items.find((i) => !skip.has(i.id))?.id ?? 'm-add.1';
}

export const recoveryScreen = defineScreen({
  name: 'recovery',
  fullscreen: false,
  build(env) {
    const { ctx, el, params } = env;
    // the math island rests with an exercise, not a word (hearts are shared; the island decides the material)
    const math = onMathIsland(ctx);
    const start = stoneButton({ label: G.recovery.start, icon: '🍎', variant: 'gold', big: true, testid: 'recovery-start' });
    const panelEl = h('div', { class: 'dialog dialog-rest', testid: 'recovery-panel' },
      markup(skinPreviewSvg(ctx.store.get().profile.skin), 'rest-avatar'),
      h('h2', { class: 'dialog-title pixel' }, G.recovery.title),
      h('div', { class: 'dialog-body' }, math ? MATH_FLOWS.recovery.body : G.recovery.body),
      h('div', { class: 'dialog-actions' }, start),
    );
    el.appendChild(h('div', { class: 'scrim scrim-soft' }, panelEl));

    const tried = new Set<string>();
    let first = true;

    const loop = async () => {
      start.disabled = true;
      while (env.alive() && mustRest(ctx.store.get())) {
        if (math) {
          const id = pickMathItem(env, first ? params.itemId : undefined, tried);
          first = false;
          tried.add(id);
          if (tried.size > 20) tried.clear();
          await runMathRecovery(ctx, id);
          continue;
        }
        const item = pickItem(env, first ? params.itemId : undefined, tried);
        first = false;
        if (!item) break;
        tried.add(item.id);
        if (tried.size > 20) tried.clear();
        await runRecovery(ctx, item);
      }
      if (!env.alive()) return;
      // healed
      panelEl.replaceChildren(
        markup(skinPreviewSvg(ctx.store.get().profile.skin), 'rest-avatar rest-happy'),
        h('h2', { class: 'dialog-title pixel' }, G.recovery.healed),
        h('div', { class: 'dialog-body' }, G.recovery.healedBody),
        h('div', { class: 'dialog-actions' },
          stoneButton({ label: G.common.toWorld, variant: 'green', big: true, testid: 'recovery-done', onClick: () => { void ctx.router.go('world'); } })),
      );
      ctx.audio.sfx('victory');
    };

    start.addEventListener('click', () => {
      void loop().catch((e: unknown) => { console.error(e); start.disabled = false; });
    });
    // Not at 0 hearts (opened through the banner after healing): go straight back.
    if (!mustRest(ctx.store.get())) {
      start.textContent = math ? MATH_FLOWS.recovery.next : G.recovery.next;
    }
  },
});
