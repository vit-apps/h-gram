/**
 * parent-math: the parents' view of the math island and the citadel (screens-dev #2, P1 + P2).
 * Per island (bosses, current biome, boss meter), per skill (the twelve skills of phase 2: every level with its step,
 * review box, last seen, area and the highest learned level in words), the multiplication table in the game (stones,
 * rows, cracks, and the button that shows the child's view), the 2…9 heat map with the ×10 strip (10×10 included),
 * and the citadel (stations, stars per tier, keys, gold seals).
 * Read-only: nothing here writes to the save. Registered as 'parent-math' by the lead (A1).
 *
 * data-testid: math-back, math-islands, island-{word|math}(-here|-unvisited|-bosses|-biome|-boss|-boss-beaten),
 * math-skills, skill-{skill}(-summary|-title), level-{level}, math-table, table-lit, table-rows, table-tier-{stone|iron|gold},
 * table-ready, table-cracked, table-complete, table-gold, table-empty, math-table-child-view, math-heatmap, heat-*,
 * math-citadel, citadel-hint, citadel-opened, citadel-stars-total, citadel-keys, citadel-seals, citadel-seals-started,
 * citadel-arena, citadel-scrolls, citadel-families, citadel-crowns, citadel-station-{station}, citadel-stars-{station}-{tier}.
 */
import { openFactGroups } from '../../../core/math-progression';
import { CITADEL_STATIONS, CITADEL_TIERS } from '../../../core/types';
import { CITADEL_COMMON } from '../../../i18n/citadel/common';
import { BIOME_NAMES } from '../../../i18n/he-game';
import { HE_PARENT } from '../../../i18n/he-parent';
import { MATH_COMMON } from '../../../i18n/math/common';
import { MATH_PARENT } from '../../../i18n/math/parent';
import { buildHeatSection, ensureParentMathStyles } from './heatmap';
import {
  buildHeatMap, citadelSummary, daysSince, islandRows, skillRows, tableSummary,
  type CitadelStationRow, type CitadelSummary, type IslandRow, type LevelRow, type SkillRow, type TableSummary,
} from './math-logic';
import { h, parentScreen, topBar } from './parent-dom';

function islandCard(row: IslandRow): HTMLElement {
  const name = MATH_COMMON.islands[row.island];
  const id = `island-${row.island}`;
  const meter = (ready: number, needed: number) =>
    h('div', {
      class: 'pa-meter', role: 'progressbar', 'aria-label': MATH_PARENT.islands.bossMeterLabel(ready, needed),
      'aria-valuemin': 0, 'aria-valuemax': needed, 'aria-valuenow': ready,
    }, h('div', { class: 'pa-meter-fill', style: `inline-size:${needed > 0 ? Math.round((Math.min(ready, needed) / needed) * 100) : 0}%` }));

  return h('article', { class: 'pm-island', 'data-testid': id, 'data-current': String(row.current), 'data-visited': String(row.visited) },
    h('header', { class: 'pm-island-head' },
      h('h3', { class: 'pm-island-name' }, name),
      row.current && h('span', { class: 'pm-badge is-here', 'data-testid': `${id}-here` }, MATH_PARENT.islands.here),
      !row.visited && h('span', { class: 'pm-badge', 'data-testid': `${id}-unvisited` }, MATH_PARENT.islands.notVisited)),
    row.visited && h('p', { class: 'pm-line', 'data-testid': `${id}-bosses` }, MATH_PARENT.islands.bosses(row.beaten, row.biomesTotal)),
    // an area this build does not know (a newer save) is left out, never shown as an empty or raw name
    row.visited && row.currentBiome && BIOME_NAMES[row.currentBiome] && h('p', { class: 'pm-line', 'data-testid': `${id}-biome` },
      MATH_PARENT.islands.currentBiome(BIOME_NAMES[row.currentBiome])),
    row.visited && row.boss && h('div', { 'data-testid': `${id}-boss` },
      h('p', { class: 'pm-line' }, MATH_PARENT.islands.bossProgress(row.boss.ready, row.boss.needed)),
      meter(row.boss.ready, row.boss.needed)),
    row.visited && row.currentBeaten && h('p', { class: 'pm-line', 'data-testid': `${id}-boss-beaten` }, MATH_PARENT.islands.bossBeaten),
  );
}

function levelItem(l: LevelRow, now: number): HTMLElement {
  const phrase = MATH_COMMON.levelPhrase(l.id);
  const statusText = MATH_PARENT.status[l.status];
  const area = (MATH_COMMON.biomeNames as Record<string, string | undefined>)[l.biome];
  return h('li', {
    class: 'pm-level', 'data-testid': `level-${l.id}`, 'data-status': l.status, 'aria-label': MATH_PARENT.levelRowAria(phrase, statusText),
  },
  h('span', { class: 'pm-level-name' }, phrase),
  h('span', { class: 'pm-level-meta' },
    h('span', { class: 'pm-status' }, statusText),
    area && h('span', { class: 'pm-level-area' }, MATH_PARENT.skills.levelArea(area)),
    l.step && h('span', null, MATH_PARENT.steps[l.step]),
    l.box !== null && h('span', null, MATH_PARENT.box(l.box)),
    l.lastSeen !== null && h('span', null, MATH_PARENT.lastSeen(daysSince(l.lastSeen, now)))));
}

