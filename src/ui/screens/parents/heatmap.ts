/**
 * The multiplication heat map for the parents' math screen (screens-dev #2, P1 + P2): an 8×8 grid for 2…9 plus a
 * ×10 strip (10×2 … 10×10, the corner of the game's 10×10 table). Both use ten columns, so a strip cell sits right
 * under its grid column and 10×10 sits in the grid's empty tenth column.
 * Cells are plain images (not buttons): at 360 px a cell is about 30 px (the grid bleeds 10 px into the panel's padding and uses a 2 px gap to get there), below the 48 px tap rule, so nothing in
 * here is tappable. Colour is never the only signal: every state has its own glyph and a Hebrew aria-label.
 * Numbers are laid out left to right, like a notebook, inside the RTL page.
 *
 * Its styles (and the other math-screen ones) are injected once by ensureParentMathStyles(), so the parents' area
 * stylesheet is untouched. Logical properties only.
 */
import { MATH_COMMON } from '../../../i18n/math/common';
import { MATH_PARENT } from '../../../i18n/math/parent';
import { FACT_MAX, FACT_MIN, type FactCellState, type HeatCell, type HeatMap } from './math-logic';
import { h } from './parent-dom';

const STYLE_ID = 'pm-styles';

const CSS = `
.pm-grid { display: grid; grid-template-columns: repeat(10, minmax(0, 1fr)); gap: 2px; inline-size: calc(100% + 20px); max-inline-size: 420px; margin-inline: -10px; }
.pm-head { display: grid; place-items: center; font-size: 14px; font-weight: 700; color: #f4efe0; font-variant-numeric: tabular-nums; min-inline-size: 0; }
.pm-cell { aspect-ratio: 1; display: grid; place-items: center; min-inline-size: 0; font-size: 15px; font-weight: 700; line-height: 1; color: #fff; border-radius: 3px; border: 2px solid rgba(0, 0, 0, 0.5); background: #2b2e36; }
.pm-cell[data-state="learned"] { background: var(--pa-green); border-color: var(--pa-green-lo); }
.pm-cell[data-state="in-progress"] { background: var(--pa-amber); border-color: #8a6a1f; color: #1b1608; }
.pm-cell[data-state="recent-miss"] { background: var(--pa-red); border-color: var(--pa-red-lo); }
.pm-cell[data-state="unseen"] { background: #2b2e36; border-color: #1b1c20; }
.pm-strip-title { margin: 6px 0 0; font-size: 15px; font-weight: 700; color: #f4efe0; text-align: start; }
.pm-legend { display: flex; flex-wrap: wrap; gap: 6px 14px; margin: 0; padding: 0; list-style: none; }
.pm-legend li { display: flex; align-items: center; gap: 6px; font-size: 14px; }
.pm-legend .pm-cell { inline-size: 22px; block-size: 22px; aspect-ratio: auto; font-size: 13px; flex: none; }
.pm-chips { display: flex; flex-wrap: wrap; gap: 6px; margin: 0; padding: 0; list-style: none; }
.pm-chip { padding: 4px 10px; border-radius: 12px; background: var(--pa-red-lo); color: #f4e4de; font-size: 15px; font-weight: 700; font-variant-numeric: tabular-nums; }
.pm-chip.is-info { background: var(--pa-stone-lo); color: #e8e6e0; font-weight: 400; font-size: 14px; }
.pm-islands { display: grid; gap: 8px; }
.pm-island { display: flex; flex-direction: column; gap: 6px; padding: 10px; background: #14161b; border: 2px solid var(--pa-panel-hi); border-radius: 4px; }
.pm-island[data-current="true"] { border-color: var(--pa-amber); }
.pm-island[data-visited="false"] { opacity: 0.8; }
.pm-island-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.pm-island-name { margin: 0; font-size: 18px; font-weight: 700; color: #f4efe0; }
.pm-badge { padding: 2px 8px; border-radius: 10px; background: var(--pa-stone-lo); color: #e8e6e0; font-size: 12px; }
.pm-badge.is-here { background: var(--pa-green-lo); color: #e6f4de; }
.pm-line { margin: 0; font-size: 15px; }
.pm-skill { border: 2px solid var(--pa-panel-hi); border-radius: 4px; background: #14161b; }
.pm-skill > summary { display: flex; align-items: center; gap: 8px; min-block-size: 48px; padding: 8px 12px; cursor: pointer; list-style: none; }
.pm-skill > summary::-webkit-details-marker { display: none; }
.pm-skill > summary::after { content: "‹"; margin-inline-start: auto; font-size: 24px; color: var(--pa-dim); transition: transform 0.15s; }
.pm-skill[open] > summary::after { transform: rotate(-90deg); }
.pm-skill-title { font-size: 16px; font-weight: 700; color: #f4efe0; overflow-wrap: anywhere; }
.pm-skill-count { font-size: 13px; color: var(--pa-dim); margin-inline-start: 8px; }
.pm-levels { margin: 0; padding: 0 12px 10px; list-style: none; display: flex; flex-direction: column; gap: 6px; }
.pm-level { display: flex; flex-direction: column; gap: 3px; padding: 8px 10px; border-radius: 3px; background: #1b1e25; border-inline-start: 5px solid #3b3f4a; }
.pm-level[data-status="learned"] { border-inline-start-color: var(--pa-green); }
.pm-level[data-status="learning"] { border-inline-start-color: var(--pa-amber); }
.pm-level-name { font-size: 15px; overflow-wrap: anywhere; }
.pm-level-meta { display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: 13px; color: var(--pa-dim); }
.pm-status { font-weight: 700; }
.pm-level[data-status="learned"] .pm-status { color: var(--pa-green-hi); }
.pm-level[data-status="learning"] .pm-status { color: var(--pa-amber); }
.pm-ltr { direction: ltr; unicode-bidi: isolate; display: inline-block; }
.pm-level-area { color: #9fb2c8; }
.pm-stats { display: flex; flex-wrap: wrap; gap: 6px; margin: 0; padding: 0; list-style: none; }
.pm-stat { padding: 4px 10px; border-radius: 12px; background: var(--pa-stone-lo); color: #e8e6e0; font-size: 14px; }
.pm-stat.is-stone { border-inline-start: 6px solid #9a9ca3; }
.pm-stat.is-iron { border-inline-start: 6px solid #d8d0c4; }
.pm-stat.is-gold { border-inline-start: 6px solid var(--pa-amber); }
.pm-stat.is-good { background: var(--pa-green-lo); color: #e6f4de; }
.pm-stat.is-warn { background: var(--pa-red-lo); color: #f4e4de; }
.pm-meter-line { display: flex; flex-direction: column; gap: 4px; }
.pm-stations { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 8px; }
.pm-station { display: flex; flex-direction: column; gap: 6px; padding: 8px 10px; border-radius: 3px; background: #1b1e25; border-inline-start: 5px solid #3b3f4a; }
.pm-station[data-opened="true"] { border-inline-start-color: var(--pa-green); }
.pm-station-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.pm-station-name { font-size: 16px; font-weight: 700; color: #f4efe0; }
.pm-tiers { display: flex; flex-wrap: wrap; gap: 6px; }
.pm-tier { padding: 2px 8px; border-radius: 10px; background: #14161b; border: 1px solid var(--pa-panel-hi); font-size: 14px; color: #e8e6e0; white-space: nowrap; }
.pm-stars { color: var(--pa-amber); letter-spacing: 1px; }
`;

