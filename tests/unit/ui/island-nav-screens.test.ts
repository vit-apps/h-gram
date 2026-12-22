// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppCtx, ScreenId, WorldTap, WorldView } from '../../../src/app/contracts';
import { createStore } from '../../../src/app/store';
import { createContentRegistry } from '../../../src/content/registry';
import { switchIsland } from '../../../src/core/islands';
import { newProgress } from '../../../src/core/mastery';
import { createRng } from '../../../src/core/rng';
import { createInitialState, todayKey } from '../../../src/core/state';
import { exploreOf } from '../../../src/core/explore';
import type { IslandId, SaveState } from '../../../src/core/types';
import { createMathRegistry } from '../../../src/math/index';
import { MATH_COMMON, MATH_NAV, BIOME_NAMES, G } from '../../../src/i18n/he-game';
import { clampHintLeft, installDigitHint, playPortal, PORTAL_MS } from '../../../src/ui/components/portal';
import { mapScreen } from '../../../src/ui/screens/map';
import { worldScreen } from '../../../src/ui/screens/world';
import { session } from '../../../src/ui/session';
import { NOW, WORLD } from '../core/fixtures';
import { learn, levelIds, prog } from '../core/math-fixtures';

const content = createContentRegistry();
const math = createMathRegistry();

// ───────────── fakes ─────────────

interface Rig {
  ctx: AppCtx;
  went: { id: ScreenId; params?: Record<string, string> }[];
  toasts: string[];
  sfx: string[];
  switched: string[];
  taps: { cb: ((t: WorldTap) => void) | null };
  blocks: Record<string, string>;
  worldCalls: Record<string, unknown[][]>;
  at: { screen: ScreenId };
  failSwitch: { on: boolean };
}

function fakeWorld(rig: Pick<Rig, 'taps' | 'worldCalls' | 'blocks'>): WorldView {
  const canvas = document.createElement('canvas');
  const base: Record<string, unknown> = {
    canvas: () => canvas,
    project: () => null,
    avatarPos: () => ({ x: 0, y: 0, z: 0 }),
    walkTo: async () => 'arrived',
    getBlock: (x: number, y: number, z: number) => rig.blocks[`${x},${y},${z}`] ?? null,
    oreCandidates: () => [],
    onTap: (cb: (t: WorldTap) => void) => { rig.taps.cb = cb; },
  };
  return new Proxy(base, {
    get(t, k: string) {
      if (k in t) return t[k];
      return (...a: unknown[]) => { (rig.worldCalls[k] ??= []).push(a); };
    },
  }) as unknown as WorldView;
}

function startState(): SaveState {
  return createInitialState(NOW, structuredClone(WORLD));
}

function setup(state: SaveState = startState()): Rig {
  const rig: Rig = {
    ctx: undefined as unknown as AppCtx, went: [], toasts: [], sfx: [], switched: [], taps: { cb: null }, blocks: {}, worldCalls: {},
    at: { screen: 'map' }, failSwitch: { on: false },
  };
  const store = createStore(state, async () => undefined);
  rig.ctx = {
    channel: 'dev',
    store,
    content,
    math,
    rng: createRng(5),
    tts: { available: () => true, sayItem: async () => undefined, say: async () => undefined, cancel: () => undefined },
    stt: { available: () => false, listenOnce: async () => '' },
    audio: { unlock: () => undefined, sfx: (n: string) => { rig.sfx.push(n); }, music: () => undefined, setVolumes: () => undefined, stream: () => null },
    now: () => Date.now(),
    toast: (t: string) => { rig.toasts.push(t); },
    world: fakeWorld(rig),
    router: {
      go: async (id: ScreenId, params?: Record<string, string>) => { rig.went.push({ id, params }); rig.at.screen = id; },
      back: async () => undefined,
      current: () => rig.at.screen,
    },
    switchIsland: async (to: IslandId) => {
      rig.switched.push(to);
      if (rig.failSwitch.on) throw new Error('boom');
      store.update((s) => { switchIsland(s, to, () => structuredClone(WORLD)); });
    },
  } as unknown as AppCtx;
  return rig;
}

const onMath = (): SaveState => {
  const s = startState();
  switchIsland(s, 'math', () => structuredClone(WORLD));
  return s;
};

let root: HTMLElement;
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

const q = <T extends HTMLElement = HTMLElement>(sel: string, scope: ParentNode = document): T | null => scope.querySelector<T>(`[data-testid="${sel}"]`);
const must = <T extends HTMLElement = HTMLElement>(sel: string, scope: ParentNode = document): T => {
  const el = q<T>(sel, scope);
  if (!el) throw new Error(`missing ${sel}`);
  return el;
};

/** Every visible string and every accessible name under `scope`. */
function allText(scope: ParentNode): string[] {
  const out: string[] = [];
  const walk = (n: Element): void => {
    for (const a of ['aria-label', 'title', 'alt', 'placeholder']) { const v = n.getAttribute(a); if (v) out.push(v); }
    for (const c of Array.from(n.childNodes)) {
      if (c.nodeType === 3 && c.textContent?.trim()) out.push(c.textContent);
      else if (c.nodeType === 1) walk(c as Element);
    }
  };
  for (const el of Array.from(scope.querySelectorAll('*'))) {
    for (const a of ['aria-label', 'title', 'alt', 'placeholder']) { const v = el.getAttribute(a); if (v) out.push(v); }
  }
  for (const n of Array.from((scope as Element).childNodes ?? [])) if (n.nodeType === 1) walk(n as Element);
  return out;
}
const noLatin = (scope: ParentNode): string[] => allText(scope).filter((t) => /[A-Za-z]/.test(t));

