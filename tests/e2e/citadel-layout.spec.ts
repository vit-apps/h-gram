/**
 * E2-P2 citadel-layout (plan 2026-12-23 §E): the largest citadel layouts at 360x640 and 412x915.
 *
 *  - the hub (6 stations, 3 tiers, keys, seals), closed, half open and fully open with every star
 *  - the first screen of every station at every tier, and (with the phase-2 hooks) every step of a clean run, a wrong tap,
 *    the lantern-out state and the summary chest
 *  - no sideways or vertical scroll, nothing outside the screen or cut off by a clipping ancestor, the in-game Hebrew keyboard
 *    whole and on screen whenever the station shows it (keys >= 40 px), no focusable text input, Hebrew only
 *
 * Every state is saved as test-results/screens/citadel-<name>@<w>.png for the fun review (R-FUN).
 * Setup uses only `state` / `setState` / `go` (no phase-2 hook), so the first-screen and hub tests run on every build;
 * the step walk needs `citadel.current` + `citadelTaps` + `citadelWrongTap` and says which one is missing.
 */
import { mkdirSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { test, expect, tid, latinLeaks, type Game } from './fixtures';
import { p2, CITADEL_STATIONS, CITADEL_TIERS, P2_TID, type StationTap } from './p2-helpers';
import type { CitadelStation, CitadelTier } from '../../src/core/types';
import { REGISTRY, knownProgress } from './helpers';

/** Known words: the arena plays only words the child knows (gameplay §1.1); without them it shows its empty state. */
const KNOWN_WORDS = REGISTRY.all().filter((c) => c.kind === 'word' && c.source !== 'parent').slice(0, 40).map((c) => c.id);

const OUT = 'test-results/screens';
const VIEWPORTS = [{ width: 360, height: 640 }, { width: 412, height: 915 }];

async function shot(game: Game, name: string, w: number): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  await game.page.screenshot({ path: `${OUT}/citadel-${name}@${w}.png` });
}

/** The word island with the citadel open: 3 keys, every station opened, optionally with stars everywhere. */
async function openCitadel(game: Game, o: { stars?: 0 | 3; seed?: number; fastClock?: boolean } = {}): Promise<void> {
  await game.open({ seed: o.seed ?? 7, fakeclock: o.fastClock });
  await game.page.evaluate(([ids, p]) => {
    const hg = (window as any).__hgram;
    const progress = { ...hg.state().progress };
    for (const id of ids as string[]) progress[id] = p;
    hg.setState({ progress });
  }, [KNOWN_WORDS, knownProgress(5)] as const);
  await game.setState((st) => {
    st.hearts = 5;
    const c = st.citadel;
    c.keys = 3;
    c.opened = ['bridge', 'duel', 'detective', 'forge', 'arena', 'scroll'];
  });
  if (o.stars) {
    await game.setState((st) => {
      const stars: Record<string, number[]> = {};
      for (const s of st.citadel.opened) stars[s] = [3, 3, 3];
      st.citadel.stars = stars;
      st.citadel.arenaBest = 500;
      st.citadel.scrollsWon = ['a'];
      st.citadel.seals = { a: ['bridge', 'duel', 'forge'] };
    });
  }
}

/**
 * The arena is a 3-minute run (ARENA.maxMs on the host's clock, gameplay §3.5): a clean run ends when the time is up.
 * Its clean run uses the manual clock run fast (5 s per 200 ms) with the timers off (no fuse to burn meanwhile).
 */
async function fastArena(game: Game): Promise<void> {
  await game.page.evaluate(() => {
    const hg = (window as any).__hgram;
    hg.setState({ settings: { ...hg.state().settings, timers: false } });
    setInterval(() => hg.clock.advance(5000), 200);
  });
}

const refill = (game: Game) => game.setState((st) => { st.hearts = 5; st.citadel.keys = 3; });

interface Probe { problems: string[]; keyboard: boolean }

/**
 * Layout problems of the screen that is on screen (the hub or a station host), as readable strings (empty = fine).
 * Everything the child sees must be inside the screen, not cut off by a clipping ancestor, and not under the keyboard.
 */