/** Adds the math screens' stylesheet to the page once. */
export function ensureParentMathStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const el = document.createElement('style');
  el.id = STYLE_ID;
  el.textContent = CSS;
  document.head.append(el);
}

export const GLYPH: Record<FactCellState, string> = {
  learned: '✓',
  'in-progress': '…',
  'recent-miss': '✗',
  unseen: '',
};

const STATES: readonly FactCellState[] = ['learned', 'in-progress', 'recent-miss', 'unseen'];

function cellEl(c: HeatCell, testid: string): HTMLElement {
  const label = MATH_PARENT.heat.cellAria(c.a, c.b, MATH_PARENT.heat.state[c.state]);
  return h('div', {
    class: 'pm-cell', role: 'img', 'aria-label': label, 'data-testid': testid, 'data-fact': c.id, 'data-state': c.state,
  }, GLYPH[c.state]);
}

const head = (text: string): HTMLElement => h('span', { class: 'pm-head', 'aria-hidden': 'true' }, text);

/** The grid: a corner and the column numbers 2…9, then one row per first factor (a spacer keeps the tenth column free). */
export function buildHeatGrid(map: HeatMap): HTMLElement {
  const nums = Array.from({ length: FACT_MAX - FACT_MIN + 1 }, (_, i) => FACT_MIN + i);
  const grid = h('div', { class: 'pm-grid', dir: 'ltr', 'data-testid': 'heat-grid', role: 'group', 'aria-label': MATH_PARENT.heat.gridAria });
  grid.append(head('×'), ...nums.map((n) => head(String(n))));
  grid.append(h('span', { class: 'pm-head', 'aria-hidden': 'true' }));
  map.rows.forEach((row, i) => {
    grid.append(head(String(nums[i])), ...row.map((c) => cellEl(c, `heat-${c.a}-${c.b}`)), h('span', { class: 'pm-head', 'aria-hidden': 'true' }));
  });
  return grid;
}

