/**
 * גשר המשפטים: the citadel station bridge (spelling-advanced-gameplay §3.1; plan 2026-12-23 §C, task U-BRIDGE).
 *
 * Fiction: a lava river in a tall cave and a bridge of word blocks. Each correct block slides into its slot and the
 * avatar walks onto it; a wrong block falls into the lava with a plop and blows out a lantern (the block comes back, nothing is lost).
 * A run is 3 sentences (3 bridges, core buildBridge). The sentence is read aloud.
 *
 *  - stone: tap the shuffled word blocks in sentence order (prefixes already glued).
 *  - iron: 1–2 blocks come bare. Tap the bare block at its turn, stack its prefix from the chip shelf (ו ה ב כ ל מ ש),
 *    press "הדביקו". A ה tapped after ב / כ / ל falls off (no lantern: that is the rule, shown); any other letter that
 *    cannot start the prefix falls into the lava and costs a lantern.
 *  - diamond: the prefixed words (1–3) are typed in full on the in-game keyboard (env.keyboard); the rest are blocks.
 *
 * No focusable input anywhere. All strings come from src/i18n/citadel/bridge.ts. Real taps are `data-testid`s:
 *   bridge-hear · bridge-block-<i> · bridge-slot-<i> · bridge-chip-<letter> · bridge-glue · bridge-bench · key-<letter>.
 * Decision: StationUi.onText(value) carries the whole typed buffer; the host resets its buffer when keyboard(true) is called.
 */
import type { AppCtx } from '../../../app/contracts';
import { citadelPool } from '../../../core/citadel';
import { BRIDGE, buildBridge } from '../../../core/citadel/bridge';
import { createRng } from '../../../core/rng';
import type { BridgePuzzle, CitadelTier, ContentItem, SentenceItem } from '../../../core/types';
import { CITADEL_BRIDGE as T } from '../../../i18n/citadel/bridge';
import { h, prefersReducedMotion } from '../../dom';
import { burstFrom, PARTICLE_PALETTES } from '../../components/feedback';
import type { StationFactory, StationTap, StationUi } from './station-api';
import './bridge.css';

/** Prefix letters after which a ה is swallowed by the preposition (בַּ / כַּ / לַ + הַ → one letter). */
const SWALLOWS_HE = 'בכל';
const LAVA_PALETTE = ['#ff7a1a', '#ffb02e', '#d63a10', '#ffd24a'] as const;
const PLOP_MS = 520;
const FALL_MS = 700;
const CROSS_MS = 1100;

const isSentence = (c: ContentItem): c is SentenceItem => c.kind === 'sentence';

