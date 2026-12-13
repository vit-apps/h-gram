/** parent-lists: all lists, plus adding a list from pasted text or from a photo. */
import type { ContentItem, ParentList } from '../../../core/types';
import { HE_PARENT as T } from '../../../i18n/he-parent';
import { parseParentText } from '../../../content/parse';
import { getDb } from '../../../app/db-handle';
import { deleteAudio } from '../../../data/audio-store';
import { audioIdsOf, cleanTitle, newListId } from './list-logic';
import { clear, confirmDialog, h, notice, parentScreen, topBar } from './parent-dom';

/** TODO(lead): move to HE_PARENT.lists.reviewSpellingTitle (i18n is not owned by hebrew-expert). */
const REVIEW_SPELLING_TITLE = 'כדאי לבדוק את האיות של:';

export const listsScreen = parentScreen(({ el, ctx, onCleanup }) => {
  // ───── draft of the "add list" form (kept across the edit/review steps) ─────
  let draftTitle = '';
  let draftText = '';
  let alive = true;
  onCleanup(() => { alive = false; });

  const listsHost = h('div', { class: 'pa-lists', 'data-testid': 'lists-host' });
  const addHost = h('div', { class: 'pa-add', 'data-testid': 'add-host' });

  // ───── existing lists ─────
  const toggleActive = (id: string, on: boolean) => {
    ctx.store.update((s) => { const l = s.parentLists.find((x) => x.id === id); if (l) l.active = on; });
    ctx.content.refreshParentItems(ctx.store.get());
    renderLists();
  };

  const removeList = async (list: ParentList) => {
    const ok = await confirmDialog(el, {
      title: T.lists.removeTitle,
      body: T.lists.removeBody(list.title, list.items.length),
      confirmLabel: T.common.delete,
      danger: true,
    });
    if (!ok) return;
    try {
      const ids = audioIdsOf(list.items);
      if (ids.length) {
        const db = await getDb();
        await Promise.all(ids.map((a) => deleteAudio(db, a).catch(() => undefined)));
      }
    } catch { /* recordings are best effort */ }
    ctx.store.update((s) => { s.parentLists = s.parentLists.filter((x) => x.id !== list.id); });
    ctx.content.refreshParentItems(ctx.store.get());
    if (alive) renderLists();
  };

  const listCard = (list: ParentList) =>
    h('li', { class: `pa-listcard ${list.active ? 'is-active' : 'is-off'}`, 'data-testid': `list-${list.id}` },
      h('div', { class: 'pa-listcard-head' },
        h('strong', { class: 'pa-listcard-title' }, list.title),
        h('span', { class: 'pa-listcard-meta' }, T.lists.items(list.items.length)),
      ),
      h('div', { class: 'pa-row pa-row-wrap' },
        h('button', {
          class: `pa-switch ${list.active ? 'is-on' : ''}`, type: 'button', role: 'switch', 'aria-checked': String(list.active),
          'data-testid': `list-toggle-${list.id}`, onclick: () => toggleActive(list.id, !list.active),
        }, h('span', { class: 'pa-switch-knob', 'aria-hidden': 'true' }), h('span', null, T.lists.activeToggle)),
        h('span', { class: 'pa-grow' }),
        h('button', { class: 'pa-btn pa-btn-primary', type: 'button', 'data-testid': `list-open-${list.id}`, onclick: () => void ctx.router.go('parent-list-edit', { listId: list.id }) }, T.lists.open),
        h('button', { class: 'pa-btn pa-btn-danger pa-btn-icon', type: 'button', 'data-testid': `list-delete-${list.id}`, 'aria-label': T.lists.remove, title: T.lists.remove, onclick: () => void removeList(list) }, '🗑'),
      ),
    );

  const renderLists = () => {
    clear(listsHost);
    const lists = ctx.store.get().parentLists;
    if (lists.length === 0) {
      listsHost.append(h('p', { class: 'pa-empty', 'data-testid': 'lists-empty' }, T.lists.empty));
      return;
    }
    listsHost.append(h('ul', { class: 'pa-listcards' }, ...lists.map(listCard)));
  };

  // ───── add form: step 1, text ─────
  const showEdit = (message?: HTMLElement) => {
    clear(addHost);
    const titleInput = h('input', {
      class: 'pa-input', type: 'text', id: 'pa-new-title', value: draftTitle, maxlength: 60,
      placeholder: T.lists.titlePlaceholder, 'data-testid': 'new-title',
      oninput: (e: Event) => { draftTitle = (e.target as HTMLInputElement).value; },
    }) as HTMLInputElement;
    const textArea = h('textarea', {
      class: 'pa-textarea', id: 'pa-new-text', rows: 7, placeholder: T.lists.textPlaceholder,
      'data-testid': 'new-text', spellcheck: 'false',
      oninput: (e: Event) => { draftText = (e.target as HTMLTextAreaElement).value; },
    }) as HTMLTextAreaElement;
    textArea.value = draftText;

    const status = h('div', { class: 'pa-ocr', 'data-testid': 'ocr-status', 'aria-live': 'polite' });
    const fileInput = h('input', {
      type: 'file', accept: 'image/*', capture: 'environment', class: 'pa-hidden', 'data-testid': 'photo-input',
      onchange: () => { const f = fileInput.files?.[0]; if (f) void runOcr(f); },
    }) as HTMLInputElement;
    const photoBtn = h('button', { class: 'pa-btn', type: 'button', 'data-testid': 'photo-btn', onclick: () => fileInput.click() }, '📷 ', T.lists.photoBtn);

    const runOcr = async (file: File) => {
      clear(status);
      const bar = h('div', { class: 'pa-progress', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0' }, h('div', { class: 'pa-progress-fill' }));
      const label = h('p', { class: 'pa-text pa-center' }, T.lists.ocrLoading);
      status.append(label, bar);
      photoBtn.setAttribute('disabled', '');
      const setPct = (raw: number) => {
        const pct = Math.max(0, Math.min(100, Math.round(raw * 100)));
        (bar.firstElementChild as HTMLElement).style.inlineSize = `${pct}%`;
        bar.setAttribute('aria-valuenow', String(pct));
        label.textContent = T.lists.ocrProgress(pct);
      };
      try {
        // Tesseract is heavy: loaded only here, only when a photo is chosen.
        const { recognizeHebrew } = await import('../../../platform/ocr');
        const text = (await recognizeHebrew(file, setPct)).trim();
        if (!alive) return;
        clear(status);
        if (!text) { status.append(notice('warn', T.lists.ocrEmpty, 'ocr-empty')); return; }
        draftText = textArea.value.trim() ? `${textArea.value.replace(/\s+$/, '')}\n${text}` : text;
        textArea.value = draftText;
        status.append(notice('ok', T.lists.ocrDone, 'ocr-done'));
      } catch {
        if (!alive) return;
        clear(status);
        status.append(notice('error', T.lists.ocrFail, 'ocr-fail'));
      } finally {
        photoBtn.removeAttribute('disabled');
        fileInput.value = '';
      }
    };

    addHost.append(
      h('section', { class: 'pa-panel' },
        h('h2', { class: 'pa-h2' }, T.lists.addTitle),
        ...(message ? [message] : []),
        h('label', { class: 'pa-label', for: 'pa-new-title' }, T.lists.titleLabel), titleInput,
        h('label', { class: 'pa-label', for: 'pa-new-text' }, T.lists.textLabel),
        h('p', { class: 'pa-hint' }, T.lists.textHelp),
        textArea,
        h('div', { class: 'pa-row pa-row-wrap' }, photoBtn, fileInput),
        h('p', { class: 'pa-hint' }, T.lists.photoHelp),
        status,
        h('div', { class: 'pa-row pa-row-end' },
          h('button', { class: 'pa-btn pa-btn-primary', type: 'button', 'data-testid': 'review-btn', onclick: () => review(textArea.value) }, T.lists.review)),
      ),
    );
  };

  // ───── add form: step 2, review parsed items ─────
  const review = (rawText: string) => {
    draftText = rawText;
    const tentativeId = newListId(ctx.store.get().parentLists, ctx.now());
    const { items, rejected, review: toCheck = [] } = parseParentText(rawText, tentativeId);
    if (items.length === 0) {
      showEdit(notice('warn', T.lists.nothingParsed, 'parse-empty'));
      return;
    }
    clear(addHost);
    addHost.append(
      h('section', { class: 'pa-panel', 'data-testid': 'review-panel' },
        h('h2', { class: 'pa-h2' }, T.lists.reviewTitle),
        h('p', { class: 'pa-text', 'data-testid': 'review-count' }, T.lists.reviewItems(items.length)),
        h('ul', { class: 'pa-chips' }, ...items.map((it: ContentItem) =>
          h('li', { class: `pa-chip-item ${it.kind === 'sentence' ? 'is-sentence' : ''}` }, it.text))),
        rejected.length > 0 && h('div', { class: 'pa-notice pa-notice-warn', 'data-testid': 'review-rejected' },
          h('strong', null, T.lists.rejectedTitle),
          h('ul', { class: 'pa-rejected' }, ...rejected.map((r: string) => h('li', null, r)))),
        toCheck.length > 0 && h('div', { class: 'pa-notice', 'data-testid': 'review-spelling' },
          h('strong', null, REVIEW_SPELLING_TITLE),
          h('ul', { class: 'pa-rejected' }, ...toCheck.map((w: string) => h('li', null, w)))),
        h('div', { class: 'pa-row pa-row-wrap pa-row-end' },
          h('button', { class: 'pa-btn', type: 'button', 'data-testid': 'review-back', onclick: () => showEdit() }, T.lists.backToEdit),
          h('button', { class: 'pa-btn pa-btn-primary', type: 'button', 'data-testid': 'review-create', onclick: () => create(tentativeId, items) }, T.lists.createList)),
      ),
    );
    addHost.scrollIntoView?.({ block: 'nearest' });
  };

  const create = (id: string, items: ContentItem[]) => {
    const title = cleanTitle(draftTitle, T.lists.defaultTitle);
    const list: ParentList = { id, title, createdAt: ctx.now(), active: true, items, questDone: false };
    ctx.store.update((s) => { s.parentLists.push(list); });
    ctx.content.refreshParentItems(ctx.store.get());
    ctx.toast(T.lists.created);
    draftTitle = '';
    draftText = '';
    void ctx.router.go('parent-list-edit', { listId: id });
  };

  el.append(
    topBar(T.lists.title, T.common.backToParents, () => void ctx.router.go('parent-home')),
    h('main', { class: 'pa-main' }, listsHost, addHost),
  );
  renderLists();
  showEdit();
});
