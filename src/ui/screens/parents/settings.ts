/** parent-settings: volumes, speech rate, voice input, backup/restore, reset. */
import type { AppCtx } from '../../../app/contracts';
import type { SaveState, WorldSave } from '../../../core/types';
import { HE_PARENT as T } from '../../../i18n/he-parent';
import { MATH_PARENT } from '../../../i18n/math/parent';
import { getDb } from '../../../app/db-handle';
import { deleteAudio } from '../../../data/audio-store';
import { createInitialState } from '../../../core/state';
import { generateIsland, generateMathIsland } from '../../../world/gen';
import { worldForBoot } from '../../../app/island-switch';
import { exportBackup, importBackup } from '../../../data/backup';
import { BackupError } from '../../../data/errors';
import { audioIdsOf } from './list-logic';
import { timersOn } from './math-logic';
import { dayKey } from './progress-logic';
import { confirmDialog, downloadBlob, h, notice, parentScreen, topBar } from './parent-dom';

/**
 * The world to keep after a restore. A backup whose world was damaged comes back all air (migrate):
 * regrow it with the generator of the save's CURRENT island, the same rule as boot (worldForBoot),
 * so a math-island backup is not refilled with word-island terrain.
 */
export function restoredWorld(next: SaveState, seed: number): WorldSave {
  return worldForBoot(next, (id) => (id === 'math' ? generateMathIsland(seed) : generateIsland(seed)));
}

/** Replaces the whole save state in place, then refreshes everything that derives from it. */
async function replaceState(ctx: AppCtx, next: SaveState): Promise<void> {
  next.world = restoredWorld(next, ctx.now() % 2_147_483_647);
  ctx.store.update((s) => {
    const rec = s as unknown as Record<string, unknown>;
    for (const k of Object.keys(rec)) delete rec[k];
    Object.assign(rec, next);
  });
  const st = ctx.store.get();
  ctx.content.refreshParentItems(st);
  ctx.audio.setVolumes(st.settings.sfxVolume, st.settings.musicVolume);
  ctx.world.load(st.world, st.biomes.unlocked);
  await ctx.store.flush();
}

