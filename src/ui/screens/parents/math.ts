/**
 * parent-math: the parents' view of the math island (screens-dev #2, P1).
 * Per island (bosses, current biome, boss meter), per skill (every level: step, review box, last seen, and the
 * highest learned level in words), and the 2…9 multiplication heat map with the ×10 strip.
 * Read-only: nothing here writes to the save. Registered as 'parent-math' by the lead (A1).
 */
import { openFactGroups } from '../../../core/math-progression';
import { BIOME_NAMES } from '../../../i18n/he-game';
import { HE_PARENT } from '../../../i18n/he-parent';
import { MATH_COMMON } from '../../../i18n/math/common';
import { MATH_PARENT } from '../../../i18n/math/parent';
import { buildHeatSection, ensureParentMathStyles } from './heatmap';
import { buildHeatMap, daysSince, islandRows, skillRows, type IslandRow, type LevelRow, type SkillRow } from './math-logic';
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
    row.visited && row.currentBiome && h('p', { class: 'pm-line', 'data-testid': `${id}-biome` },
      MATH_PARENT.islands.currentBiome(BIOME_NAMES[row.currentBiome] ?? '')),
    row.visited && row.boss && h('div', { 'data-testid': `${id}-boss` },
      h('p', { class: 'pm-line' }, MATH_PARENT.islands.bossProgress(row.boss.ready, row.boss.needed)),
      meter(row.boss.ready, row.boss.needed)),
    row.visited && row.currentBeaten && h('p', { class: 'pm-line', 'data-testid': `${id}-boss-beaten` }, MATH_PARENT.islands.bossBeaten),
  );
}

function levelItem(l: LevelRow, now: number): HTMLElement {
  const phrase = MATH_COMMON.levelPhrase(l.id);
  const statusText = MATH_PARENT.status[l.status];
  return h('li', {
    class: 'pm-level', 'data-testid': `level-${l.id}`, 'data-status': l.status, 'aria-label': MATH_PARENT.levelRowAria(phrase, statusText),
  },
  h('span', { class: 'pm-level-name' }, phrase),
  h('span', { class: 'pm-level-meta' },
    h('span', { class: 'pm-status' }, statusText),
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
      h('section', { class: 'pa-panel', 'data-testid': 'math-heatmap' },
        h('h2', { class: 'pa-h2' }, MATH_PARENT.heat.title),
        ...buildHeatSection(heat, openFactGroups(st, cat))),
    ),
  );
});