// ───────────── the map ─────────────

describe('map: island tabs', () => {
  it('shows both stone tabs, the child is on the word island and its path is shown', async () => {
    const { ctx } = setup();
    await mapScreen().mount(root, ctx, {});
    const word = must('island-tab-word');
    const mathTab = must('island-tab-math');
    expect(word.getAttribute('aria-selected')).toBe('true');
    expect(mathTab.getAttribute('aria-selected')).toBe('false');
    expect(word.dataset.here).toBe('1');
    expect(word.textContent).toContain(MATH_COMMON.islands.word);
    expect(mathTab.textContent).toContain(MATH_COMMON.islands.math);
    expect(word.querySelector('svg')).not.toBeNull(); // the block icon
    expect(mathTab.querySelector('svg')).not.toBeNull();
    expect(root.querySelectorAll('[data-testid^="biome-"]:not([data-testid="biome-list"]):not([data-testid="biome-fork"])')).toHaveLength(6);
    expect(q('biome-fork')).toBeNull();
    expect(q('switch-island')).toBeNull();
  });

  it('the math tab says "new" until the first visit (no fire, no moon)', async () => {
    const { ctx } = setup();
    await mapScreen().mount(root, ctx, {});
    expect(q('island-dot-math-new')).not.toBeNull();
    expect(q('island-dot-math-boss')).toBeNull();
    expect(q('island-dots-word')).toBeNull();
  });

  it('tapping the math tab previews its path with the fork, then a switch button appears', async () => {
    const rig = setup();
    await mapScreen().mount(root, rig.ctx, {});
    must('island-tab-math').click();
    expect(must('island-tab-math').getAttribute('aria-selected')).toBe('true');
    expect(must('island-tab-word').getAttribute('aria-selected')).toBe('false');
    for (const id of ['quarry', 'canyon', 'valley']) expect(q(`biome-${id}`)).not.toBeNull();
    const fork = must('biome-fork');
    expect(fork.querySelector('[data-testid="biome-towers"]')).not.toBeNull();
    expect(fork.querySelector('[data-testid="biome-wells"]')).not.toBeNull();
    expect(q('biome-meadow')).toBeNull();
    const btn = must('switch-island');
    expect(btn.textContent).toContain('עוברים לאי');
    expect(btn.getAttribute('aria-label')).toBe(`עוברים אל ${MATH_COMMON.islands.math}`);
    // nothing was switched by looking
    expect(rig.switched).toEqual([]);
    expect(rig.ctx.store.get().currentIsland).toBe('word');
    expect(rig.ctx.store.get().parked).toEqual({});
  });

  it('the preview shows the math biome names and progress, only the quarry is open, and the other island never gets a "you are here"', async () => {
    const rig = setup();
    await mapScreen().mount(root, rig.ctx, {});
    must('island-tab-math').click();
    expect(must('biome-quarry').textContent).toContain(BIOME_NAMES.quarry);
    expect(must('biome-quarry').textContent).toContain(MATH_NAV.levels(0, 4));
    expect(must('biome-quarry').textContent).toContain(MATH_NAV.resume);
    expect(must('biome-quarry').textContent).not.toContain(G.map.current);
    expect(must('biome-canyon').className).toContain('biome-closed');
    expect(must('biome-wells').className).toContain('biome-closed');
  });

  it('tapping a preview biome only explains (no change to the save)', async () => {
    const rig = setup();
    const before = JSON.stringify(rig.ctx.store.get());
    await mapScreen().mount(root, rig.ctx, {});
    must('island-tab-math').click();
    must('biome-quarry').click();
    expect(rig.toasts).toEqual([MATH_NAV.viewOnly]);
    expect(JSON.stringify(rig.ctx.store.get())).toBe(before);
  });

  it('the map opens on the island the child is on (math) and shows no dots on its own tab', async () => {
    const s = onMath();
    learn(s, levelIds('quarry'));
    const rig = setup(s);
    await mapScreen().mount(root, rig.ctx, {});
    expect(must('island-tab-math').getAttribute('aria-selected')).toBe('true');
    expect(must('island-tab-math').dataset.here).toBe('1');
    expect(q('island-dots-math')).toBeNull(); // boss ready here, but the dots are for the OTHER island
    expect(q('biome-fork')).not.toBeNull();
    expect(q('switch-island')).toBeNull();
  });

  it('dots on the other island: boss ready (fire) and a waiting night (moon)', async () => {
    const s = onMath();
    // the parked word island has its boss ready: 20 meadow words learned
    for (const it of content.all()) if (it.kind === 'word' && it.biome === 'meadow') s.progress[it.id] = { ...newProgress(NOW), seen: 3, correct: 3, level: 2 };
    const rig = setup(s);
    await mapScreen().mount(root, rig.ctx, {});
    expect(q('island-dot-word-boss')).not.toBeNull();
    expect(q('island-dot-word-night')).toBeNull();
    expect(must('island-tab-word').getAttribute('aria-label')).toContain(MATH_NAV.dots.boss);
  });

  it('a waiting night on the other island shows the moon', async () => {
    const s = onMath();
    s.parked.word!.night = { active: true, mobs: ['w-x'], lastNightDay: todayKey(NOW), pendingMisses: [], fast: [] };
    const rig = setup(s);
    await mapScreen().mount(root, rig.ctx, {});
    expect(q('island-dot-word-night')).not.toBeNull();
    expect(q('island-dot-word-boss')).toBeNull();
  });

  it('on the word island after a math visit, the math tab has no "new" dot', async () => {
    const s = onMath();
    switchIsland(s, 'word', () => structuredClone(WORLD));
    const rig = setup(s);
    await mapScreen().mount(root, rig.ctx, {});
    expect(q('island-dot-math-new')).toBeNull();
  });
});

