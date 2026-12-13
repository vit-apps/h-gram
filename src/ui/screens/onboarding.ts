/** Onboarding in 3 steps: welcome + sound test, name + skin, one tutorial exercise. */
import { applyDrops } from '../../core/economy';
import type { Drop } from '../../core/economy';
import { generateExercise } from '../../core/exercises/generate';
import type { ContentItem, SkinId } from '../../core/types';
import { logoSvg, skinPreviewSvg } from '../../art/ui';
import { G, SKIN_NAMES } from '../../i18n/he-game';
import { stoneButton } from '../components/button';
import { dropRow } from '../components/drops';
import { burstFrom, PARTICLE_PALETTES } from '../components/feedback';
import { createHebrewKeyboard } from '../components/keyboard';
import { createTextLine } from '../components/tiles';
import { h, markup } from '../dom';
import { TextBuffer } from '../exercise-model';
import type { VoiceAwareTts } from '../../platform/tts';
import { defineScreen } from '../screen-kit';

/** The tutorial word's reward: a real drop, so the first thing in the bag is already useful (planks come from wood). */
const TUTORIAL_DROPS: readonly Drop[] = [{ id: 'wood', count: 3 }];

function tutorialItem(items: readonly ContentItem[]): ContentItem | undefined {
  const words = items.filter((i) => i.kind === 'word' && i.source === 'builtin' && i.grade === 2);
  return words.find((w) => w.text.length === 3 || w.text.length === 4) ?? words[0] ?? items[0];
}

export const onboardingScreen = defineScreen({
  name: 'onboarding',
  fullscreen: true,
  build(env) {
    const { ctx, el } = env;
    const total = 3;
    const body = h('div', { class: 'onb-body' });
    const name = new TextBuffer('', 10);
    let skin: SkinId = ctx.store.get().profile.skin;

    const frame = (step: number, ...content: (Node | null)[]) => {
      body.replaceChildren(
        h('div', { class: 'onb-step chip', testid: 'onboarding-step' }, G.onboarding.stepOf(step, total)),
        ...content.filter((c): c is Node => c !== null),
      );
    };

    let unsubVoices: (() => void) | undefined;
    env.onCleanup(() => { unsubVoices?.(); unsubVoices = undefined; });

    const step1 = () => {
      // Chrome on Android often has no voices yet at the first call: hide the notice when they arrive (R11)
      const noVoice = ctx.tts.available() ? null : h('p', { class: 'note', testid: 'onboarding-novoice' }, G.onboarding.noVoice);
      unsubVoices?.();
      unsubVoices = noVoice
        ? (ctx.tts as Partial<VoiceAwareTts>).onVoicesChanged?.(() => { if (ctx.tts.available()) noVoice.remove(); })
        : undefined;
      frame(1,
        markup(logoSvg(), 'onb-logo'),
        h('h1', { class: 'pixel' }, G.onboarding.welcomeTitle),
        h('p', { class: 'lead' }, G.onboarding.welcomeBody),
        stoneButton({
          label: G.onboarding.soundTest, icon: '🔊', variant: 'gold', big: true, testid: 'onboarding-sound',
          onClick: () => {
            ctx.audio.unlock();
            ctx.audio.sfx('unlock');
            if (ctx.tts.available()) void ctx.tts.say(G.onboarding.soundSpeech);
          },
        }),
        noVoice,
        stoneButton({ label: G.onboarding.heard, variant: 'green', big: true, testid: 'onboarding-next', onClick: step2 }),
      );
    };

    function step2(): void {
      const line = createTextLine(name, { testid: 'name-line', ariaLabel: G.onboarding.namePlaceholder });
      const kb = createHebrewKeyboard({
        onKey: (ch) => { if (name.insert(ch)) line.render(); },
        onBackspace: () => { if (name.backspace()) line.render(); },
        onSubmit: () => step3(),
        sfx: () => ctx.audio.sfx('key'),
      });
      const owned = ctx.store.get().skins;
      const skins = owned.length > 1
        ? h('div', { class: 'skin-pick', testid: 'skin-pick' }, owned.map((id) =>
            h('button', {
              type: 'button', class: ['skin-mini', id === skin && 'skin-wearing'], testid: `pick-skin-${id}`, 'aria-label': SKIN_NAMES[id],
              onclick: () => { skin = id; step2(); },
            }, markup(skinPreviewSvg(id), 'skin-art'))))
        : h('div', { class: 'skin-pick' }, markup(skinPreviewSvg(skin), 'skin-art skin-solo'));
      frame(2,
        h('h1', { class: 'pixel' }, G.onboarding.nameTitle),
        skins,
        h('p', { class: 'note' }, G.onboarding.nameHint),
        h('div', { class: 'typed-wrap' }, line.el),
        kb,
      );
    }

    async function step3(): Promise<void> {
      frame(3,
        h('h1', { class: 'pixel' }, G.onboarding.tutorialTitle),
        h('p', { class: 'lead' }, G.onboarding.tutorialBody),
      );
      const item = tutorialItem(ctx.content.all());
      let correct = true;
      if (item) {
        const spec = generateExercise(item, 'missing-letter', { rng: ctx.rng, pool: ctx.content.all(), tts: ctx.tts.available() });
        const outcome = await ctx.runExercise(spec, { context: 'mining', heartsAtStake: false });
        correct = outcome.correct;
      }
      if (!env.alive()) return;
      ctx.audio.sfx(correct ? 'victory' : 'unlock');
      // the word pays out like in mining; the world then points at the first goal
      ctx.store.update((s) => applyDrops(s, TUTORIAL_DROPS));
      const reward = dropRow(TUTORIAL_DROPS);
      frame(3,
        h('h1', { class: 'pixel' }, correct ? G.onboarding.tutorialDone : G.onboarding.tutorialMiss),
        markup(skinPreviewSvg(skin), 'skin-art skin-solo'),
        h('p', { class: 'lead' }, G.onboarding.tutorialReward),
        reward,
        h('p', { class: 'note', testid: 'onboarding-first-goal' }, G.onboarding.firstGoalNote),
        stoneButton({
          label: G.onboarding.letsGo, variant: 'green', big: true, testid: 'onboarding-finish',
          onClick: () => {
            ctx.store.update((s) => {
              s.profile.name = name.value() || G.onboarding.defaultName;
              s.profile.skin = skin;
              s.profile.onboarded = true;
            });
            ctx.world.setAvatarSkin(skin);
            void ctx.router.go('world');
          },
        }),
      );
      ctx.audio.sfx('pickup');
      void burstFrom(el, reward, { count: 18, palette: PARTICLE_PALETTES.dirt.concat(PARTICLE_PALETTES.grass), spread: 110 });
    }

    el.append(body);
    step1();
  },
});