function skillBlock(row: SkillRow, now: number): HTMLElement {
  const id = `skill-${row.skill}`;
  return h('details', { class: 'pm-skill', 'data-testid': id, open: row.started },
    h('summary', { 'data-testid': `${id}-summary` },
      h('span', { class: 'pm-skill-title', 'data-testid': `${id}-title` }, MATH_COMMON.skillProgress(row.skill, row.highestLearned)),
      h('span', { class: 'pm-skill-count' }, MATH_PARENT.skills.levelsLearned(row.learnedCount, row.levels.length))),
    h('ul', { class: 'pm-levels' }, ...row.levels.map((l) => levelItem(l, now))));
}

// ───────────── the multiplication table in the game ─────────────

function tablePanel(t: TableSummary | null, goChild: () => void): HTMLElement | null {
  if (!t) return null;
  const tierChips = (['stone', 'iron', 'gold'] as const).map((k) =>
    h('li', { class: `pm-stat is-${k}`, 'data-testid': `table-tier-${k}` }, MATH_PARENT.table.tierCount(MATH_PARENT.table.tiers[k], t.counts[k])));
  return h('section', { class: 'pa-panel', 'data-testid': 'math-table' },
    h('h2', { class: 'pa-h2' }, MATH_PARENT.table.title),
    h('p', { class: 'pa-hint' }, MATH_PARENT.table.help),
    t.started
      ? h('div', { class: 'pm-meter-line' },
        h('p', { class: 'pa-text', 'data-testid': 'table-lit' }, MATH_PARENT.table.lit(t.lit, t.cells)),
        h('div', {
          class: 'pa-meter', role: 'progressbar', 'aria-label': MATH_PARENT.table.lit(t.lit, t.cells),
          'aria-valuemin': 0, 'aria-valuemax': t.cells, 'aria-valuenow': t.lit,
        }, h('div', { class: 'pa-meter-fill', style: `inline-size:${t.cells > 0 ? Math.round((t.lit / t.cells) * 100) : 0}%` })),
        h('p', { class: 'pa-text', 'data-testid': 'table-rows' }, MATH_PARENT.table.rows(t.rowsCrafted, t.rowsTotal)),
        h('ul', { class: 'pm-stats', 'aria-label': MATH_PARENT.table.title }, ...tierChips,
          t.readyRows.length > 0 && h('li', { class: 'pm-stat is-good', 'data-testid': 'table-ready' }, MATH_PARENT.table.ready(t.readyRows.length)),
          t.cracked > 0 && h('li', { class: 'pm-stat is-warn', 'data-testid': 'table-cracked' }, MATH_PARENT.table.cracked(t.cracked)),
          t.complete && h('li', { class: 'pm-stat is-good', 'data-testid': 'table-complete' }, MATH_PARENT.table.complete),
          t.gold && h('li', { class: 'pm-stat is-good', 'data-testid': 'table-gold' }, MATH_PARENT.table.gold)))
      : h('p', { class: 'pa-empty', 'data-testid': 'table-empty' }, MATH_PARENT.table.notStarted),
    h('button', { class: 'pa-btn pa-btn-primary pa-btn-wide', type: 'button', 'data-testid': 'math-table-child-view', onclick: goChild },
      MATH_PARENT.table.viewChild),
    h('p', { class: 'pa-hint' }, MATH_PARENT.table.viewChildHelp));
}

// ───────────── the citadel ─────────────

function stationItem(r: CitadelStationRow): HTMLElement {
  const name = CITADEL_COMMON.stations[r.station];
  const status = r.opened ? MATH_PARENT.citadel.opened : MATH_PARENT.citadel.locked;
  const detail = r.station === 'scroll'
    ? (r.opened || r.won > 0) && h('span', { class: 'pa-hint', 'data-testid': 'citadel-scrolls' }, MATH_PARENT.citadel.scrolls(r.won, r.wonOf))
    : r.opened && h('span', { class: 'pa-hint', 'data-testid': `citadel-stars-${r.station}` }, MATH_PARENT.citadel.stationStars(r.starTotal, r.starMax));
  return h('li', {
    class: 'pm-station', 'data-testid': `citadel-station-${r.station}`, 'data-opened': String(r.opened),
    'aria-label': MATH_PARENT.citadel.stationAria(name, status),
  },
  h('div', { class: 'pm-station-head' },
    h('span', { class: 'pm-station-name' }, name),
    h('span', { class: `pm-badge${r.opened ? ' is-here' : ''}` }, status),
    detail),
  r.starMax > 0 && r.opened && h('div', { class: 'pm-tiers' }, ...CITADEL_TIERS.map((tier, i) =>
    h('span', {
      class: 'pm-tier', role: 'img', 'data-testid': `citadel-stars-${r.station}-${tier}`,
      'aria-label': MATH_PARENT.citadel.tierStarsAria(CITADEL_COMMON.tiers[tier], r.stars[i] as number),
    }, h('span', { 'aria-hidden': 'true' }, MATH_PARENT.citadel.tierStars(CITADEL_COMMON.tiers[tier], r.stars[i] as number))))));
}