function probe(page: Page, o: { scrollOk?: boolean } = {}): Promise<Probe> {
  return page.evaluate((opts) => {
    const out: string[] = [];
    const vw = innerWidth;
    const vh = innerHeight;
    const root = (document.querySelector('[data-testid="ct-host"]') ?? document.querySelector('#ui')) as HTMLElement;
    const label = (el: Element) => `${el.tagName.toLowerCase()}[${el.getAttribute('data-testid') ?? (el as HTMLElement).className?.toString().slice(0, 28)}]`;
    const visible = (el: Element) => {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    const de = document.documentElement;
    if (Math.max(de.scrollWidth, document.body.scrollWidth) > vw + 1) out.push(`page scrolls sideways (${de.scrollWidth} > ${vw})`);
    if (!opts.scrollOk && Math.max(de.scrollHeight, document.body.scrollHeight) > vh + 1) out.push(`page scrolls vertically (${de.scrollHeight} > ${vh})`);
    // The duel's slow-mo (a 1.04x zoom of the ring, 2.4 s) and the knight knocked out of the ring are intended motion
    // (gameplay: the 3rd hit throws the knight out; the ring clips him and he fades). They are not layout, so the probe
    // skips the ring's scroll overflow, the ring and the knight while they play.
    const slowmo = !!document.querySelector('.cd-ring.cd-slowmo');
    for (const t of ['ct-stage', 'ct-host']) {
      const el = document.querySelector(`[data-testid="${t}"]`) as HTMLElement | null;
      if (!el) continue;
      if (slowmo && el.scrollWidth <= el.clientWidth + 12) continue;
      if (el.scrollWidth > el.clientWidth + 1) out.push(`${t} scrolls sideways (${el.scrollWidth} > ${el.clientWidth})`);
      if (!opts.scrollOk && el.scrollHeight > el.clientHeight + 1) out.push(`${t} scrolls vertically (${el.scrollHeight} > ${el.clientHeight})`);
    }
    if (document.querySelector('#ui input:not([type="hidden"]):not([disabled]), #ui textarea')) out.push('a focusable text input is on screen (the phone keyboard would open)');

    const kbSlot = document.querySelector('[data-testid="ct-kb-slot"]') as HTMLElement | null;
    const kbShown = !!kbSlot && visible(kbSlot) && kbSlot.children.length > 0;
    const kbTop = kbShown ? kbSlot!.getBoundingClientRect().top : null;
    if (kbShown) {
      const r = kbSlot!.getBoundingClientRect();
      if (r.left < -1 || r.right > vw + 1 || r.bottom > vh + 1) out.push(`the Hebrew keyboard is outside the screen (${Math.round(r.left)}..${Math.round(r.right)}, bottom ${Math.round(r.bottom)})`);
      for (const k of Array.from(kbSlot!.querySelectorAll('button'))) {
        const kr = k.getBoundingClientRect();
        if (kr.width === 0) continue;
        if (kr.height < 40 || kr.width < 24) out.push(`keyboard key ${label(k)} is ${Math.round(kr.width)}x${Math.round(kr.height)}`);
        if (kr.right > vw + 1 || kr.left < -1) out.push(`keyboard key ${label(k)} is outside the screen`);
      }
    }

    const flagged = new Set<string>();
    for (const el of Array.from(root.querySelectorAll('*'))) {
      if (!visible(el)) continue;
      if (el.closest('svg') && el.tagName !== 'svg') continue;
      if (kbSlot && kbSlot.contains(el)) continue;
      const r = el.getBoundingClientRect();
      const hasText = Array.from(el.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim() !== '');
      if (!(hasText || el.hasAttribute('data-testid') || el.matches('button'))) continue;
      const ring = el.closest('.cd-ring');
      if (ring && (ring.classList.contains('cd-slowmo') || (ring.getAttribute('data-knight') === 'out' && el.closest('.cd-knight')))) continue;
      if (slowmo && el.classList.contains('cd-ring')) continue;
      if (r.right > vw + 1 || r.left < -1) flagged.add(`${label(el)} outside the screen [${Math.round(r.left)}..${Math.round(r.right)}] of ${vw}`);
      if (!opts.scrollOk && r.bottom > vh + 1) flagged.add(`${label(el)} below the fold (${Math.round(r.bottom)} > ${vh})`);
      if (kbTop !== null && r.bottom > kbTop + 1 && r.top < kbTop - 1 && el.matches('button, [data-testid]')) flagged.add(`${label(el)} reaches under the keyboard (${Math.round(r.bottom)} > ${Math.round(kbTop)})`);
      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
        const cs = getComputedStyle(a);
        const cx = cs.overflowX === 'hidden' || cs.overflowX === 'clip';
        const cy = cs.overflowY === 'hidden' || cs.overflowY === 'clip';
        if (!cx && !cy) continue;
        const ar = a.getBoundingClientRect();
        if (cx && (r.right > ar.right + 1.5 || r.left < ar.left - 1.5)) flagged.add(`${label(el)} is cut off by ${label(a)} (x ${Math.round(r.left)}..${Math.round(r.right)} vs ${Math.round(ar.left)}..${Math.round(ar.right)})`);
        if (cy && (r.bottom > ar.bottom + 1.5 || r.top < ar.top - 1.5)) flagged.add(`${label(el)} is cut off by ${label(a)} (y ${Math.round(r.top)}..${Math.round(r.bottom)} vs ${Math.round(ar.top)}..${Math.round(ar.bottom)})`);
      }
      if (hasText && el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).overflowX !== 'visible' && el.clientWidth > 0) flagged.add(`${label(el)} clips its own text (${el.scrollWidth} > ${el.clientWidth})`);
      if (el.matches('button') && (r.height < 40 || r.width < 40)) flagged.add(`${label(el)} is a ${Math.round(r.width)}x${Math.round(r.height)} tap target`);
    }
    out.push(...flagged);
    return { problems: out, keyboard: kbShown };
  }, o);
}

