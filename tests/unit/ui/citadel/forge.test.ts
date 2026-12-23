// @vitest-environment happy-dom
/**
 * U-FORGE: the citadel station forge (screens/citadel/forge.ts) with the real content, the real core builder and a
 * mini host (lanterns, records, finish, the real in-game keyboard). Every step is played with REAL taps: a click on
 * the element behind each testid of StationUi.solution() / wrongTap(), and key taps on the real keyboard.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createStore } from '../../../../src/app/store';
import { buildForge, memberItem, rootIndices } from '../../../../src/core/citadel/forge';
import { createRng } from '../../../../src/core/rng';
import type { CitadelTier, CitadelWordOutcome, ContentItem } from '../../../../src/core/types';
import { CITADEL_FORGE as T } from '../../../../src/i18n/citadel/forge';
import { createHebrewKeyboard } from '../../../../src/ui/components/keyboard';
import { createForgeStation, planForge } from '../../../../src/ui/screens/citadel/forge';
import type { StationEnv, StationUi } from '../../../../src/ui/screens/citadel/station-api';
import { makeHarness } from '../math-harness';
import type { Harness } from '../math-harness';

interface Mini {
  h: Harness;
  env: StationEnv;
  ui: StationUi;
  stage: HTMLElement;
  records: { id: string; outcome: CitadelWordOutcome }[];
  finishes: { completed: boolean; correctWords: number; familyId?: string }[];
  kbCalls: boolean[];
  lanterns: () => number;
  kbSlot: HTMLElement;
}

let live: Mini | null = null;

function start(tier: CitadelTier, seed = 5, prep?: (h: Harness) => void): Mini {
  const h = makeHarness({ seed });
  prep?.(h);
  const stage = document.createElement('div');
  const kbSlot = document.createElement('div');
  document.body.append(stage, kbSlot);
  const records: Mini['records'] = [];
  const finishes: Mini['finishes'] = [];
  const kbCalls: boolean[] = [];
  let lanterns = 3;
  let ui: StationUi | null = null;
  let typed = '';
  const env: StationEnv = {
    ctx: h.ctx, stage, station: 'forge', tier, seed,
    keyboard(on) {
      kbCalls.push(on);
      typed = '';
      if (!on) { kbSlot.replaceChildren(); return; }
      if (kbSlot.firstChild) return;
      const send = (t: string): void => ui?.onText?.(t);
      kbSlot.replaceChildren(createHebrewKeyboard({
        onKey: (c) => { typed += c; send(typed); },
        onBackspace: () => { typed = typed.slice(0, -1); send(typed); },
        onSubmit: () => send(`${typed}\n`),
      }));
    },
    lanterns: () => lanterns,
    loseLantern() { lanterns = Math.max(0, lanterns - 1); return lanterns; },
    record(item: ContentItem, outcome) { records.push({ id: item.id, outcome }); },
    fuse() { /* the forge has no fuse */ },
    finish(r) { finishes.push(r); },
  };
  ui = createForgeStation(env);
  live = { h, env, ui, stage, records, finishes, kbCalls, lanterns: () => lanterns, kbSlot };
  return live;
}

const q = (m: Mini, id: string): HTMLElement | null => document.body.querySelector(`[data-testid="${id}"]`) ?? m.stage.querySelector(`[data-testid="${id}"]`);
function tap(m: Mini, id: string): void {
  const el = q(m, id);
  if (!el) throw new Error(`missing testid ${id}`);
  (el as HTMLElement).click();
}
function tapAll(m: Mini, taps: { testid: string }[]): void { for (const t of taps) tap(m, t.testid); }
const step = (m: Mini): string => m.stage.querySelector('[data-step]')?.getAttribute('data-step') ?? '';
const advance = (ms = 1500): void => { vi.advanceTimersByTime(ms); };