function citadelPanel(c: CitadelSummary | null): HTMLElement | null {
  if (!c) return null;
  return h('section', { class: 'pa-panel', 'data-testid': 'math-citadel' },
    h('h2', { class: 'pa-h2' }, MATH_PARENT.citadel.title),
    h('p', { class: 'pa-hint' }, MATH_PARENT.citadel.help),
    c.openedCount === 0 && h('p', { class: 'pa-empty', 'data-testid': 'citadel-hint' }, MATH_PARENT.citadel.howToOpen),
    h('ul', { class: 'pm-stats' },
      h('li', { class: 'pm-stat', 'data-testid': 'citadel-opened' }, MATH_PARENT.citadel.openedCount(c.openedCount, CITADEL_STATIONS.length)),
      h('li', { class: 'pm-stat', 'data-testid': 'citadel-stars-total' }, MATH_PARENT.citadel.starsTotal(c.stars, c.starsMax)),
      c.crowns.length > 0 && h('li', { class: 'pm-stat is-good', 'data-testid': 'citadel-crowns' }, MATH_PARENT.citadel.crowns(c.crowns.length)),
      h('li', { class: 'pm-stat', 'data-testid': 'citadel-keys' }, MATH_PARENT.citadel.keys(c.keys))),
    h('ul', { class: 'pm-stations' }, ...c.stations.map(stationItem)),
    h('ul', { class: 'pm-stats' },
      h('li', { class: 'pm-stat is-gold', 'data-testid': 'citadel-seals' }, MATH_PARENT.citadel.sealed(c.sealed)),
      c.sealsStarted > 0 && h('li', { class: 'pm-stat', 'data-testid': 'citadel-seals-started' }, MATH_PARENT.citadel.sealsStarted(c.sealsStarted)),
      h('li', { class: 'pm-stat', 'data-testid': 'citadel-arena' }, MATH_PARENT.citadel.arena(c.arenaBest)),
      c.families > 0 && h('li', { class: 'pm-stat', 'data-testid': 'citadel-families' }, MATH_PARENT.citadel.families(c.families))),
    h('p', { class: 'pa-hint' }, MATH_PARENT.citadel.sealHelp),
    h('p', { class: 'pa-hint' }, MATH_PARENT.citadel.keysHelp));
}

/** How many scrolls the content has, when the registry can tell (a stub without a citadel just says nothing). */
function scrollsTotal(ctx: { content: { citadel?: () => { scrolls?: readonly unknown[] } } }): number | undefined {
  try {
    const n = ctx.content.citadel?.().scrolls?.length;
    return typeof n === 'number' && n > 0 ? n : undefined;
  } catch {
    return undefined;
  }
}

export const parentMathScreen = parentScreen(({ el, ctx }) => {
  ensureParentMathStyles();
  const st = ctx.store.get();
  const now = ctx.now();
  const cat = ctx.math.catalog();

  const [wordRow, mathRow] = islandRows(st, { mathCatalog: cat, wordContent: ctx.content.all(), wordBiomes: ctx.content.biomes() });
  const skills = skillRows(st.progress, cat);
  const heat = buildHeatMap(st, now);

  el.append(
    topBar(MATH_PARENT.title, HE_PARENT.common.backToParents, () => void ctx.router.go('parent-home'), 'math-back'),
    h('main', { class: 'pa-main' },
      h('p', { class: 'pa-text pa-sub' }, MATH_PARENT.intro),
      h('section', { class: 'pa-panel', 'data-testid': 'math-islands' },
        h('h2', { class: 'pa-h2' }, MATH_PARENT.islands.title),
        h('div', { class: 'pm-islands' }, islandCard(wordRow), islandCard(mathRow))),
      h('section', { class: 'pa-panel', 'data-testid': 'math-skills' },
        h('h2', { class: 'pa-h2' }, MATH_PARENT.skills.title),
        h('p', { class: 'pa-hint' }, MATH_PARENT.skills.help),
        h('p', { class: 'pa-hint' }, MATH_PARENT.boxHelp),
        h('div', { class: 'pm-islands' }, ...skills.map((r) => skillBlock(r, now)))),
      tablePanel(tableSummary(st, cat), () => void ctx.router.go('math-table', { readOnly: '1' })),
      h('section', { class: 'pa-panel', 'data-testid': 'math-heatmap' },
        h('h2', { class: 'pa-h2' }, MATH_PARENT.heat.title),
        ...buildHeatSection(heat, openFactGroups(st, cat))),
      citadelPanel(citadelSummary(st, scrollsTotal(ctx))),
    ),
  );
});