export const settingsScreen = parentScreen(({ el, ctx, onCleanup }) => {
  let alive = true;
  onCleanup(() => { alive = false; });
  const settings = () => ctx.store.get().settings;
  const status = h('div', { 'data-testid': 'settings-status', 'aria-live': 'polite' });
  const say = (kind: 'ok' | 'error' | 'info', text: string) => {
    while (status.firstChild) status.removeChild(status.firstChild);
    status.append(notice(kind, text, `settings-${kind}`));
    status.scrollIntoView?.({ block: 'nearest' });
  };

  const slider = (label: string, id: string, min: number, max: number, step: number, value: number, fmt: (v: number) => string, onInput: (v: number) => void, onDone: () => void, testid: string, ends?: [string, string]) => {
    const out = h('output', { class: 'pa-slider-out', for: id, dir: 'ltr' }, fmt(value));
    const input = h('input', {
      class: 'pa-range', type: 'range', id, min, max, step, 'data-testid': testid,
      oninput: (e: Event) => { const v = Number((e.target as HTMLInputElement).value); out.textContent = fmt(v); onInput(v); },
      onchange: onDone,
    }) as HTMLInputElement;
    input.value = String(value);
    return h('div', { class: 'pa-slider' },
      h('div', { class: 'pa-row' }, h('label', { class: 'pa-label pa-grow', for: id }, label), out),
      input,
      ends && h('div', { class: 'pa-slider-ends' }, h('span', null, ends[0]), h('span', null, ends[1])),
    );
  };
  const pct = (v: number) => `${Math.round(v * 100)}%`;

  const setSetting = (patch: Partial<SaveState['settings']>) => {
    ctx.store.update((s) => { Object.assign(s.settings, patch); });
  };

  // ───── sound ─────
  const voiceSwitch: HTMLElement = h('button', {
    class: `pa-switch ${settings().voiceInput ? 'is-on' : ''}`, type: 'button', role: 'switch', 'aria-checked': String(settings().voiceInput), 'data-testid': 'voice-input-switch',
    onclick: () => {
      const on = !settings().voiceInput;
      setSetting({ voiceInput: on });
      voiceSwitch.classList.toggle('is-on', on);
      voiceSwitch.setAttribute('aria-checked', String(on));
      voiceState.textContent = on ? T.settings.voiceOn : T.settings.voiceOff;
    },
  }, h('span', { class: 'pa-switch-knob', 'aria-hidden': 'true' }));
  const voiceState = h('span', { class: 'pa-switch-state' }, settings().voiceInput ? T.settings.voiceOn : T.settings.voiceOff);

  const soundPanel = h('section', { class: 'pa-panel' },
    h('h2', { class: 'pa-h2' }, T.settings.soundTitle),
    !ctx.tts.available() && h('div', { class: 'pa-notice pa-notice-warn', role: 'status', 'data-testid': 'settings-no-voice' }, h('strong', null, T.settings.noVoiceTitle), h('span', null, T.settings.noVoice)),
    slider(T.settings.sfxVolume, 'pa-sfx', 0, 1, 0.05, settings().sfxVolume, pct,
      (v) => { setSetting({ sfxVolume: v }); ctx.audio.setVolumes(v, settings().musicVolume); }, () => ctx.audio.sfx('correct'), 'slider-sfx'),
    slider(T.settings.musicVolume, 'pa-music', 0, 1, 0.05, settings().musicVolume, pct,
      (v) => { setSetting({ musicVolume: v }); ctx.audio.setVolumes(settings().sfxVolume, v); }, () => undefined, 'slider-music'),
    slider(T.settings.speechRate, 'pa-rate', 0.6, 1.2, 0.05, settings().speechRate, pct,
      (v) => setSetting({ speechRate: v }), () => { void ctx.tts.say(T.settings.speechTestText); }, 'slider-rate', [T.settings.speechSlow, T.settings.speechFast]),
    h('div', { class: 'pa-row pa-row-wrap' },
      h('button', { class: 'pa-btn', type: 'button', 'data-testid': 'speech-test', onclick: () => void ctx.tts.say(T.settings.speechTestText) }, '🔊 ', T.settings.speechTest)),
    h('div', { class: 'pa-setting-row' },
      h('div', { class: 'pa-grow' }, h('strong', null, T.settings.voiceInput), h('p', { class: 'pa-hint' }, T.settings.voiceInputHelp)),
      h('div', { class: 'pa-switchwrap' }, voiceSwitch, voiceState)),
  );

  // ───── fuse switch (math island and bosses) ─────
  const timersState = h('span', { class: 'pa-switch-state', 'data-testid': 'setting-timers-state' }, timersOn(settings()) ? MATH_PARENT.timers.on : MATH_PARENT.timers.off);
  const timersSwitch: HTMLElement = h('button', {
    class: `pa-switch ${timersOn(settings()) ? 'is-on' : ''}`, type: 'button', role: 'switch', 'aria-checked': String(timersOn(settings())),
    'aria-label': MATH_PARENT.timers.label, 'data-testid': 'setting-timers',
    onclick: () => {
      const on = !timersOn(settings());
      setSetting({ timers: on });
      timersSwitch.classList.toggle('is-on', on);
      timersSwitch.setAttribute('aria-checked', String(on));
      timersState.textContent = on ? MATH_PARENT.timers.on : MATH_PARENT.timers.off;
    },
  }, h('span', { class: 'pa-switch-knob', 'aria-hidden': 'true' }));

  const timersPanel = h('section', { class: 'pa-panel', 'data-testid': 'timers-panel' },
    h('h2', { class: 'pa-h2' }, MATH_PARENT.timers.title),
    h('div', { class: 'pa-setting-row' },
      h('div', { class: 'pa-grow' }, h('strong', null, MATH_PARENT.timers.label), h('p', { class: 'pa-hint', 'data-testid': 'setting-timers-help' }, MATH_PARENT.timers.help)),
      h('div', { class: 'pa-switchwrap' }, timersSwitch, timersState)),
  );

  // ───── backup ─────
  const fileInput = h('input', {
    type: 'file', accept: 'application/json,.json', class: 'pa-hidden', 'data-testid': 'restore-input',
    onchange: () => { const f = fileInput.files?.[0]; if (f) void restore(f); },
  }) as HTMLInputElement;

  const doExport = async () => {
    try {
      await ctx.store.flush();
      const blob = await exportBackup(await getDb(), ctx.store.get());
      // the extension is a technical detail, not a user-visible string; the name is never displayed
      const name = `${T.settings.exportFileName(dayKey(ctx.now()))}.json`;
      downloadBlob(blob, name);
      say('ok', T.settings.exportDone);
    } catch {
      say('error', T.settings.exportFail);
    }
  };

  const restore = async (file: File) => {
    const ok = await confirmDialog(el, { title: T.settings.restoreConfirmTitle, body: T.settings.restoreConfirmBody, confirmLabel: T.settings.restoreConfirmOk, danger: true });
    fileInput.value = '';
    if (!ok) return;
    try {
      const next = await importBackup(await getDb(), file);
      await replaceState(ctx, next);
      if (alive) say('ok', T.settings.restoreDone);
      ctx.toast(T.settings.restoreDone);
    } catch (e) {
      if (alive) say('error', e instanceof BackupError ? (T.settings.restoreErrors[e.code] ?? T.settings.restoreFail) : T.settings.restoreFail);
    }
  };

  const backupPanel = h('section', { class: 'pa-panel' },
    h('h2', { class: 'pa-h2' }, T.settings.backupTitle),
    h('p', { class: 'pa-hint' }, T.settings.backupHelp),
    h('div', { class: 'pa-row pa-row-wrap' },
      h('button', { class: 'pa-btn pa-btn-primary', type: 'button', 'data-testid': 'backup-export', onclick: () => void doExport() }, '💾 ', T.settings.export),
      h('button', { class: 'pa-btn', type: 'button', 'data-testid': 'backup-restore', onclick: () => fileInput.click() }, '📂 ', T.settings.restore),
      fileInput),
  );

  // ───── reset (double confirm) ─────
  const doReset = async () => {
    if (!(await confirmDialog(el, { title: T.settings.reset1Title, body: T.settings.reset1Body, confirmLabel: T.settings.reset1Ok, danger: true }))) return;
    if (!(await confirmDialog(el, { title: T.settings.reset2Title, body: T.settings.reset2Body, confirmLabel: T.settings.reset2Ok, danger: true }))) return;
    try {
      const old = ctx.store.get();
      const db = await getDb();
      await Promise.all(old.parentLists.flatMap((l) => audioIdsOf(l.items)).map((a) => deleteAudio(db, a).catch(() => undefined)));
      const now = ctx.now();
      const fresh = createInitialState(now, generateIsland(now % 2_147_483_647));
      await replaceState(ctx, fresh);
      ctx.toast(T.settings.resetDone);
      void ctx.router.go('onboarding');
    } catch {
      if (alive) say('error', T.settings.resetFail);
    }
  };

  const resetPanel = h('section', { class: 'pa-panel' },
    h('h2', { class: 'pa-h2' }, T.settings.resetTitle),
    h('p', { class: 'pa-hint' }, T.settings.resetHelp),
    h('button', { class: 'pa-btn pa-btn-danger', type: 'button', 'data-testid': 'reset-btn', onclick: () => void doReset() }, T.settings.resetBtn),
    h('p', { class: 'pa-hint pa-foot' }, T.settings.storageInfo),
  );

  el.append(
    topBar(T.settings.title, T.common.backToParents, () => void ctx.router.go('parent-home')),
    h('main', { class: 'pa-main' }, soundPanel, timersPanel, backupPanel, status, resetPanel),
  );
});