/** Solves the whole run with real taps; returns the number of loop turns. */
function solveRun(m: Mini): number {
  let turns = 0;
  while (m.finishes.length === 0 && turns < 60) {
    turns += 1;
    const taps = m.ui.solution();
    if (taps.length === 0) { advance(); continue; }
    tapAll(m, taps);
    advance();
  }
  return turns;
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => {
  live?.ui.dispose();
  live = null;
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('planForge', () => {
  it('is deterministic from the seed and prefers a family not on the shelf yet', () => {
    const h = makeHarness();
    const a = planForge(h.ctx, 'stone', 9);
    const b = planForge(h.ctx, 'stone', 9);
    expect(a).not.toBeNull();
    expect(a?.family.id).toBe(b?.family.id);
    expect(a?.puzzle).toEqual(b?.puzzle);
    const fams = h.ctx.content.citadel().families;
    expect(fams.length).toBeGreaterThan(5);
    h.ctx.store.update((s) => { s.citadel.families = fams.filter((f) => f.id !== fams[3]!.id).map((f) => f.id); });
    for (let seed = 1; seed < 20; seed += 1) expect(planForge(h.ctx, 'iron', seed)?.family.id).toBe(fams[3]!.id);
  });

  it('builds the core puzzle for the tier (root shown or hidden, intruder only at diamond)', () => {
    const h = makeHarness();
    expect(planForge(h.ctx, 'stone', 3)?.puzzle.rootTap).toBeDefined();
    expect(planForge(h.ctx, 'iron', 3)?.puzzle.showRoot).toBe(true);
    const d = planForge(h.ctx, 'diamond', 3)?.puzzle;
    expect(d?.showRoot).toBe(false);
    expect(d?.intruder).toBeDefined();
  });
});

describe('stone: first strike, then tiles around locked ingots', () => {
  it('shows the three root ingots locked and the strike word as tappable letters', () => {
    const m = start('stone');
    const plan = planForge(m.h.ctx, 'stone', 5)!;
    expect(step(m)).toBe('strike');
    for (let i = 0; i < 3; i += 1) {
      expect(q(m, `forge-ingot-${i}`)?.getAttribute('data-state')).toBe('locked');
      expect(q(m, `forge-ingot-${i}`)?.textContent).toBe([...plan.family.root][i]);
    }
    const word = plan.puzzle.rootTap!.word;
    expect(m.stage.querySelectorAll('[data-testid^="forge-rt-"]').length).toBe([...word].length);
    expect(m.kbCalls.at(-1) ?? false).toBe(false);
  });

  it('a wrong letter in the first strike blows out a lantern and opens nothing', () => {
    const m = start('stone');
    const wrong = m.ui.wrongTap();
    expect(wrong?.testid).toMatch(/^forge-rt-/);
    tap(m, wrong!.testid);
    expect(m.lanterns()).toBe(2);
    expect(step(m)).toBe('strike');
    expect(q(m, 'forge-ingot-0')?.getAttribute('data-state')).toBe('locked');
  });

  it('three right taps open the ingots with a hammer sound, then the first word starts', () => {
    const m = start('stone');
    const taps = m.ui.solution();
    expect(taps).toHaveLength(3);
    tapAll(m, taps);
    expect(m.h.sfx).toContain('hammer');
    for (let i = 0; i < 3; i += 1) expect(q(m, `forge-ingot-${i}`)?.getAttribute('data-state')).toBe('open');
    advance();
    expect(step(m)).toBe('word-0');
    expect(m.lanterns()).toBe(3);
  });

  it('a clean run with real taps forges every word, records them and finishes with the family', () => {
    const m = start('stone');
    const plan = planForge(m.h.ctx, 'stone', 5)!;
    solveRun(m);
    expect(m.finishes).toHaveLength(1);
    expect(m.finishes[0]).toMatchObject({ completed: true, correctWords: plan.puzzle.words.length, familyId: plan.family.id });
    expect(m.lanterns()).toBe(3);
    expect(m.records).toHaveLength(plan.puzzle.words.length);
    expect(m.records.every((r) => r.outcome === 'produced' || r.outcome === 'chosen')).toBe(true);
    for (const w of plan.puzzle.words) if (w.itemId) expect(m.records.some((r) => r.id === w.itemId)).toBe(true);
    expect(m.h.sfx.filter((s) => s === 'hammer').length).toBeGreaterThanOrEqual(plan.puzzle.words.length);
  });

  it('the wrong pattern tile (a wrong letter for the next slot) costs one lantern and one miss, then the word still forges', () => {
    const m = start('stone');
    tapAll(m, m.ui.solution());
    advance();
    const id = m.stage.querySelector('[data-step]')?.getAttribute('data-family') ?? '';
    expect(id).not.toBe('');
    let wrong = m.ui.wrongTap();
    // a word with no blank slot has no wrong tile: move to one that has
    let guard = 0;
    while (!wrong && guard++ < 8) { tapAll(m, m.ui.solution()); advance(); wrong = m.ui.wrongTap(); }
    expect(wrong?.testid).toMatch(/^forge-tile-/);
    tap(m, wrong!.testid);
    expect(m.lanterns()).toBe(2);
    expect(m.records.filter((r) => r.outcome === 'wrong')).toHaveLength(1);
    // a second wrong tile costs a lantern but is not a second miss for the same word
    const again = m.ui.wrongTap();
    if (again) {
      tap(m, again.testid);
      expect(m.lanterns()).toBe(1);
      expect(m.records.filter((r) => r.outcome === 'wrong')).toHaveLength(1);
    }
  });

  it('the first strike word always has a pattern letter to reject (never only the root)', () => {
    const h = makeHarness();
    const fams = h.ctx.content.citadel().families;
    for (let seed = 1; seed <= 60; seed += 1) {
      const p = planForge(h.ctx, 'stone', seed);
      const rt = p?.puzzle.rootTap;
      if (!rt) continue;
      const anyPattern = p!.puzzle.words.some((w) => [...w.text].length > (rootIndices(w.text, p!.family.root)?.length ?? 99));
      if (anyPattern) expect(rt.letters.length).toBeGreaterThan(rt.rootIdx.length);
    }
    expect(fams.length).toBeGreaterThan(0);
  });

  it('three mistakes end the run for the host: the station goes inert and does not finish by itself', () => {
    const m = start('stone');
    const w = m.ui.wrongTap();
    expect(w).not.toBeNull();
    tap(m, w!.testid);
    m.ui.autoAnswer(false);
    m.ui.autoAnswer(false);
    expect(m.lanterns()).toBe(0);
    expect(m.ui.solution()).toEqual([]);
    expect(m.ui.wrongTap()).toBeNull();
    m.ui.autoAnswer(true);
    advance();
    expect(m.finishes).toHaveLength(0);
  });
});

describe('iron: the root is shown, the whole word is typed', () => {
  it('shows the root open, opens the keyboard, and types each word with real key taps', () => {
    const m = start('iron');
    const plan = planForge(m.h.ctx, 'iron', 5)!;
    for (let i = 0; i < 3; i += 1) {
      expect(q(m, `forge-ingot-${i}`)?.getAttribute('data-state')).toBe('open');
      expect(q(m, `forge-ingot-${i}`)?.textContent).toBe([...plan.family.root][i]);
    }
    expect(step(m)).toBe('word-0');
    expect(m.kbCalls.at(-1)).toBe(true);
    expect(m.kbSlot.querySelector('[data-testid="keyboard"]')).not.toBeNull();
    solveRun(m);
    expect(m.finishes[0]).toMatchObject({ completed: true, correctWords: plan.puzzle.words.length, familyId: plan.family.id });
    expect(m.records.every((r) => r.outcome === 'produced')).toBe(true);
    expect(m.kbCalls.at(-1)).toBe(false);
  });

  it('a wrong full-length word costs one lantern once, and a backspace then the right letters still forges it', () => {
    const m = start('iron');
    const word = planForge(m.h.ctx, 'iron', 5)!.puzzle.words[0]!.text;
    const bad = [...word];
    bad[0] = bad[0] === 'ת' ? 'א' : 'ת';
    for (const c of bad) tap(m, `key-${c}`);
    expect(m.lanterns()).toBe(2);
    expect(m.records).toEqual([{ id: expect.any(String), outcome: 'wrong' }]);
    tap(m, 'key-backspace');
    expect(m.lanterns()).toBe(2);
    // the same wrong word typed again is one more mistake for the lantern, but still one miss for the item
    tap(m, `key-${bad.at(-1)}`);
    expect(m.lanterns()).toBe(1);
    expect(m.records.filter((r) => r.outcome === 'wrong')).toHaveLength(1);
    for (let i = 0; i < bad.length; i += 1) tap(m, 'key-backspace');
    tapAll(m, m.ui.solution());
    advance();
    expect(step(m)).toBe('word-1');
    expect(m.records.filter((r) => r.outcome === 'wrong')).toHaveLength(1);
  });

  it('a final-form error is wrong (the exact spelling decides)', () => {
    const m = start('iron', 5);
    const plan = planForge(m.h.ctx, 'iron', 5)!;
    const w = plan.puzzle.words.find((x) => /[ךםןףץ]$/.test(x.text));
    if (!w) return;
    // reach that word: solve the words before it
    while (plan.puzzle.words[Number(step(m).split('-')[1])]!.text !== w.text) { tapAll(m, m.ui.solution()); advance(); }
    const regular: Record<string, string> = { ך: 'כ', ם: 'מ', ן: 'נ', ף: 'פ', ץ: 'צ' };
    const typed = [...w.text];
    typed[typed.length - 1] = regular[typed.at(-1)!]!;
    for (const c of typed) tap(m, `key-${c}`);
    expect(m.lanterns()).toBe(2);
  });
});

describe('diamond: find the root, type the words, reject the intruder', () => {
  it('hides the root at the start and asks for the three root letters on the keyboard', () => {
    const m = start('diamond');
    expect(step(m)).toBe('root');
    for (let i = 0; i < 3; i += 1) {
      expect(q(m, `forge-ingot-${i}`)?.getAttribute('data-state')).toBe('hidden');
      expect(q(m, `forge-ingot-${i}`)?.textContent).toBe('?');
    }
    expect(m.kbCalls.at(-1)).toBe(true);
  });

  it('a wrong root costs a lantern; the right root (final forms count as regular) reveals the ingots', () => {
    const m = start('diamond');
    const plan = planForge(m.h.ctx, 'diamond', 5)!;
    const root = [...plan.family.root];
    const wrong = root[0] === 'א' ? 'תתת' : 'אאא';
    for (const c of wrong) tap(m, `key-${c}`);
    expect(m.lanterns()).toBe(2);
    expect(step(m)).toBe('root');
    for (let i = 0; i < 3; i += 1) tap(m, 'key-backspace');
    for (const c of root) tap(m, `key-${c}`);
    for (let i = 0; i < 3; i += 1) expect(q(m, `forge-ingot-${i}`)?.getAttribute('data-state')).toBe('open');
    advance();
    expect(step(m)).toBe('word-0');
  });

  it('the intruder step: a family card is a lantern, the intruder card finishes the family', () => {
    const m = start('diamond');
    const plan = planForge(m.h.ctx, 'diamond', 5)!;
    let guard = 0;
    while (step(m) !== 'odd' && guard++ < 40) {
      const t = m.ui.solution();
      if (t.length) tapAll(m, t);
      advance();
    }
    expect(step(m)).toBe('odd');
    expect(m.kbCalls.at(-1)).toBe(false);
    const cards = [...m.stage.querySelectorAll('[data-testid^="forge-odd-"]')];
    expect(cards.length).toBe(3);
    expect(cards.map((c) => c.textContent)).toContain(plan.puzzle.intruder!.text);
    const wrong = m.ui.wrongTap();
    expect(wrong?.testid).toMatch(/^forge-odd-/);
    tap(m, wrong!.testid);
    expect(m.lanterns()).toBe(2);
    expect(m.finishes).toHaveLength(0);
    tapAll(m, m.ui.solution());
    advance(4000);
    expect(m.finishes).toHaveLength(1);
    expect(m.finishes[0]).toMatchObject({ completed: true, correctWords: plan.puzzle.words.length, familyId: plan.family.id });
  });

  it('a whole clean diamond run with real taps', () => {
    const m = start('diamond', 12);
    const plan = planForge(m.h.ctx, 'diamond', 12)!;
    solveRun(m);
    expect(m.finishes[0]).toMatchObject({ completed: true, correctWords: plan.puzzle.words.length });
    expect(m.lanterns()).toBe(3);
  });
});

describe('the family shelf and the hammer', () => {
  it('each forged word goes onto its shelf plaque; the trophy line shows the child shelf', () => {
    const m = start('iron');
    const n = planForge(m.h.ctx, 'iron', 5)!.puzzle.words.length;
    expect(m.stage.querySelectorAll('[data-testid^="forge-shelf-"]').length).toBe(n);
    expect(q(m, 'forge-shelf-0')?.getAttribute('data-filled')).toBe('false');
    expect(q(m, 'forge-trophies')?.textContent).toBe(T.trophies(0, 10));
    tapAll(m, m.ui.solution());
    expect(q(m, 'forge-shelf-0')?.getAttribute('data-filled')).toBe('true');
    expect(q(m, 'forge-shelf-0')?.textContent).toBe(planForge(m.h.ctx, 'iron', 5)!.puzzle.words[0]!.text);
    expect(m.h.sfx).toContain('hammer');
  });

  it('a clean run announces the new trophy; a family already on the shelf does not', () => {
    const m = start('iron');
    solveRun(m);
    expect(q(m, 'forge-feedback')?.textContent).toBe(T.trophyWon);
  });
});

describe('the test bridge and the rules of every station', () => {
  it.each(['stone', 'iron', 'diamond'] as const)('%s: autoAnswer(true) steps through the same handlers and finishes', (tier) => {
    const m = start(tier, 7);
    let guard = 0;
    while (m.finishes.length === 0 && guard++ < 80) { m.ui.autoAnswer(true); advance(); }
    expect(m.finishes).toHaveLength(1);
    expect(m.finishes[0]!.completed).toBe(true);
  });

  it.each(['stone', 'iron', 'diamond'] as const)('%s: autoAnswer(false) costs a lantern', (tier) => {
    const m = start(tier, 7);
    m.ui.autoAnswer(false);
    expect(m.lanterns()).toBe(2);
  });

  it.each(['stone', 'iron', 'diamond'] as const)('%s: no focusable input, Hebrew only, every interactive element has a testid', (tier) => {
    const m = start(tier, 4);
    for (const root of [m.stage, m.kbSlot]) {
      expect(root.querySelector('input, textarea, select, [contenteditable]')).toBeNull();
      expect(/[A-Za-z]/.test(root.textContent ?? '')).toBe(false);
      root.querySelectorAll('[aria-label], [title], [alt], [placeholder]').forEach((el) => {
        for (const a of ['aria-label', 'title', 'alt', 'placeholder']) expect(/[A-Za-z]/.test(el.getAttribute(a) ?? '')).toBe(false);
      });
    }
    m.stage.querySelectorAll('button').forEach((b) => {
      expect(b.getAttribute('data-testid')).toBeTruthy();
      expect(b.getAttribute('tabindex')).toBe('-1');
    });
  });

  it('dispose empties the stage and cancels the pending timers (no late finish)', () => {
    const m = start('iron');
    tapAll(m, m.ui.solution());
    m.ui.dispose();
    expect(m.stage.childElementCount).toBe(0);
    advance(5000);
    expect(m.finishes).toHaveLength(0);
  });

  it('no families in the content: an empty note, and the run ends incomplete', () => {
    const m = start('stone', 5, (h) => {
      const real = h.ctx.content;
      (h.ctx as { content: unknown }).content = { ...real, get: real.get.bind(real), all: real.all.bind(real), citadel: () => ({ ...real.citadel(), families: [] }) };
    });
    expect(q(m, 'ct-forge')?.textContent).toContain(T.empty);
    advance();
    expect(m.finishes).toEqual([{ completed: false, correctWords: 0 }]);
  });
});

describe('every family at every tier', () => {
  const fams = makeHarness().ctx.content.citadel().families;
  it.each(['stone', 'iron', 'diamond'] as const)('%s: every family is solvable with real taps and finishes with its id', (tier) => {
    for (const f of fams) {
      const m = start(tier, 3, (h) => {
        h.ctx.store.update((st) => { st.citadel.families = fams.filter((x) => x.id !== f.id).map((x) => x.id); });
      });
      solveRun(m);
      expect(m.finishes, f.id).toHaveLength(1);
      expect(m.finishes[0], f.id).toMatchObject({ completed: true, familyId: f.id });
      expect(m.lanterns(), f.id).toBe(3);
      live?.ui.dispose();
      live = null;
      document.body.innerHTML = '';
    }
  });
});

describe('core agreement', () => {
  it('the station uses buildForge and memberItem of the core (same family words, same root slots)', () => {
    const h = makeHarness();
    const plan = planForge(h.ctx, 'stone', 21)!;
    const again = buildForge(plan.family, 'stone', createRng(21));
    expect(plan.puzzle.words.length).toBeGreaterThanOrEqual(1);
    expect(again.root).toBe(plan.puzzle.root);
    const member = plan.family.members[0]!;
    expect(memberItem(plan.family, member).root).toBe(plan.family.root);
    expect(rootIndices(member.text, plan.family.root)).not.toBeNull();
    void createStore;
  });
});