type Seen = Map<string, Set<string>>;
const note = (seen: Seen, what: string, state: string, list: string[]) => list.forEach((p) => {
  const key = `${what}: ${p}`;
  (seen.get(key) ?? seen.set(key, new Set()).get(key)!).add(state);
});
const report = (seen: Seen): string[] => [...seen].map(([k, s]) => `${k}  [${[...s].join(', ')}]`);

/**
 * Layout is judged at rest: wait (up to 3.5 s) until no finite animation or transition is running (a hit's shake, the duel's
 * slow-mo zoom, the knight flying out of the ring). Infinite loops (idle bobbing) do not count.
 */
async function settle(page: Page): Promise<void> {
  await page.waitForFunction(() => document.getAnimations().every((a) => {
    const t = a.effect?.getComputedTiming();
    return a.playState !== 'running' || !t || t.iterations === Infinity || (t.endTime as number) < 80;
  }), null, { timeout: 3500, polling: 50 }).catch(() => undefined);
}

async function check(game: Game, what: string, state: string, seen: Seen, o: { scrollOk?: boolean } = {}): Promise<Probe> {
  await settle(game.page);
  const r = await probe(game.page, o);
  note(seen, what, state, r.problems);
  note(seen, what, state, (await latinLeaks(game.page)).map((l) => `Latin: ${l}`));
  return r;
}

/** Wait until the station has drawn its first step. */
async function stationReady(page: Page): Promise<void> {
  // attached, not visible: the arena opens the word exercise overlay at once, and the screen under an open overlay is
  // hidden on purpose (styles.css, one layer at a time)
  await page.locator(tid(P2_TID.ctHost)).waitFor({ state: 'attached', timeout: 15_000 });
  await page.waitForFunction(() => {
    const st = document.querySelector('[data-testid="ct-stage"]');
    return !!st && st.children.length > 0 && st.getBoundingClientRect().height > 40;
  }, null, { timeout: 15_000 });
  await page.waitForTimeout(500);
}