/** The ×10 strip (10×2 … 10×10), aligned under the grid's columns. */
export function buildHeatStrip(map: HeatMap): HTMLElement {
  const strip = h('div', { class: 'pm-grid', dir: 'ltr', 'data-testid': 'heat-strip', role: 'group', 'aria-label': MATH_PARENT.heat.stripAria });
  strip.append(head('10×'), ...map.strip.map((c) => cellEl(c, `heat-x10-${c.b}`)));
  return strip;
}

export function buildLegend(): HTMLElement {
  return h('ul', { class: 'pm-legend', 'data-testid': 'heat-legend', 'aria-label': MATH_PARENT.heat.legendTitle },
    ...STATES.map((st) => h('li', { 'data-testid': `legend-${st}` },
      h('span', { class: 'pm-cell', 'data-state': st, 'aria-hidden': 'true' }, GLYPH[st]),
      h('span', null, MATH_PARENT.heat.state[st]))));
}

/** "6×7" as a left-to-right chip (an RTL line would show it as 7×6). */
export function factChip(c: HeatCell): HTMLElement {
  return h('li', { class: 'pm-chip', 'data-testid': `practice-${c.id}` }, h('span', { class: 'pm-ltr' }, `${c.a}×${c.b}`));
}

/** The whole heat-map section body (title and panel are the screen's). */
export function buildHeatSection(map: HeatMap, openGroups: readonly ('A' | 'B' | 'C')[]): HTMLElement[] {
  const total = (c: HeatMap['tableCounts']) => c.learned + c['in-progress'] + c['recent-miss'] + c.unseen;
  return [
    h('p', { class: 'pa-hint' }, MATH_PARENT.heat.help),
    h('p', { class: 'pa-text', 'data-testid': 'heat-summary' }, MATH_PARENT.heat.learnedOf(map.tableCounts.learned, total(map.tableCounts))),
    buildHeatGrid(map),
    h('h3', { class: 'pm-strip-title' }, MATH_PARENT.heat.stripTitle),
    buildHeatStrip(map),
    h('p', { class: 'pa-hint', 'data-testid': 'heat-strip-summary' }, MATH_PARENT.heat.stripLearned(map.stripCounts.learned, total(map.stripCounts))),
    buildLegend(),
    h('h3', { class: 'pm-strip-title' }, MATH_PARENT.heat.practiceTitle),
    map.practice.length === 0
      ? h('p', { class: 'pa-empty', 'data-testid': 'heat-practice-empty' }, MATH_PARENT.heat.practiceNone)
      : h('ul', { class: 'pm-chips', 'data-testid': 'heat-practice' }, ...map.practice.map(factChip)),
    h('h3', { class: 'pm-strip-title' }, MATH_PARENT.heat.groupsTitle),
    h('p', { class: 'pa-hint' }, MATH_PARENT.heat.groupsHelp),
    h('ul', { class: 'pm-chips', 'data-testid': 'heat-groups' },
      ...openGroups.map((g) => h('li', { class: 'pm-chip is-info', 'data-testid': `group-${g}` }, MATH_COMMON.factGroups[g]))),
  ];
}
