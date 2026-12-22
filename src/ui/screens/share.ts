/** Share clip: record a short orbit of the island, then hand it to the phone's share sheet. */
import { audioStalled, recordClip, shareOrSave } from '../../platform/share';
import { G } from '../../i18n/he-game';
import { stoneButton } from '../components/button';
import { screenHeader } from '../components/panel';
import { h, sleep } from '../dom';
import { defineScreen } from '../screen-kit';

const CLIP_MS = 6000;

export const shareScreen = defineScreen({
  name: 'share',
  fullscreen: false,
  build(env) {
    const { ctx, el } = env;
    const stage = h('div', { class: 'share-stage', testid: 'share-stage' });
    let objectUrl: string | null = null;
    env.onCleanup(() => { if (objectUrl) URL.revokeObjectURL(objectUrl); });

    const showIntro = () => {
      stage.replaceChildren(
        h('section', { class: 'panel' },
          h('p', { class: 'lead' }, G.share.intro),
          stoneButton({ label: G.share.record, icon: '📹', variant: 'red', big: true, testid: 'share-record', onClick: () => { void record(); } }),
        ),
      );
    };

    async function record(): Promise<void> {
      // probe the game audio during the countdown: a stalled stream would cut the MP4 to ~1 s
      const stalled = audioStalled(ctx.audio.stream(), 1500);
      for (const n of [3, 2, 1]) {
        stage.replaceChildren(h('div', { class: 'countdown', testid: 'share-countdown' }, h('span', { class: 'count-num pixel' }, n)));
        ctx.audio.sfx('tap');
        await sleep(800);
        if (!env.alive()) return;
      }
      const audio = (await stalled) ? null : ctx.audio.stream();
      if (!env.alive()) return;
      stage.replaceChildren(h('div', { class: 'rec-badge', testid: 'share-recording' }, h('i', { class: 'rec-dot' }), G.share.recording));
      el.classList.add('is-recording');
      try {
        const clip = recordClip(ctx.world.canvas(), audio, CLIP_MS);
        await ctx.world.orbitClip(CLIP_MS);
        stage.replaceChildren(h('div', { class: 'rec-badge' }, G.share.processing));
        const blob = await clip;
        el.classList.remove('is-recording');
        if (!env.alive()) return;
        showResult(blob);
      } catch (e) {
        console.error(e);
        el.classList.remove('is-recording');
        ctx.toast(G.share.failed);
        if (env.alive()) showIntro();
      }
    }

    function showResult(blob: Blob): void {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      objectUrl = URL.createObjectURL(blob);
      const ext = blob.type.includes('mp4') ? 'mp4' : 'webm';
      stage.replaceChildren(
        h('section', { class: 'panel' },
          h('h2', { class: 'pixel' }, G.share.ready),
          h('video', { class: 'clip', src: objectUrl, autoplay: true, loop: true, muted: true, playsinline: true, testid: 'share-preview' }),
          h('div', { class: 'row' },
            stoneButton({
              label: G.share.send, icon: '📤', variant: 'green', big: true, testid: 'share-send',
              onClick: async () => {
                try {
                  const res = await shareOrSave(blob, `${G.share.fileName}.${ext}`);
                  ctx.toast(res === 'shared' ? G.share.shared : res === 'saved' ? G.share.saved : G.share.cancelled);
                } catch (e) {
                  console.error(e);
                  ctx.toast(G.share.failed);
                }
              },
            }),
            stoneButton({ label: G.share.again, testid: 'share-again', onClick: showIntro }),
          ),
        ),
      );
    }

    el.append(screenHeader(G.share.title, () => { void ctx.router.go('world'); }), stage);
    showIntro();
  },
});