const STATION_TIERS: Array<[CitadelStation, CitadelTier]> = CITADEL_STATIONS.flatMap((s) => CITADEL_TIERS.map((t) => [s, t] as [CitadelStation, CitadelTier]));

test.describe('citadel layout', () => {
  for (const vp of VIEWPORTS) {
    test.describe(`${vp.width}x${vp.height}`, () => {
      test.beforeEach(async ({ page }) => { await page.setViewportSize(vp); });

      test('the hub fits: closed, opened with no stars, opened with every star, a tier picked, a locked reason', async ({ game, page }) => {
        test.setTimeout(120_000);
        const seen: Seen = new Map();
        await openCitadel(game);
        await game.setState((st) => { st.citadel.keys = 0; st.citadel.opened = ['bridge']; });
        await game.go('citadel');
        await page.waitForTimeout(500);
        await check(game, 'hub', 'one station, no keys', seen, { scrollOk: true });
        await shot(game, 'hub-closed', vp.width);

        await refill(game);
        await game.setState((st) => { st.citadel.opened = ['bridge', 'duel', 'detective', 'forge', 'arena', 'scroll']; });
        await game.go('citadel');
        await page.waitForTimeout(500);
        await check(game, 'hub', 'every station, 3 keys', seen, { scrollOk: true });
        await shot(game, 'hub-open', vp.width);

        for (const [s, t] of [['arena', 'diamond'], ['scroll', 'iron'], ['detective', 'diamond']] as Array<[CitadelStation, CitadelTier]>) {
          await page.locator(tid(P2_TID.citadelStation(s))).tap();
          await page.locator(tid(P2_TID.citadelTier(t))).tap();
          await page.waitForTimeout(350);
          await check(game, `hub ${s}/${t}`, 'selected', seen, { scrollOk: true });
          await shot(game, `hub-${s}-${t}`, vp.width);
          const start = page.locator(tid(P2_TID.citadelStart));
          expect(await start.count(), 'the start button is on the hub').toBe(1);
          const r = await start.boundingBox();
          expect(r && r.height >= 48, `the start button is at least 48 px tall (${r?.height})`).toBe(true);
        }

        await openCitadel(game, { stars: 3 });
        await game.go('citadel');
        await page.waitForTimeout(500);
        await check(game, 'hub', 'every star, seals, arena best', seen, { scrollOk: true });
        await shot(game, 'hub-full', vp.width);
        expect(report(seen)).toEqual([]);
      });

      for (const station of CITADEL_STATIONS) {
        test(`${station}: the first screen of every tier fits (stone, iron, diamond)`, async ({ game, page }) => {
          test.setTimeout(120_000);
          const seen: Seen = new Map();
          await openCitadel(game);
          for (const tier of CITADEL_TIERS) {
            await refill(game);
            await game.go('citadel-station', { station, tier });
            await stationReady(page);
            const r = await check(game, `${station}/${tier}`, 'first step', seen);
            await shot(game, `${station}-${tier}`, vp.width);
            // the host frame itself: 3 lanterns lit, the Hebrew title, the tier chip
            expect(await page.locator('[data-testid^="ct-lantern-"][data-lit="true"]').count(), `${station}/${tier}: 3 lit lanterns`).toBe(3);
            // textContent: under an open exercise overlay (the arena) the screen is hidden on purpose (styles.css, one layer at a time)
            expect(((await page.locator(tid('ct-title')).textContent()) ?? '').trim().length, `${station}/${tier}: a title`).toBeGreaterThan(1);
            void r;
          }
          expect(report(seen)).toEqual([]);
        });

        test(`${station}: every step of a clean run, a wrong tap, and the summary fit (real taps)`, async ({ game, page }) => {
          test.setTimeout(300_000);
          const seen: Seen = new Map();
          await openCitadel(game, { fastClock: station === 'arena' });
          if (station === 'arena') await fastArena(game);
          const pp = p2(game);
          await pp.requireHooks('citadel.current', 'citadelTaps', 'citadelWrongTap');
          let keyboardSeen = false;
          const shotSteps = new Set<string>();
          for (const tier of ['stone', 'diamond'] as CitadelTier[]) {
            await refill(game);
            // diamond opens after 2 stars at iron (core openTiers): open it, keep stone's best as it is
            if (tier === 'diamond') {
              await game.page.evaluate((s) => {
                const hg = (window as any).__hgram;
                const c = hg.state().citadel;
                c.stars[s] = [Math.max(2, c.stars[s]?.[0] ?? 0), 2, c.stars[s]?.[2] ?? 0];
                hg.setState({ citadel: c });
              }, station);
            }
            const run = await pp.playStationByTaps(station, tier, {
              onStep: async (info: { step: string }, taps: StationTap[]) => {
                void taps;
                const kind = info.step.replace(/\d+/g, 'N');
                const r = await check(game, `${station}/${tier}`, `step ${info.step}`, seen);
                keyboardSeen ||= r.keyboard;
                if (!shotSteps.has(`${tier}-${kind}`)) {
                  shotSteps.add(`${tier}-${kind}`);
                  await shot(game, `${station}-${tier}-${kind}`, vp.width);
                }
              },
            });
            expect(run.summaryShown, `${station}/${tier}: the run reached its summary (steps: ${run.steps.join(',')})`).toBe(true);
            await page.waitForTimeout(400);
            await check(game, `${station}/${tier}`, 'summary', seen, { scrollOk: true });
            await shot(game, `${station}-${tier}-summary`, vp.width);
          }
          if (station === 'bridge' || station === 'forge' || station === 'arena') void keyboardSeen;
          expect(report(seen)).toEqual([]);
        });

        test(`${station}: a wrong tap and the last lantern going out fit`, async ({ game, page }) => {
          test.setTimeout(180_000);
          const seen: Seen = new Map();
          await openCitadel(game);
          const pp = p2(game);
          await pp.requireHooks('citadel.current', 'citadelTaps', 'citadelWrongTap');
          await refill(game);
          await game.go('citadel-station', { station, tier: 'iron' });
          await stationReady(page);
          const wrong = await pp.citadelWrongTap();
          if (wrong) {
            await page.locator(tid(wrong.testid)).first().tap();
            await page.waitForTimeout(700); // past the bridge's 0.52 s "plop" (the block falls into the lava, §3.1)
            await check(game, station, 'after a wrong tap', seen);
            await shot(game, `${station}-wrong`, vp.width);
          }
          // one wrong tap at a time: a wrong answer can take several (the arena's tiles then ✔, the scroll's letter then ✔)
          for (let i = 0; i < 80 && !(await page.locator(tid(P2_TID.ctSummary)).count()); i++) {
            const w = await pp.citadelWrongTap();
            if (!w) { await page.waitForTimeout(200); continue; }
            await page.locator(tid(w.testid)).first().tap();
            await page.waitForTimeout(250);
          }
          await page.locator(tid(P2_TID.ctSummary)).waitFor({ timeout: 10_000 });
          await page.waitForTimeout(500);
          await check(game, station, 'out of lanterns (summary)', seen, { scrollOk: true });
          await shot(game, `${station}-out-of-lanterns`, vp.width);
          expect(report(seen)).toEqual([]);
        });
      }

      test('the leave dialog fits and is Hebrew', async ({ game, page }) => {
        const seen: Seen = new Map();
        await openCitadel(game);
        await game.go('citadel-station', { station: 'duel', tier: 'stone' });
        await stationReady(page);
        await page.locator('.screen-header button, [data-testid="back"]').first().tap();
        await page.locator(tid('ct-leave')).waitFor({ timeout: 5000 });
        await page.waitForTimeout(300);
        await check(game, 'leave dialog', 'open', seen, { scrollOk: true });
        await shot(game, 'leave-dialog', vp.width);
        for (const t of ['ct-leave-stay', 'ct-leave-go']) {
          const b = await page.locator(tid(t)).boundingBox();
          expect(b && b.height >= 48 && b.width >= 48, `${t} is a real tap target (${JSON.stringify(b)})`).toBe(true);
        }
        expect(report(seen)).toEqual([]);
      });
    });
  }
});

void STATION_TIERS;