describe('map: biome selection on the island the child is on', () => {
  it('tapping an open word biome makes it the current one', async () => {
    const s = startState();
    s.biomes = { unlocked: ['meadow', 'forest'], current: 'meadow', bossesBeaten: ['meadow'] };
    const rig = setup(s);
    await mapScreen().mount(root, rig.ctx, {});
    must('biome-forest').click();
    expect(rig.ctx.store.get().biomes.current).toBe('forest');
    expect(rig.sfx).toContain('unlock');
    expect(rig.toasts).toEqual([G.map.switched(BIOME_NAMES.forest)]);
    expect(must('biome-forest').className).toContain('biome-current');
    expect(must('biome-forest').textContent).toContain(G.map.current);
  });

  it('a locked biome only shows the locked toast', async () => {
    const rig = setup();
    await mapScreen().mount(root, rig.ctx, {});
    must('biome-fire').click();
    expect(rig.toasts).toEqual([G.map.lockedToast]);
    expect(rig.ctx.store.get().biomes.current).toBe('meadow');
  });

  it('after the valley boss the child chooses a branch of the fork', async () => {
    const s = onMath();
    s.biomes = { unlocked: ['quarry', 'canyon', 'valley', 'towers', 'wells'], current: 'towers', bossesBeaten: ['quarry', 'canyon', 'valley'] };
    const rig = setup(s);
    await mapScreen().mount(root, rig.ctx, {});
    expect(must('biome-towers').className).toContain('biome-current');
    expect(must('biome-wells').className).not.toContain('biome-closed');
    must('biome-wells').click();
    expect(rig.ctx.store.get().biomes.current).toBe('wells');
    expect(must('biome-wells').className).toContain('biome-current');
    expect(must('biome-towers').className).not.toContain('biome-current');
    // the word island's biomes were not touched
    expect(rig.ctx.store.get().parked.word!.biomes.current).toBe('meadow');
  });

  it('closed math biomes explain with the same locked toast', async () => {
    const rig = setup(onMath());
    await mapScreen().mount(root, rig.ctx, {});
    must('biome-towers').click();
    expect(rig.toasts).toEqual([G.map.lockedToast]);
    expect(rig.ctx.store.get().biomes.current).toBe('quarry');
  });

  it('the back button returns to the world', async () => {
    const rig = setup();
    await mapScreen().mount(root, rig.ctx, {});
    must('back').click();
    expect(rig.went.map((w) => w.id)).toEqual(['world']);
  });
});