/** A word as typed: without sentence punctuation (the keyboard has none). The geresh stays. */
export function typedForm(word: string): string {
  return word.replace(/[.,!?;:"()…״]/g, '');
}

/** The full word a block stands for (a bare block is its prefixes + stem). */
export function blockWord(b: BridgePuzzle['blocks'][number]): string {
  return b.bare ? b.bare.prefixes + b.bare.stem : b.text;
}

/**
 * The run's bridges for this tier and seed (deterministic). Sentences the child has answered come first, weakest and
 * most overdue first (core citadelPool); if there are fewer than a run needs, the other bank sentences fill in so a
 * run is never empty.
 */
export function planBridge(ctx: AppCtx, tier: CitadelTier, seed: number): BridgePuzzle[] {
  const cit = ctx.content.citadel();
  const all = [...ctx.content.all(), ...cit.items].filter(isSentence).filter((s) => s.source !== 'parent');
  const pool = citadelPool(ctx.store.get(), all, ctx.now()).filter(isSentence);
  const ids = new Set(pool.map((s) => s.id));
  const sentences = pool.length >= BRIDGE.sentences ? pool : [...pool, ...all.filter((s) => !ids.has(s.id))];
  return buildBridge(sentences, cit.prefixSplits, tier, createRng(seed));
}

export const createBridgeStation: StationFactory = (env): StationUi => {
  const { ctx, stage, tier } = env;
  const puzzles = planBridge(ctx, tier, env.seed);
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const later = (fn: () => void, ms: number): void => {
    const t = setTimeout(() => { timers.delete(t); fn(); }, ms);
    timers.add(t);
  };
  const sfx = (name: Parameters<AppCtx['audio']['sfx']>[0]): void => ctx.audio.sfx(name);

  // run state
  let bi = -1;
  let built = 0;
  let done = false;
  let locked = false;
  // state of the current bridge
  let puzzle: BridgePuzzle = puzzles[0] ?? { sentenceId: '', words: [], blocks: [], chips: [], typed: [] };
  let item: ContentItem | undefined;
  let pos = 0;
  const placed = new Set<number>();
  const falling = new Set<number>();
  let glue: { block: number; stack: string } | null = null;
  let typedBuf: string | null = null;
  let judged: string | null = null;
  let mistakes = 0;
  let missRecorded = false;

  // DOM of the current bridge
  let root: HTMLElement;
  let progressEl: HTMLElement;
  let promptEl: HTMLElement;
  let feedbackEl: HTMLElement;
  let benchEl: HTMLElement;
  let stackEl: HTMLElement;
  let stemEl: HTMLElement;
  let glueBtn: HTMLButtonElement;
  let slots: HTMLElement[] = [];
  let stands: HTMLElement[] = [];
  let blockEls: HTMLButtonElement[] = [];
  let chipEls = new Map<string, HTMLButtonElement>();
  let avatar: HTMLElement;

  const typedSet = (): Set<number> => new Set(puzzle.typed);
  const expectedWord = (): string => puzzle.words[pos] ?? '';
  const isTypedTurn = (): boolean => !done && pos < puzzle.words.length && typedBuf !== null;
  const basePrompt = (): string => (tier === 'iron' ? T.promptIron : tier === 'diamond' ? T.promptDiamond : T.prompt);

  function say(text: string, kind: 'good' | 'bad' | 'info' = 'info'): void {
    feedbackEl.textContent = text;
    feedbackEl.dataset.kind = kind;
  }

  function speak(): void {
    if (!item) return;
    try {
      void Promise.resolve(ctx.tts.sayItem(item)).catch(() => undefined);
    } catch {
      /* no voice: the hint line carries the text */
    }
  }

  // ───────────── scene ─────────────

  function mount(index: number): void {
    bi = index;
    puzzle = puzzles[index] as BridgePuzzle;
    item = ctx.content.get(puzzle.sentenceId);
    pos = 0;
    placed.clear();
    falling.clear();
    glue = null;
    typedBuf = null;
    judged = null;
    mistakes = 0;
    missRecorded = false;
    locked = false;

    progressEl = h('div', { class: 'ct-bridge-progress', testid: 'bridge-progress' }, T.bridgeOf(index + 1, puzzles.length));
    const hear = h('button', {
      type: 'button', class: 'ct-bridge-hear', testid: 'bridge-hear', tabindex: '-1', 'aria-label': T.hearLabel,
      onclick: () => { sfx('tap'); speak(); },
    }, h('span', { class: 'ct-bridge-hear-ico', 'aria-hidden': 'true' }, '🔊'), h('span', null, T.hear));
    promptEl = h('div', { class: 'ct-bridge-prompt', testid: 'bridge-prompt' }, basePrompt());
    feedbackEl = h('div', { class: 'ct-bridge-feedback', testid: 'bridge-feedback', role: 'status', 'aria-live': 'polite' });

    // the bridge: bank · one slot per word · far bank
    const typed = typedSet();
    avatar = h('div', { class: 'ct-bridge-avatar', testid: 'bridge-avatar', 'aria-hidden': 'true' },
      h('i', { class: 'ct-av-head' }), h('i', { class: 'ct-av-body' }), h('i', { class: 'ct-av-legs' }));
    stands = [];
    slots = [];
    const cells = puzzle.words.map((_, i) => {
      const slot = h('div', { class: ['ct-bridge-slot', typed.has(i) && 'is-typed'], testid: `bridge-slot-${i}` });
      const stand = h('div', { class: 'ct-bridge-stand' });
      slots.push(slot);
      stands.push(stand);
      return h('div', { class: 'ct-bridge-cell' }, stand, slot);
    });
    const standStart = h('div', { class: 'ct-bridge-stand' });
    const standEnd = h('div', { class: 'ct-bridge-stand' });
    stands = [standStart, ...stands, standEnd];
    const scene = h('div', { class: 'ct-bridge-scene', testid: 'bridge-scene' },
      h('div', { class: 'ct-bridge-cave', testid: 'bridge-cave', 'aria-hidden': 'true' }),
      h('div', { class: 'ct-bridge-lava', testid: 'bridge-lava', 'aria-hidden': 'true' }),
      h('div', { class: 'ct-bridge-bank is-start', testid: 'bridge-bank-start' }, standStart),
      cells,
      h('div', { class: 'ct-bridge-bank is-end', testid: 'bridge-bank-end' }, standEnd));

    // iron: the glue bench and the chip shelf
    stackEl = h('span', { class: 'ct-bridge-stack', testid: 'bridge-stack' });
    stemEl = h('span', { class: 'ct-bridge-stem', testid: 'bridge-stem' });
    glueBtn = h('button', {
      type: 'button', class: 'ct-bridge-glue', testid: 'bridge-glue', tabindex: '-1', 'aria-label': T.glueLabel,
      onclick: () => tapGlue(),
    }, T.glue);
    benchEl = h('div', { class: 'ct-bridge-bench', testid: 'bridge-bench' },
      h('div', { class: 'ct-bridge-bench-word' }, stackEl, stemEl), glueBtn);
    benchEl.hidden = true;
    chipEls = new Map();
    const shelf = h('div', { class: 'ct-bridge-shelf', testid: 'bridge-shelf', role: 'group', 'aria-label': T.chipsLabel },
      puzzle.chips.map((letter) => {
        const b = h('button', {
          type: 'button', class: 'ct-bridge-chip', testid: `bridge-chip-${letter}`, tabindex: '-1',
          onclick: () => tapChip(letter),
        }, letter);
        chipEls.set(letter, b);
        return b;
      }));
    shelf.hidden = puzzle.chips.length === 0;

    blockEls = puzzle.blocks.map((b, i) => h('button', {
      type: 'button', class: ['ct-bridge-block', b.bare && 'is-bare'], testid: `bridge-block-${i}`, tabindex: '-1',
      onclick: () => tapBlock(i),
    }, b.bare ? h('span', { class: 'ct-bridge-ghost', 'aria-hidden': 'true' }, T.ghost) : null, b.text));
    const pool = h('div', { class: 'ct-bridge-pool', testid: 'bridge-pool' }, blockEls);

    const hint = tier === 'diamond' && !ctx.tts.available()
      ? h('div', { class: 'ct-bridge-hint', testid: 'bridge-hint' }, `${T.noVoice} ${puzzle.words.join(' ')}`)
      : null;
    root = h('div', { class: ['ct-bridge', `ct-bridge-${tier}`], testid: 'ct-bridge' },
      h('div', { class: 'ct-bridge-head' }, progressEl, hear), promptEl, hint, scene, feedbackEl, benchEl, shelf, pool);
    stage.replaceChildren(root);
    startTurn();
    refresh();
    speak();
  }

  /** Slot / pool / bench / chips from the state. The DOM stays; only classes and text change. */
  function refresh(): void {
    const typed = typedSet();
    slots.forEach((slot, i) => {
      const filled = i < pos;
      slot.classList.toggle('is-placed', filled);
      slot.classList.toggle('is-next', i === pos && !locked);
      if (filled) slot.textContent = puzzle.words[i] as string;
      else if (i === pos && typedBuf !== null) slot.textContent = typedBuf;
      else slot.textContent = typed.has(i) ? '✎' : '';
    });
    const typedTurn = isTypedTurn();
    const busy = done || locked || glue !== null || typedTurn;
    blockEls.forEach((el, i) => {
      el.hidden = placed.has(i) || glue?.block === i;
      el.disabled = busy || falling.has(i);
      el.classList.toggle('is-plop', falling.has(i));
    });
    const gluing = glue !== null;
    benchEl.hidden = !gluing;
    if (glue) {
      const b = puzzle.blocks[glue.block] as BridgePuzzle['blocks'][number];
      stemEl.textContent = b.bare?.stem ?? b.text;
      stackEl.replaceChildren(...[...glue.stack].map((c) => h('span', { class: 'ct-bridge-prefix' }, c)));
      glueBtn.disabled = glue.stack.length === 0;
    }
    for (const chip of chipEls.values()) chip.disabled = !gluing || done || locked;
    promptEl.textContent = typedTurn ? T.promptTyped : gluing ? T.promptGlue : basePrompt();
    placeAvatar();
  }

  /** The hero walks from the stand it was on to the new one (FLIP: the old offset in --walk-x/y, animated to 0). */
  function placeAvatar(): void {
    const at = locked && pos >= puzzle.words.length ? stands.length - 1 : pos;
    const stand = stands[at];
    if (!stand || avatar.parentElement === stand) return;
    const from = avatar.isConnected ? avatar.getBoundingClientRect() : null;
    stand.appendChild(avatar);
    avatar.classList.remove('is-hop', 'is-walk');
    void avatar.offsetWidth;
    if (from) {
      const to = avatar.getBoundingClientRect();
      avatar.style.setProperty('--walk-x', `${Math.round(from.left - to.left)}px`);
      avatar.style.setProperty('--walk-y', `${Math.round(from.top - to.top)}px`);
      avatar.classList.add('is-walk');
    } else {
      avatar.classList.add('is-hop');
    }
  }

  function startTurn(): void {
    if (pos < puzzle.words.length && typedSet().has(pos)) {
      typedBuf = '';
      judged = null;
      env.keyboard(true);
    } else {
      typedBuf = null;
      env.keyboard(false);
    }
  }

  // ───────────── effects ─────────────

  function burst(el: Element | null | undefined, palette: readonly string[], count = 14): void {
    if (!el || done || prefersReducedMotion()) return;
    void burstFrom(root, el, { count, palette: [...palette], spread: 90 });
  }

  function shake(el: HTMLElement | undefined): void {
    if (!el) return;
    el.classList.remove('is-shake');
    void el.offsetWidth;
    el.classList.add('is-shake');
    later(() => el.classList.remove('is-shake'), 450);
  }

  /** The block falls into the lava (plop), comes back, and the mistake is counted. */
  function plop(el: HTMLElement | undefined, index?: number): void {
    sfx('lava-plop');
    burst(el, LAVA_PALETTE, 12);
    if (index !== undefined) {
      falling.add(index);
      refresh();
      later(() => { falling.delete(index); if (!done) refresh(); }, PLOP_MS);
    } else if (el) {
      el.classList.remove('is-plop');
      void el.offsetWidth;
      el.classList.add('is-plop');
      later(() => el.classList.remove('is-plop'), PLOP_MS);
    }
  }

  /** One mistake: a lantern goes out. In iron and diamond the sentence is also a miss for the item (spelling). */
  function mistake(): void {
    mistakes += 1;
    if (tier !== 'stone' && !missRecorded && item) {
      missRecorded = true;
      env.record(item, 'wrong');
    }
    const left = env.loseLantern();
    if (left <= 0) {
      done = true;
      env.keyboard(false);
      refresh();
    }
  }

  // ───────────── the handlers (real taps and the test bridge go through these) ─────────────

  function place(): void {
    const el = slots[pos];
    pos += 1;
    glue = null;
    typedBuf = null;
    sfx('bridge-block');
    if (el) {
      el.classList.remove('is-land');
      void el.offsetWidth;
      el.classList.add('is-land');
      burst(el, PARTICLE_PALETTES.stone, 10);
    }
    say(T.placed, 'good');
    if (pos >= puzzle.words.length) {
      env.keyboard(false);
      completeBridge();
      return;
    }
    startTurn();
    refresh();
  }

  function completeBridge(): void {
    built += 1;
    if (mistakes === 0 && item) env.record(item, 'produced');
    locked = true;
    sfx('level-up');
    say(bi + 1 >= puzzles.length ? T.allDone : T.bridgeDone, 'good');
    root.classList.add('is-crossed');
    refresh();
    later(() => {
      if (done) return;
      if (bi + 1 >= puzzles.length) {
        done = true;
        env.finish({ completed: true, correctWords: built });
      } else {
        mount(bi + 1);
      }
    }, CROSS_MS);
  }

  function tapBlock(i: number): void {
    const b = puzzle.blocks[i];
    if (!b || done || locked || glue || isTypedTurn() || placed.has(i) || falling.has(i)) return;
    const el = blockEls[i];
    if (blockWord(b) !== expectedWord()) {
      say(T.wrongBlock, 'bad');
      plop(el, i);
      mistake();
      return;
    }
    if (b.bare) {
      glue = { block: i, stack: '' };
      sfx('tap');
      say(T.promptGlue, 'info');
      refresh();
      return;
    }
    placed.add(i);
    place();
  }

  function tapChip(letter: string): void {
    if (!glue || done || locked) return;
    const b = puzzle.blocks[glue.block] as BridgePuzzle['blocks'][number];
    const want = b.bare?.prefixes ?? '';
    const stack = glue.stack;
    const chip = chipEls.get(letter);
    if (want.startsWith(stack + letter)) {
      glue.stack = stack + letter;
      sfx('tap');
      say('', 'info');
      refresh();
      return;
    }
    const last = stack.slice(-1);
    if (letter === 'ה' && stack.length > 0 && SWALLOWS_HE.includes(last)) {
      // the rule, shown: the ה drops off the stack and nothing is lost
      sfx('tile-flip');
      say(T.heFalls(last), 'info');
      const drop = h('span', { class: 'ct-bridge-fallen', 'aria-hidden': 'true' }, 'ה');
      benchEl.appendChild(drop);
      later(() => drop.remove(), FALL_MS);
      return;
    }
    say(T.wrongPrefix, 'bad');
    plop(chip);
    mistake();
  }

  function tapGlue(): void {
    if (!glue || done || locked) return;
    const b = puzzle.blocks[glue.block] as BridgePuzzle['blocks'][number];
    if (glue.stack.length === 0) return;
    if (glue.stack === (b.bare?.prefixes ?? '')) {
      placed.add(glue.block);
      place();
      return;
    }
    say(T.glueMore, 'bad');
    shake(benchEl);
    sfx('lava-plop');
    mistake();
  }

  function onText(value: string): void {
    if (typedBuf === null || done || locked) return;
    const v = value.replace(/\s/g, '');
    typedBuf = v;
    const want = typedForm(expectedWord());
    const slot = slots[pos];
    if (v.length < want.length) {
      judged = null;
      refresh();
      return;
    }
    if (v === want) {
      place();
      return;
    }
    refresh();
    if (judged === v) return;
    judged = v;
    say(T.wrongTyped, 'bad');
    shake(slot);
    sfx('lava-plop');
    mistake();
  }

  // ───────────── the test bridge ─────────────

  function solution(): StationTap[] {
    if (done || locked || pos >= puzzle.words.length) return [];
    if (isTypedTurn()) {
      const want = [...typedForm(expectedWord())];
      const buf = typedBuf ?? '';
      const ok = typedForm(expectedWord()).startsWith(buf);
      const taps: StationTap[] = ok ? [] : [...buf].map(() => ({ testid: 'key-backspace' }));
      return [...taps, ...want.slice(ok ? buf.length : 0).map((c) => ({ testid: `key-${c}` }))];
    }
    const chipsFor = (b: BridgePuzzle['blocks'][number], from: number): StationTap[] =>
      [...(b.bare?.prefixes ?? '')].slice(from).map((c) => ({ testid: `bridge-chip-${c}` }));
    if (glue) {
      const b = puzzle.blocks[glue.block] as BridgePuzzle['blocks'][number];
      return [...chipsFor(b, glue.stack.length), { testid: 'bridge-glue' }];
    }
    const i = puzzle.blocks.findIndex((b, k) => !placed.has(k) && blockWord(b) === expectedWord());
    if (i < 0) return [];
    const b = puzzle.blocks[i] as BridgePuzzle['blocks'][number];
    return [{ testid: `bridge-block-${i}` }, ...(b.bare ? [...chipsFor(b, 0), { testid: 'bridge-glue' }] : [])];
  }

  function wrongTap(): StationTap | null {
    if (done || locked || pos >= puzzle.words.length || isTypedTurn()) return null;
    if (glue) {
      const b = puzzle.blocks[glue.block] as BridgePuzzle['blocks'][number];
      const want = b.bare?.prefixes ?? '';
      const bad = puzzle.chips.find((c) => !want.startsWith(glue!.stack + c) && !(c === 'ה' && SWALLOWS_HE.includes(glue!.stack.slice(-1))));
      return bad ? { testid: `bridge-chip-${bad}` } : null;
    }
    const i = puzzle.blocks.findIndex((b, k) => !placed.has(k) && !falling.has(k) && blockWord(b) !== expectedWord());
    return i < 0 ? null : { testid: `bridge-block-${i}` };
  }

  function perform(t: StationTap): void {
    const id = t.testid;
    if (id.startsWith('bridge-block-')) tapBlock(Number(id.slice('bridge-block-'.length)));
    else if (id.startsWith('bridge-chip-')) tapChip(id.slice('bridge-chip-'.length));
    else if (id === 'bridge-glue') tapGlue();
    else if (id === 'key-backspace') onText((typedBuf ?? '').slice(0, -1));
    else if (id.startsWith('key-')) onText((typedBuf ?? '') + id.slice('key-'.length));
  }

  // ───────────── start ─────────────

  if (puzzles.length === 0) {
    done = true;
    stage.replaceChildren(h('div', { class: 'ct-bridge ct-bridge-empty', testid: 'ct-bridge' }, T.empty));
    later(() => env.finish({ completed: false, correctWords: 0 }), 0);
  } else {
    mount(0);
  }

  return {
    onText,
    autoAnswer(correct) {
      if (done || locked || puzzles.length === 0) return;
      if (correct) {
        // one step: the next word, through the same handlers as the real taps
        for (const t of solution()) perform(t);
        return;
      }
      const bad = wrongTap();
      if (bad) perform(bad);
      else if (isTypedTurn()) {
        const want = typedForm(expectedWord());
        // a wrong word of full length that differs from the one already judged (a repeat is not punished twice)
        const pick = ['ת', 'א', 'ב'].find((c) => c !== want[0] && c + want.slice(1) !== judged) as string;
        onText(pick + want.slice(1));
      } else mistake();
    },
    solution,
    wrongTap,
    dispose() {
      done = true;
      for (const t of timers) clearTimeout(t);
      timers.clear();
      try { ctx.tts.cancel(); } catch { /* nothing speaking */ }
      env.keyboard(false);
      stage.replaceChildren();
    },
  };
};
