/** parent-list-edit: edit one list: items, pronunciation recordings, activation. */
import type { ContentItem, ParentList } from '../../../core/types';
import { HE_PARENT as T } from '../../../i18n/he-parent';
import { parseParentText } from '../../../content/parse';
import { getDb } from '../../../app/db-handle';
import { deleteAudio, putAudio } from '../../../data/audio-store';
import { pruneNightNow } from '../../flow';
import { adoptItems, audioIdsOf, cleanTitle, recordingKey, reparseItem } from './list-logic';
import { clear, confirmDialog, h, notice, parentScreen, rejectedNotice, topBar } from './parent-dom';
import { createRecorder, recordingSupported, type Recorder, type RecorderError } from './recorder';

const MAX_RECORD_MS = 20_000;
const MIN_RECORD_MS = 400;

export const listEditScreen = parentScreen(({ el, ctx, params, onCleanup }) => {
  const listId = params.listId ?? '';
  let alive = true;
  let openPanel: { itemId: string; dispose: () => void } | null = null;
  let editingId: string | null = null;
  /** Items whose last edit was converted from nikud with an uncertain rule: show the spelling note. */
  const reviewIds = new Set<string>();
  onCleanup(() => { alive = false; openPanel?.dispose(); });

  const getList = (): ParentList | undefined => ctx.store.get().parentLists.find((l) => l.id === listId);
  const mutate = (fn: (l: ParentList) => void) => {
    ctx.store.update((s) => { const l = s.parentLists.find((x) => x.id === listId); if (l) fn(l); });
    ctx.content.refreshParentItems(ctx.store.get());
    pruneNightNow(ctx); // toggle, item delete or edit may drop an item that is tonight's mob
  };

  const back = () => void ctx.router.go('parent-lists');
  el.append(topBar(T.listEdit.title, T.lists.title, back));

  if (!getList()) {
    el.append(h('main', { class: 'pa-main' }, notice('error', T.listEdit.notFound, 'list-missing')));
    return;
  }

  const head = h('section', { class: 'pa-panel', 'data-testid': 'edit-head' });
  const itemsHost = h('section', { class: 'pa-panel', 'data-testid': 'items-host' });
  const addHost = h('section', { class: 'pa-panel', 'data-testid': 'edit-add' });
  const dangerHost = h('section', { class: 'pa-panel' });
  el.append(h('main', { class: 'pa-main' }, head, itemsHost, addHost, dangerHost));

  // ───── header: rename + activation ─────
  const renderHead = () => {
    const list = getList();
    if (!list) return;
    clear(head);
    const input = h('input', {
      class: 'pa-input', type: 'text', id: 'pa-rename', value: list.title, maxlength: 60, 'data-testid': 'rename-input',
      onchange: (e: Event) => {
        const v = cleanTitle((e.target as HTMLInputElement).value, list.title);
        mutate((l) => { l.title = v; });
        (e.target as HTMLInputElement).value = v;
        ctx.toast(T.listEdit.saved);
      },
    });
    head.append(
      h('label', { class: 'pa-label', for: 'pa-rename' }, T.listEdit.renameLabel), input,
      h('button', {
        class: `pa-switch ${list.active ? 'is-on' : ''}`, type: 'button', role: 'switch', 'aria-checked': String(list.active), 'data-testid': 'edit-toggle',
        onclick: () => { mutate((l) => { l.active = !l.active; }); renderHead(); },
      }, h('span', { class: 'pa-switch-knob', 'aria-hidden': 'true' }), h('span', null, `${T.lists.activeToggle}: ${list.active ? T.lists.active : T.lists.inactive}`)),
    );
  };

  // ───── items ─────
  const removeRecording = async (item: ContentItem) => {
    if (!item.audioId) return;
    try { await deleteAudio(await getDb(), item.audioId); } catch { /* best effort */ }
  };

  const speak = async (item: ContentItem, btn: HTMLElement) => {
    btn.setAttribute('disabled', '');
    try { await ctx.tts.sayItem(item); } catch { /* ignore */ } finally { btn.removeAttribute('disabled'); }
  };

  const deleteItem = async (item: ContentItem) => {
    await removeRecording(item);
    if (openPanel?.itemId === item.id) { openPanel.dispose(); openPanel = null; }
    mutate((l) => { l.items = l.items.filter((i) => i.id !== item.id); });
    ctx.toast(T.listEdit.deleted);
    if (alive) renderItems();
  };

  const editForm = (item: ContentItem) => {
    const msg = h('div', { 'data-testid': 'edit-msg' });
    const input = h('input', { class: 'pa-input pa-input-inline', type: 'text', value: item.speak ?? item.text, 'data-testid': 'item-edit-input', 'aria-label': T.listEdit.editItem }) as HTMLInputElement;
    const save = async () => {
      const r = reparseItem(parseParentText, listId, item, input.value);
      if (!r.item) { clear(msg); msg.append(notice('error', T.listEdit.editRejected, 'edit-rejected')); return; }
      if (r.textChanged && item.audioId) { await removeRecording(item); ctx.toast(T.listEdit.recordingChangedWarn); }
      mutate((l) => { l.items = l.items.map((i) => (i.id === item.id ? r.item! : i)); });
      if (r.review) reviewIds.add(item.id); else reviewIds.delete(item.id);
      editingId = null;
      if (alive) renderItems();
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') void save(); });
    return h('div', { class: 'pa-item-edit' }, input, msg,
      h('div', { class: 'pa-row pa-row-end' },
        h('button', { class: 'pa-btn', type: 'button', 'data-testid': 'item-edit-cancel', onclick: () => { editingId = null; renderItems(); } }, T.listEdit.cancelEdit),
        h('button', { class: 'pa-btn pa-btn-primary', type: 'button', 'data-testid': 'item-edit-save', onclick: () => void save() }, T.listEdit.saveEdit)));
  };

  const itemRow = (item: ContentItem) => {
    const iconBtn = (icon: string, label: string, testid: string, onClick: (b: HTMLElement) => void) => {
      const b: HTMLElement = h('button', { class: 'pa-iconbtn', type: 'button', 'data-testid': testid, 'aria-label': label, onclick: () => onClick(b) },
        h('span', { class: 'pa-iconbtn-icon', 'aria-hidden': 'true' }, icon), h('span', { class: 'pa-iconbtn-label' }, label));
      return b;
    };
    const panelHost = h('div', { class: 'pa-rec-host' });
    const li = h('li', { class: 'pa-item', 'data-testid': `item-${item.id}` },
      h('div', { class: 'pa-item-main' },
        h('span', { class: 'pa-item-text', 'data-testid': 'item-text' }, item.text),
        h('span', { class: `pa-tag ${item.kind === 'sentence' ? 'is-sentence' : ''}` }, item.kind === 'sentence' ? T.common.kindSentence : T.common.kindWord),
        item.audioId && h('span', { class: 'pa-tag is-rec', 'data-testid': 'item-has-rec' }, '🎙 ', T.listEdit.hasRecording),
      ),
      editingId === item.id
        ? editForm(item)
        : h('div', { class: 'pa-item-actions' },
          iconBtn('🔊', T.listEdit.hear, 'item-hear', (b) => void speak(item, b)),
          iconBtn('🎤', T.listEdit.record, 'item-record', () => toggleRecordPanel(item, panelHost)),
          iconBtn('✏️', T.common.edit, 'item-edit', () => { editingId = item.id; renderItems(); }),
          iconBtn('🗑', T.common.delete, 'item-delete', () => void deleteItem(item)),
        ),
      reviewIds.has(item.id)
        ? h('div', { class: 'pa-notice', 'data-testid': 'item-review' }, h('strong', null, T.lists.reviewSpellingTitle), ' ', item.text)
        : null,
      panelHost,
    );
    return li;
  };

  const renderItems = () => {
    const list = getList();
    if (!list) return;
    openPanel?.dispose();
    openPanel = null;
    clear(itemsHost);
    itemsHost.append(h('h2', { class: 'pa-h2' }, T.listEdit.itemsTitle(list.items.length)));
    if (list.items.length === 0) { itemsHost.append(h('p', { class: 'pa-empty' }, T.listEdit.noItems)); return; }
    itemsHost.append(h('ul', { class: 'pa-items' }, ...list.items.map(itemRow)));
  };

  // ───── recording panel ─────
  const toggleRecordPanel = (item: ContentItem, host: HTMLElement) => {
    if (openPanel && openPanel.itemId === item.id) {
      openPanel.dispose();
      openPanel = null;
      clear(host);
      return;
    }
    openPanel?.dispose();
    itemsHost.querySelectorAll('.pa-rec-host').forEach((n) => { if (n !== host) clear(n); });
    openPanel = { itemId: item.id, dispose: () => undefined };
    openPanel.dispose = mountRecordPanel(item, host);
  };

  const mountRecordPanel = (item: ContentItem, host: HTMLElement): (() => void) => {
    clear(host);
    const key = recordingKey(item);
    let recorder: Recorder | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    let autoStop: ReturnType<typeof setTimeout> | null = null;
    let url: string | null = null;
    let player: HTMLAudioElement | null = null;
    let blob: Blob | null = null;
    let startedAt = 0;

    const stopTimers = () => { if (timer) clearInterval(timer); if (autoStop) clearTimeout(autoStop); timer = autoStop = null; };
    const stopPlayer = () => { player?.pause(); player = null; };
    const dispose = () => {
      stopTimers(); stopPlayer(); recorder?.cancel(); recorder = null;
      if (url) { URL.revokeObjectURL(url); url = null; }
      blob = null;
    };

    const shell = (...kids: (Node | false | null)[]) => {
      clear(host);
      host.append(h('div', { class: 'pa-rec', 'data-testid': 'rec-panel' }, h('h3', { class: 'pa-h3' }, T.record.title), ...kids));
    };
    const errMsg = (e: RecorderError | string) =>
      e === 'denied' ? T.record.micDenied : e === 'missing' ? T.record.micMissing : e === 'unsupported' ? T.record.unsupported : T.record.failed;

    const idle = (message?: HTMLElement) => {
      dispose();
      const hasRec = !!getList()?.items.find((i) => i.id === item.id)?.audioId;
      const fresh = () => getList()?.items.find((i) => i.id === item.id) ?? item;
      shell(
        h('p', { class: 'pa-hint' }, T.record.help),
        message ?? null,
        !recordingSupported() ? notice('warn', T.record.unsupported, 'rec-unsupported') : false,
        h('div', { class: 'pa-row pa-row-wrap' },
          h('button', { class: 'pa-btn pa-btn-rec', type: 'button', 'data-testid': 'rec-start', disabled: !recordingSupported(), onclick: () => void begin() },
            h('span', { class: 'pa-dot', 'aria-hidden': 'true' }), T.record.start),
          hasRec && h('button', { class: 'pa-btn', type: 'button', 'data-testid': 'rec-play-saved', onclick: (ev: Event) => void speak(fresh(), ev.currentTarget as HTMLElement) }, '▶ ', T.record.play),
          hasRec && h('button', { class: 'pa-btn pa-btn-danger', type: 'button', 'data-testid': 'rec-delete', onclick: () => void removeSaved() }, T.record.deleteSaved),
        ),
      );
    };

    const removeSaved = async () => {
      await removeRecording(item);
      mutate((l) => { const it = l.items.find((i) => i.id === item.id); if (it) delete it.audioId; });
      ctx.toast(T.record.deleted);
      if (alive) renderItems();
    };

    const begin = async () => {
      recorder = createRecorder();
      try {
        await recorder.start();
      } catch (e) {
        recorder = null;
        idle(notice('error', errMsg(String(e)), 'rec-error'));
        return;
      }
      startedAt = Date.now();
      const clock = h('span', { class: 'pa-rec-clock', 'data-testid': 'rec-clock', dir: 'ltr' }, T.record.seconds(0));
      shell(
        h('p', { class: 'pa-rec-live', role: 'status' }, h('span', { class: 'pa-dot is-live', 'aria-hidden': 'true' }), T.record.recording, ' ', clock),
        h('div', { class: 'pa-row' },
          h('button', { class: 'pa-btn pa-btn-primary', type: 'button', 'data-testid': 'rec-stop', onclick: () => void finish() }, '⏹ ', T.record.stop),
          h('button', { class: 'pa-btn', type: 'button', 'data-testid': 'rec-cancel', onclick: () => idle() }, T.record.discard)),
      );
      timer = setInterval(() => { clock.textContent = T.record.seconds(Math.floor((Date.now() - startedAt) / 1000)); }, 250);
      autoStop = setTimeout(() => void finish(), MAX_RECORD_MS);
    };

    const finish = async () => {
      const r = recorder;
      if (!r) return;
      stopTimers();
      const elapsed = Date.now() - startedAt;
      try {
        blob = await r.stop();
      } catch (e) {
        recorder = null;
        idle(notice('error', errMsg(String(e)), 'rec-error'));
        return;
      }
      recorder = null;
      if (elapsed < MIN_RECORD_MS || !blob || blob.size === 0) { idle(notice('warn', T.record.tooShort, 'rec-short')); return; }
      review();
    };

    const review = () => {
      if (!blob) return;
      url = URL.createObjectURL(blob);
      const playBtn: HTMLElement = h('button', { class: 'pa-btn', type: 'button', 'data-testid': 'rec-play', onclick: () => {
        if (player) { stopPlayer(); playBtn.textContent = `▶ ${T.record.play}`; return; }
        player = new Audio(url!);
        playBtn.textContent = `⏹ ${T.record.stopPlay}`;
        const reset = () => { player = null; playBtn.textContent = `▶ ${T.record.play}`; };
        player.addEventListener('ended', reset);
        void player.play().catch(reset);
      } }, `▶ ${T.record.play}`);
      shell(
        h('div', { class: 'pa-row pa-row-wrap' }, playBtn),
        h('div', { class: 'pa-row pa-row-wrap' },
          h('button', { class: 'pa-btn pa-btn-primary', type: 'button', 'data-testid': 'rec-keep', onclick: () => void keep() }, T.record.keep),
          h('button', { class: 'pa-btn', type: 'button', 'data-testid': 'rec-again', onclick: () => void begin() }, T.record.again),
          h('button', { class: 'pa-btn', type: 'button', 'data-testid': 'rec-discard', onclick: () => idle() }, T.record.discard)),
      );
    };

    const keep = async () => {
      if (!blob) return;
      try {
        await putAudio(await getDb(), key, blob);
      } catch {
        idle(notice('error', T.record.failed, 'rec-error'));
        return;
      }
      mutate((l) => { const it = l.items.find((i) => i.id === item.id); if (it) it.audioId = key; });
      ctx.toast(T.record.saved);
      if (alive) { openPanel = null; renderItems(); }
    };

    idle();
    return dispose;
  };

  // ───── add more items ─────
  const renderAdd = (message?: HTMLElement) => {
    clear(addHost);
    const ta = h('textarea', { class: 'pa-textarea', rows: 4, placeholder: T.lists.textPlaceholder, 'data-testid': 'add-more-text', spellcheck: 'false', 'aria-label': T.listEdit.addMoreTitle }) as HTMLTextAreaElement;
    addHost.append(
      h('h2', { class: 'pa-h2' }, T.listEdit.addMoreTitle),
      h('p', { class: 'pa-hint' }, T.lists.textHelp),
      ta, ...(message ? [message] : []),
      h('div', { class: 'pa-row pa-row-end' },
        h('button', { class: 'pa-btn pa-btn-primary', type: 'button', 'data-testid': 'add-more-btn', onclick: () => {
          const list = getList();
          if (!list) return;
          const parsed = parseParentText(ta.value, listId);
          const { items, skippedDuplicates } = adoptItems(listId, list.items, parsed.items);
          if (items.length) mutate((l) => { l.items.push(...items); });
          const bits: HTMLElement[] = [notice(items.length ? 'ok' : 'warn', items.length ? T.listEdit.addedCount(items.length, skippedDuplicates) : T.listEdit.addedNone, 'add-more-result')];
          if (parsed.rejected.length) bits.push(rejectedNotice(parsed.rejected, 'add-more-rejected'));
          // only words that were actually added (a skipped duplicate is already in the list)
          const added = new Set(items.map((i) => i.text));
          const toCheck = (parsed.review ?? []).filter((w) => added.has(w));
          if (toCheck.length) bits.push(h('div', { class: 'pa-notice', 'data-testid': 'add-more-review' }, h('strong', null, T.lists.reviewSpellingTitle), h('ul', { class: 'pa-rejected' }, ...toCheck.map((w: string) => h('li', null, w)))));
          renderItems();
          renderAdd(h('div', null, ...bits));
        } }, T.listEdit.addMoreBtn)),
    );
  };

  // ───── delete list ─────
  const renderDanger = () => {
    clear(dangerHost);
    dangerHost.append(h('button', { class: 'pa-btn pa-btn-danger pa-btn-wide', type: 'button', 'data-testid': 'edit-delete-list', onclick: async () => {
      const list = getList();
      if (!list) return;
      const ok = await confirmDialog(el, { title: T.lists.removeTitle, body: T.lists.removeBody(list.title, list.items.length), confirmLabel: T.common.delete, danger: true });
      if (!ok) return;
      try {
        const db = await getDb();
        await Promise.all(audioIdsOf(list.items).map((a) => deleteAudio(db, a).catch(() => undefined)));
      } catch { /* best effort */ }
      ctx.store.update((s) => { s.parentLists = s.parentLists.filter((x) => x.id !== listId); });
      ctx.content.refreshParentItems(ctx.store.get());
      pruneNightNow(ctx);
      back();
    } }, T.lists.remove));
  };

  renderHead();
  renderItems();
  renderAdd();
  renderDanger();
});