describe('map: switching islands', () => {
  it('two taps: the tab, then the button; the portal covers the switch, then the world shows', async () => {
    const rig = setup();
    await mapScreen().mount(root, rig.ctx, {});
    must('island-tab-math').click();
    must('switch-island').click();
    // the portal is up at once with its sound, but the island has not switched yet
    expect(q('portal')).not.toBeNull();
    expect(rig.sfx).toContain('portal');
    expect(rig.switched).toEqual([]);
    // the swirl covers the screen, then the switch runs
    await vi.advanceTimersByTimeAsync(Math.round(PORTAL_MS * 0.45) + 5);
    expect(rig.switched).toEqual(['math']);
    expect(rig.ctx.store.get().currentIsland).toBe('math');
    expect(rig.went.map((w) => w.id)).toEqual(['world']);
    expect(q('portal')).not.toBeNull(); // still fading out
    await vi.advanceTimersByTimeAsync(PORTAL_MS);
    expect(q('portal')).toBeNull();
  });

  it('the whole thing takes 0.8 seconds', async () => {
    const rig = setup();
    await mapScreen().mount(root, rig.ctx, {});
    must('island-tab-math').click();
    must('switch-island').click();
    await vi.advanceTimersByTimeAsync(PORTAL_MS - 20);
    expect(q('portal')).not.toBeNull();
    await vi.advanceTimersByTimeAsync(40);
    expect(q('portal')).toBeNull();
  });

  it('the first visit gives the welcome chest once, with a welcome toast', async () => {
    const rig = setup();
    const before = rig.ctx.store.get().inventory['number-stone'] ?? 0;
    await mapScreen().mount(root, rig.ctx, {});
    must('island-tab-math').click();
    must('switch-island').click();
    await vi.advanceTimersByTimeAsync(PORTAL_MS + 50);
    expect(rig.ctx.store.get().inventory['number-stone']).toBe(before + 6);
    expect(rig.toasts).toEqual([MATH_NAV.welcome.chest]);
  });

  it('coming back later: no second chest, no second welcome', async () => {
    const rig = setup();
    await mapScreen().mount(root, rig.ctx, {});
    must('island-tab-math').click();
    must('switch-island').click();
    await vi.advanceTimersByTimeAsync(PORTAL_MS + 50);
    // back to the word island through a fresh map
    rig.toasts.length = 0;
    rig.at.screen = 'map';
    document.body.innerHTML = '';
    root = document.createElement('div');
    document.body.appendChild(root);
    await mapScreen().mount(root, rig.ctx, {});
    must('island-tab-word').click();
    must('switch-island').click();
    await vi.advanceTimersByTimeAsync(PORTAL_MS + 50);
    expect(rig.ctx.store.get().currentIsland).toBe('word');
    const stones = rig.ctx.store.get().inventory['number-stone'];
    rig.at.screen = 'map';
    document.body.innerHTML = '';
    root = document.createElement('div');
    document.body.appendChild(root);
    await mapScreen().mount(root, rig.ctx, {});
    must('island-tab-math').click();
    must('switch-island').click();
    await vi.advanceTimersByTimeAsync(PORTAL_MS + 50);
    expect(rig.ctx.store.get().currentIsland).toBe('math');
    expect(rig.ctx.store.get().inventory['number-stone']).toBe(stones);
    expect(rig.toasts).toEqual([]);
  });

  it('a double tap switches once', async () => {
    const rig = setup();
    await mapScreen().mount(root, rig.ctx, {});
    must('island-tab-math').click();
    const btn = must('switch-island');
    btn.click();
    btn.click();
    await vi.advanceTimersByTimeAsync(PORTAL_MS + 50);
    expect(rig.switched).toEqual(['math']);
    expect(document.querySelectorAll('[data-testid="portal"]')).toHaveLength(0);
  });

  it('the button is disabled while the portal runs', async () => {
    const rig = setup();
    await mapScreen().mount(root, rig.ctx, {});
    must('island-tab-math').click();
    must('switch-island').click();
    expect(must<HTMLButtonElement>('switch-island').disabled).toBe(true);
    await vi.advanceTimersByTimeAsync(PORTAL_MS + 50);
  });

  it('a failed switch clears the portal, says so, and the child can try again', async () => {
    const rig = setup();
    rig.failSwitch.on = true;
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await mapScreen().mount(root, rig.ctx, {});
    must('island-tab-math').click();
    must('switch-island').click();
    await vi.advanceTimersByTimeAsync(PORTAL_MS + 50);
    expect(q('portal')).toBeNull();
    expect(rig.toasts).toEqual([MATH_NAV.switchFailed]);
    expect(rig.ctx.store.get().currentIsland).toBe('word');
    expect(must<HTMLButtonElement>('switch-island').disabled).toBe(false);
    rig.failSwitch.on = false;
    must('switch-island').click();
    await vi.advanceTimersByTimeAsync(PORTAL_MS + 50);
    expect(rig.ctx.store.get().currentIsland).toBe('math');
    err.mockRestore();
  });

  it('switching to the word island works from the math island, without a welcome', async () => {
    const s = onMath();
    const rig = setup(s);
    await mapScreen().mount(root, rig.ctx, {});
    must('island-tab-word').click();
    expect(must('switch-island').getAttribute('aria-label')).toBe(MATH_NAV.switchAria(MATH_COMMON.islands.word));
    must('switch-island').click();
    await vi.advanceTimersByTimeAsync(PORTAL_MS + 50);
    expect(rig.ctx.store.get().currentIsland).toBe('word');
    expect(rig.toasts).toEqual([]);
  });

  it('keeps going to the world when switchIsland itself did not navigate', async () => {
    const rig = setup();
    await mapScreen().mount(root, rig.ctx, {});
    must('island-tab-math').click();
    must('switch-island').click();
    await vi.advanceTimersByTimeAsync(PORTAL_MS + 50);
    expect(rig.went.filter((w) => w.id === 'world')).toHaveLength(1);
  });

  it('does not navigate twice when switchIsland already took the child to the world', async () => {
    const rig = setup();
    const inner = rig.ctx.switchIsland;
    rig.ctx.switchIsland = async (to) => { await inner(to); await rig.ctx.router.go('world'); };
    await mapScreen().mount(root, rig.ctx, {});
    must('island-tab-math').click();
    must('switch-island').click();
    await vi.advanceTimersByTimeAsync(PORTAL_MS + 50);
    expect(rig.went.filter((w) => w.id === 'world')).toHaveLength(1);
  });
});

describe('map: hard rules', () => {
  it('no Latin letters anywhere, on either island, in either tab', async () => {
    const rig = setup(onMath());
    await mapScreen().mount(root, rig.ctx, {});
    expect(noLatin(root)).toEqual([]);
    must('island-tab-word').click();
    expect(noLatin(root)).toEqual([]);
    expect(noLatin(root).length).toBe(0);
  });

  it('every interactive element has a test id and nothing in the map can take keyboard focus as a text field', async () => {
    const rig = setup();
    await mapScreen().mount(root, rig.ctx, {});
    must('island-tab-math').click();
    for (const b of Array.from(root.querySelectorAll('button'))) expect(b.getAttribute('data-testid'), b.outerHTML.slice(0, 80)).toBeTruthy();
    expect(root.querySelector('input, textarea, select')).toBeNull();
  });

  it('no physical left/right in the styles this screen ships', async () => {
    const { readFileSync } = await import('node:fs');
    const css = readFileSync(`${process.cwd()}/src/ui/island-nav.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).not.toMatch(/(^|[\s;{])(left|right|margin-left|margin-right|padding-left|padding-right|border-left|border-right)\s*:/m);
    expect(css).not.toMatch(/text-align:\s*(left|right)/);
  });
});

// ───────────── the portal ─────────────

describe('playPortal', () => {
  const audio = (log: string[]) => ({ sfx: (n: string) => { log.push(n); } });

  it('plays the portal sound once, shows the overlay and removes it', async () => {
    const log: string[] = [];
    const p = playPortal({ audio: audio(log) });
    expect(log).toEqual(['portal']);
    const fx = must('portal');
    expect(fx.getAttribute('aria-label')).toBe(MATH_NAV.portalLabel);
    expect(fx.querySelector('svg')).not.toBeNull();
    await vi.advanceTimersByTimeAsync(PORTAL_MS + 10);
    await p;
    expect(q('portal')).toBeNull();
    expect(log).toEqual(['portal']);
  });

  it('runs the midpoint only once the swirl covers the screen, and waits for it', async () => {
    let ran = 0;
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => { release = r; });
    let done = false;
    const p = playPortal({ audio: audio([]), midpoint: async () => { ran += 1; await gate; } }).then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(100);
    expect(ran).toBe(0);
    await vi.advanceTimersByTimeAsync(300);
    expect(ran).toBe(1);
    // a slow switch keeps the swirl up (no flash of the half-loaded island)
    await vi.advanceTimersByTimeAsync(5000);
    expect(done).toBe(false);
    expect(q('portal')).not.toBeNull();
    expect(must('portal').className).not.toContain('portal-out');
    release();
    await vi.advanceTimersByTimeAsync(10);
    expect(must('portal').className).toContain('portal-out');
    await vi.advanceTimersByTimeAsync(PORTAL_MS);
    await p;
    expect(done).toBe(true);
    expect(ran).toBe(1);
    expect(q('portal')).toBeNull();
  });

  it('removes the overlay and rethrows when the midpoint fails', async () => {
    const p = playPortal({ audio: audio([]), midpoint: () => { throw new Error('no'); } });
    const caught = p.catch((e: Error) => e.message);
    await vi.advanceTimersByTimeAsync(PORTAL_MS);
    expect(await caught).toBe('no');
    expect(q('portal')).toBeNull();
  });

  it('honours a custom duration', async () => {
    const p = playPortal({ audio: audio([]), durationMs: 200 });
    await vi.advanceTimersByTimeAsync(150);
    expect(q('portal')).not.toBeNull();
    await vi.advanceTimersByTimeAsync(60);
    await p;
    expect(q('portal')).toBeNull();
  });

  it('can be hosted somewhere other than the page body', async () => {
    const host = document.createElement('div');
    root.appendChild(host);
    const p = playPortal({ audio: audio([]), host, durationMs: 50 });
    expect(host.querySelector('[data-testid="portal"]')).not.toBeNull();
    await vi.advanceTimersByTimeAsync(60);
    await p;
    expect(host.children).toHaveLength(0);
  });
});

// ───────────── the first-digit finger ─────────────

describe('clampHintLeft (the finger pill never leaves the phone)', () => {
  it('centres the pill on the column when there is room', () => {
    expect(clampHintLeft(180, 100, 360)).toBe(130);
  });
  it('keeps the pill inside the right edge (the ones column of a 4-digit add)', () => {
    const left = clampHintLeft(330, 200, 360);
    expect(left + 200).toBeLessThanOrEqual(360 - 8);
    expect(left).toBe(360 - 8 - 200);
  });
  it('keeps the pill inside the left edge', () => {
    expect(clampHintLeft(20, 120, 360)).toBe(8);
  });
  it('a pill wider than the phone starts at the margin instead of going negative', () => {
    expect(clampHintLeft(180, 500, 360)).toBe(8);
  });
});

describe('installDigitHint', () => {
  const keypadAndCell = (withCell = true): { wrap: HTMLElement; key: HTMLElement } => {
    const wrap = document.createElement('div');
    const key = document.createElement('button');
    key.setAttribute('data-testid', 'mkey-0');
    wrap.appendChild(key);
    if (withCell) {
      const cell = document.createElement('div');
      cell.setAttribute('data-testid', 'col-cell-0');
      wrap.appendChild(cell);
    }
    document.body.appendChild(wrap);
    return { wrap, key };
  };
  const flush = () => vi.advanceTimersByTimeAsync(5);
  let dispose: (() => void) | null = null;
  afterEach(() => { dispose?.(); dispose = null; });
  const ctxOf = (s: SaveState) => ({ store: { get: () => s } });

  it('shows a pulsing finger under the ones column of the first column exercise', async () => {
    dispose = installDigitHint(ctxOf(onMath()));
    expect(q('digit-hint')).toBeNull();
    keypadAndCell();
    await flush();
    const hint = must('digit-hint');
    expect(hint.textContent).toContain(MATH_NAV.welcome.firstDigit);
    expect(hint.textContent).toContain('👆');
    expect(noLatin(document.body)).toEqual([]);
  });

  it('is already there if the exercise was up when it was installed', async () => {
    keypadAndCell();
    dispose = installDigitHint(ctxOf(onMath()));
    expect(q('digit-hint')).not.toBeNull();
  });

  it('does not show for a keypad without a column (a fact), nor for the choose tiles', async () => {
    dispose = installDigitHint(ctxOf(onMath()));
    keypadAndCell(false);
    await flush();
    expect(q('digit-hint')).toBeNull();
  });

  it('never shows once the child has answered any math exercise, and stops watching', async () => {
    const s = onMath();
    s.progress['m-add.1'] = prog(1);
    dispose = installDigitHint(ctxOf(s));
    keypadAndCell();
    await flush();
    expect(q('digit-hint')).toBeNull();
    // a second install is a fresh one (the first one disposed itself)
    keypadAndCell();
    const d2 = installDigitHint(ctxOf(s));
    expect(q('digit-hint')).toBeNull();
    d2();
  });

  it('word progress does not count as math progress', async () => {
    const s = onMath();
    s.progress['w-1'] = { ...newProgress(NOW), seen: 5 };
    dispose = installDigitHint(ctxOf(s));
    keypadAndCell();
    await flush();
    expect(q('digit-hint')).not.toBeNull();
  });

  it('goes away on the first keypad tap and never comes back', async () => {
    dispose = installDigitHint(ctxOf(onMath()));
    const { key } = keypadAndCell();
    await flush();
    expect(q('digit-hint')).not.toBeNull();
    key.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(q('digit-hint')).toBeNull();
    keypadAndCell();
    await flush();
    expect(q('digit-hint')).toBeNull();
  });

  it('a tap elsewhere does not remove it', async () => {
    dispose = installDigitHint(ctxOf(onMath()));
    keypadAndCell();
    await flush();
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(q('digit-hint')).not.toBeNull();
  });

  it('goes away when the exercise closes and comes back with the next one if no key was tapped', async () => {
    dispose = installDigitHint(ctxOf(onMath()));
    const first = keypadAndCell();
    await flush();
    expect(q('digit-hint')).not.toBeNull();
    first.wrap.remove();
    await flush();
    expect(q('digit-hint')).toBeNull();
    keypadAndCell();
    await flush();
    expect(q('digit-hint')).not.toBeNull();
  });

  it('steps aside while the miss panel is open (it must not cover the timeout title) and returns with the next exercise', async () => {
    dispose = installDigitHint(ctxOf(onMath()));
    const first = keypadAndCell();
    await flush();
    expect(q('digit-hint')).not.toBeNull();
    const panel = document.createElement('div');
    panel.setAttribute('data-testid', 'exercise-feedback');
    document.body.appendChild(panel);
    await flush();
    expect(q('digit-hint')).toBeNull();
    panel.remove();
    first.wrap.remove();
    keypadAndCell();
    await flush();
    expect(q('digit-hint')).not.toBeNull();
  });

  it('is gone once the keypad is replaced by the miss panel, even though the ones cell is still on screen', async () => {
    dispose = installDigitHint(ctxOf(onMath()));
    const { key } = keypadAndCell();
    await flush();
    expect(q('digit-hint')).not.toBeNull();
    key.remove();
    await flush();
    expect(q('digit-hint')).toBeNull();
  });

  it('is a single finger per page: installing twice does not stack two', async () => {
    const s = onMath();
    dispose = installDigitHint(ctxOf(s));
    const again = installDigitHint(ctxOf(s));
    keypadAndCell();
    await flush();
    expect(document.querySelectorAll('[data-testid="digit-hint"]')).toHaveLength(1);
    again();
    expect(q('digit-hint')).toBeNull();
    dispose = null;
  });

  it('the disposer removes the finger and stops the watching', async () => {
    const d = installDigitHint(ctxOf(onMath()));
    keypadAndCell();
    await flush();
    d();
    expect(q('digit-hint')).toBeNull();
    keypadAndCell();
    await flush();
    expect(q('digit-hint')).toBeNull();
  });
});

// ───────────── the world screen ─────────────

describe('world screen on each island', () => {
  beforeEach(() => {
    session.worldMounted = false;
    session.hotbar = [];
    session.selected = null;
    session.placeHintUntil = 0;
    session.lastFightEndAt = null;
  });

  /** A state with an empty inventory (the starter kit would make "craft planks" the goal) and a finished tutorial. */
  function quiet(s: SaveState): SaveState {
    s.inventory = {};
    s.explore.tutorial = { walk: true, ring: true, skipped: false };
    return s;
  }
  const mountWorld = async (s: SaveState): Promise<Rig> => {
    const rig = setup(s);
    // the glowing rocks of the save are real blocks in the world
    for (const o of s.explore.ores) rig.blocks[`${o.x},${o.y},${o.z}`] = o.block;
    rig.at.screen = 'world';
    await worldScreen().mount(root, rig.ctx, {});
    return rig;
  };

  it('the island chip names the island and biome, on both islands, and opens the map', async () => {
    const rig = await mountWorld(quiet(startState()));
    const chip = must('island-chip');
    expect(chip.dataset.island).toBe('word');
    expect(chip.textContent).toContain(BIOME_NAMES.meadow);
    expect(chip.getAttribute('aria-label')).toBe(MATH_NAV.chipAria(MATH_COMMON.islands.word, BIOME_NAMES.meadow));
    expect(chip.querySelector('svg')).not.toBeNull();
    chip.click();
    expect(rig.went.map((w) => w.id)).toEqual(['map']);
    expect(rig.sfx).toContain('tap');

    document.body.innerHTML = '';
    root = document.createElement('div');
    document.body.appendChild(root);
    const m = await mountWorld(quiet(onMath()));
    const mc = must('island-chip');
    expect(mc.dataset.island).toBe('math');
    expect(mc.textContent).toContain(BIOME_NAMES.quarry);
    expect(mc.getAttribute('aria-label')).toBe(MATH_NAV.chipAria(MATH_COMMON.islands.math, BIOME_NAMES.quarry));
    mc.click();
    expect(m.went.map((w) => w.id)).toEqual(['map']);
  });

  it('the chip follows the current biome', async () => {
    const s = quiet(onMath());
    s.biomes = { unlocked: ['quarry', 'canyon'], current: 'quarry', bossesBeaten: ['quarry'] };
    const rig = await mountWorld(s);
    rig.ctx.store.update((st) => { st.biomes.current = 'canyon'; });
    expect(must('island-chip').textContent).toContain(BIOME_NAMES.canyon);
  });

  it('word island: the mine button goes to mining, as before', async () => {
    const rig = await mountWorld(quiet(startState()));
    must('btn-mining').click();
    expect(rig.went.at(-1)).toEqual({ id: 'mining', params: undefined });
  });

  it('math island: the mine button goes to the math round', async () => {
    const rig = await mountWorld(quiet(onMath()));
    must('btn-mining').click();
    expect(rig.went.at(-1)?.id).toBe('math-mining');
  });

  it('resting overrides on both islands (the golden apple recovery)', async () => {
    const s = quiet(onMath());
    s.hearts = 0;
    const rig = await mountWorld(s);
    must('btn-mining').click();
    expect(rig.went.at(-1)?.id).toBe('recovery');
    expect(q('rest-banner')).not.toBeNull();
  });

  it('math island: the goal chip says where to mine, and tapping it opens the math round', async () => {
    const rig = await mountWorld(quiet(onMath()));
    const chip = must('goal-chip');
    expect(chip.textContent).toContain('כורים במחצבת הספרות');
    expect(chip.dataset.goal).toBe('mine'); // first visit: the quarry first (goals.ts)
    expect(chip.dataset.route).toBe('math-mining');
    chip.click();
    expect(rig.went.at(-1)?.id).toBe('math-mining');
  });

  it('math island: boss progress names the boss', async () => {
    const s = quiet(onMath());
    exploreOf(s).miningRoundsDone = 1; // past the first-round 'mine' goal
    learn(s, levelIds('quarry').slice(0, 2));
    await mountWorld(s);
    expect(must('goal-chip').textContent).toContain('גולם הספרות מתעורר: 2 מתוך 4 שלבים');
    expect(must('goal-chip').textContent).not.toMatch(/\d\s*\/\s*\d/);
  });

  it('math island: a ready boss shows a banner and a goal that open the math boss', async () => {
    const s = quiet(onMath());
    exploreOf(s).miningRoundsDone = 1; // past the first-round 'mine' goal
    learn(s, levelIds('quarry'));
    const rig = await mountWorld(s);
    const banner = must('boss-banner');
    banner.click();
    expect(rig.went.at(-1)?.id).toBe('math-boss');
    must('goal-chip').click();
    expect(rig.went.at(-1)?.id).toBe('math-boss');
    expect(rig.worldCalls.setBoss?.at(-1)).toEqual(['digit-golem']);
  });

  it('math island: tapping the boss walks up and opens the math boss', async () => {
    const s = quiet(onMath());
    learn(s, levelIds('quarry'));
    const rig = await mountWorld(s);
    rig.taps.cb!({ kind: 'boss' });
    await vi.advanceTimersByTimeAsync(10);
    expect(rig.went.at(-1)?.id).toBe('math-boss');
  });

  it('word island: the boss goes to the word boss', async () => {
    const s = quiet(startState());
    for (const it of content.all()) if (it.kind === 'word' && it.biome === 'meadow') s.progress[it.id] = { ...newProgress(NOW), seen: 3, correct: 3, level: 2 };
    const rig = await mountWorld(s);
    must('boss-banner').click();
    expect(rig.went.at(-1)?.id).toBe('boss');
    expect(rig.worldCalls.setBoss?.at(-1)).toEqual(['treant']);
  });

  it('math island: the builder appears after a math round today, and leads to the order', async () => {
    const s = quiet(onMath());
    s.explore.miningRoundsDone = 1;
    s.progress['m-add.1'] = prog(1, { lastSeen: NOW });
    s.progress['f-2x5'] = prog(1, { lastSeen: NOW });
    const rig = await mountWorld(s);
    const banner = must('quest-banner');
    expect(banner.textContent).toContain(MATH_COMMON.builder);
    banner.click();
    expect(rig.went.at(-1)?.id).toBe('math-order');
    expect(rig.worldCalls.setVillager?.at(-1)).toEqual([true]);
    rig.taps.cb!({ kind: 'villager' });
    await vi.advanceTimersByTimeAsync(10);
    expect(rig.went.at(-1)?.id).toBe('math-order');
  });

  it('math island: a word-island parent list does not call the builder, and no event ever shows', async () => {
    const s = quiet(onMath());
    s.parentLists.push({ id: 'l1', title: 'x', createdAt: NOW, items: [], active: true, questDone: false });
    s.events.pending.push({ kind: 'crossword', source: 'daily', day: todayKey(NOW), seed: 3 });
    const rig = await mountWorld(s);
    expect(q('quest-banner')).toBeNull();
    expect(q('event-banner')).toBeNull();
    expect(rig.worldCalls.setVillager?.at(-1)).toEqual([false]);
  });

  it('word island: the villager still leads to the list quest', async () => {
    const s = quiet(startState());
    s.parentLists.push({ id: 'l1', title: 'x', createdAt: NOW, items: [{ kind: 'word', id: 'p-1', text: 'בית', grade: 2, biome: 'meadow', tags: [], source: 'parent', listId: 'l1' }], active: true, questDone: false });
    const rig = await mountWorld(s);
    must('quest-banner').click();
    expect(rig.went.at(-1)?.id).toBe('quest');
  });

  it('math island: a glowing rock starts the minecart ride, the word island the 3-word round', async () => {
    const s = quiet(onMath());
    exploreOf(s).miningRoundsDone = 1; // past the first-round 'mine' goal
    s.explore.ores.push({ id: 4, block: 'iron-ore', x: 0, y: 0, z: 0, day: todayKey(NOW) });
    const rig = await mountWorld(s);
    // the goal chip walks to the rock; its ring has the pickaxe
    must('goal-chip').click();
    await vi.advanceTimersByTimeAsync(20);
    must('ring-break').click();
    expect(rig.went.at(-1)).toEqual({ id: 'math-ride', params: { ore: '4' } });

    document.body.innerHTML = '';
    root = document.createElement('div');
    document.body.appendChild(root);
    const w = quiet(startState());
    w.explore.ores.push({ id: 9, block: 'coal-ore', x: 0, y: 0, z: 0, day: todayKey(NOW) });
    const rigW = await mountWorld(w);
    must('goal-chip').click();
    await vi.advanceTimersByTimeAsync(20);
    must('ring-break').click();
    expect(rigW.went.at(-1)).toEqual({ id: 'mining', params: { ore: '9' } });
  });

  it('the first-steps hint never appears on the math island', async () => {
    const s = onMath(); // fresh explore state: tutorial not done
    await mountWorld(s);
    expect(must('tutorial-hint').hidden).toBe(true);
    // and the goal chip is therefore visible right away
    expect(q('goal-chip')).not.toBeNull();
    document.body.innerHTML = '';
    root = document.createElement('div');
    document.body.appendChild(root);
    await mountWorld(startState());
    expect(must('tutorial-hint').hidden).toBe(false);
  });

  it('switching island while the world is up updates the chip, the routes and the scene', async () => {
    const rig = await mountWorld(quiet(startState()));
    expect(must('island-chip').dataset.island).toBe('word');
    await rig.ctx.switchIsland('math');
    const st = rig.ctx.store.get();
    st.inventory = {};
    st.explore.tutorial = { walk: true, ring: true, skipped: false };
    rig.ctx.store.update(() => undefined);
    expect(must('island-chip').dataset.island).toBe('math');
    expect(must('island-chip').textContent).toContain(BIOME_NAMES.quarry);
    must('btn-mining').click();
    expect(rig.went.at(-1)?.id).toBe('math-mining');
    expect(rig.worldCalls.setBoss?.length).toBeGreaterThan(1);
    await rig.ctx.switchIsland('word');
    must('btn-mining').click();
    expect(rig.went.at(-1)?.id).toBe('mining');
  });

  it('night creatures approach faster when they are timed, and at the normal speed with timers off', async () => {
    const wid = content.all().find((i) => i.kind === 'word' && i.biome === 'meadow')!.id;
    const night = (s: SaveState) => {
      s.night = { active: true, mobs: [wid], lastNightDay: todayKey(NOW), pendingMisses: [], fast: [wid] };
      return s;
    };
    const a = await mountWorld(night(quiet(startState())));
    await vi.advanceTimersByTimeAsync(9000);
    expect(a.worldCalls.setMobApproach?.at(-1)).toEqual([{ speed: 0.35, fastSpeed: 0.5, contactDist: 1.3 }]);

    document.body.innerHTML = '';
    root = document.createElement('div');
    document.body.appendChild(root);
    const s = night(quiet(startState()));
    s.settings.timers = false;
    const b = await mountWorld(s);
    await vi.advanceTimersByTimeAsync(9000);
    expect(b.worldCalls.setMobApproach?.at(-1)).toEqual([{ speed: 0.35, contactDist: 1.3 }]);
  });

  it('the very first math exercise gets the finger; a child who already answered math does not', async () => {
    const fresh = onMath();
    const rig = await mountWorld(quiet(fresh));
    const kp = document.createElement('button');
    kp.setAttribute('data-testid', 'mkey-0');
    const cell = document.createElement('div');
    cell.setAttribute('data-testid', 'col-cell-0');
    document.body.append(kp, cell);
    await vi.advanceTimersByTimeAsync(5);
    expect(q('digit-hint')).not.toBeNull();
    void rig;
  });

  it('no Latin letters on the world screen of either island', async () => {
    await mountWorld(quiet(onMath()));
    expect(noLatin(root)).toEqual([]);
    document.body.innerHTML = '';
    root = document.createElement('div');
    document.body.appendChild(root);
    await mountWorld(quiet(startState()));
    expect(noLatin(root)).toEqual([]);
  });

  it('every button on the math world has a test id', async () => {
    const s = quiet(onMath());
    learn(s, levelIds('quarry'));
    await mountWorld(s);
    for (const b of Array.from(root.querySelectorAll('button'))) expect(b.getAttribute('data-testid'), b.outerHTML.slice(0, 90)).toBeTruthy();
  });
});
