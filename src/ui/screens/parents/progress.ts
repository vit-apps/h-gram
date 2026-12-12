/** parent-progress: totals, 14-day chart (inline SVG), hardest words, mastery by spelling tag. */
import { HE_PARENT as T } from '../../../i18n/he-parent';
import { dayKey, hardestWords, lastDaysSeries, masteredCount, masteryByTag, percent, type DayPoint } from './progress-logic';
import { h, parentScreen, s, topBar } from './parent-dom';

const VB_W = 320;
const VB_H = 168;
const PLOT_TOP = 18;
const PLOT_BOTTOM = 126; // baseline y
const FONT = '"Noto Sans Hebrew", "Rubik", "Arial Hebrew", Arial, sans-serif';

/** The 14-day bar chart: oldest day at the right (reading direction), correct + wrong stacked. */
export function buildChart(series: DayPoint[], todayKeyStr: string): SVGElement {
  const activeDays = series.filter((d) => d.exercises > 0).length;
  const total = series.reduce((a, d) => a + d.exercises, 0);
  const max = Math.max(5, ...series.map((d) => d.exercises));
  const slot = VB_W / series.length;
  const barW = slot * 0.62;
  const plotH = PLOT_BOTTOM - PLOT_TOP;
  const svg = s('svg', {
    viewBox: `0 0 ${VB_W} ${VB_H}`, class: 'pa-chart', role: 'img', 'aria-label': T.progress.chartAria(activeDays, total),
    preserveAspectRatio: 'xMidYMid meet',
  });
  svg.setAttribute('data-testid', 'progress-chart');
  // grid
  for (const frac of [0, 0.5, 1]) {
    const y = PLOT_BOTTOM - plotH * frac;
    svg.append(s('line', { x1: 0, x2: VB_W, y1: y, y2: y, class: frac === 0 ? 'pa-chart-base' : 'pa-chart-grid' }));
  }
  series.forEach((d, i) => {
    const col = series.length - 1 - i; // RTL: i = 0 (oldest) is at the right
    const cx = col * slot + slot / 2;
    const x = cx - barW / 2;
    const hTotal = (d.exercises / max) * plotH;
    const hCorrect = d.exercises > 0 ? (Math.min(d.correct, d.exercises) / d.exercises) * hTotal : 0;
    const hWrong = hTotal - hCorrect;
    const g = s('g', { class: `pa-chart-day${d.day === todayKeyStr ? ' is-today' : ''}`, 'data-day': d.day });
    g.append(s('title', undefined, `${d.date}: ${d.exercises} / ${d.correct}`));
    if (hCorrect > 0) g.append(s('rect', { x, y: PLOT_BOTTOM - hCorrect, width: barW, height: hCorrect, rx: 1.5, class: 'pa-bar-correct' }));
    if (hWrong > 0) g.append(s('rect', { x, y: PLOT_BOTTOM - hTotal, width: barW, height: hWrong, rx: 1.5, class: 'pa-bar-wrong' }));
    if (d.exercises > 0) g.append(s('text', { x: cx, y: PLOT_BOTTOM - hTotal - 4, class: 'pa-chart-val', 'text-anchor': 'middle' }, String(d.exercises)));
    g.append(
      s('text', { x: cx, y: PLOT_BOTTOM + 14, class: 'pa-chart-wd', 'text-anchor': 'middle' }, T.progress.weekday[d.weekday] ?? ''),
      s('text', { x: cx, y: PLOT_BOTTOM + 28, class: 'pa-chart-date', 'text-anchor': 'middle' }, String(d.date)),
    );
    svg.append(g);
  });
  svg.setAttribute('font-family', FONT);
  return svg;
}

export const progressScreen = parentScreen(({ el, ctx }) => {
  const st = ctx.store.get();
  const lookup = (id: string) => ctx.content.get(id);
  const now = ctx.now();
  const series = lastDaysSeries(st.stats.daily, now, 14);
  const exercises14 = series.reduce((a, d) => a + d.exercises, 0);
  const minutes14 = Math.round(series.reduce((a, d) => a + d.minutes, 0));
  const hard = hardestWords(st.progress, lookup, 10);
  const tags = masteryByTag(st.progress, lookup);
  const mastered = masteredCount(st.progress, lookup);
  const acc = percent(st.stats.totalCorrect, st.stats.totalExercises);

  const tile = (value: string, label: string, testid: string) =>
    h('div', { class: 'pa-tile', 'data-testid': testid }, h('strong', { class: 'pa-tile-val' }, value), h('span', { class: 'pa-tile-label' }, label));

  const bar = (ratio: number, cls = '') =>
    h('div', { class: `pa-meter ${cls}`, role: 'presentation' }, h('div', { class: 'pa-meter-fill', style: `inline-size:${Math.round(ratio * 100)}%` }));

  el.append(
    topBar(T.progress.title, T.common.backToParents, () => void ctx.router.go('parent-home')),
    h('main', { class: 'pa-main' },
      h('section', { class: 'pa-panel' },
        h('h2', { class: 'pa-h2' }, T.progress.totals),
        h('div', { class: 'pa-tiles' },
          tile(String(st.stats.totalExercises), T.progress.exercises, 'tile-exercises'),
          tile(`${acc}%`, T.progress.accuracy, 'tile-accuracy'),
          tile(String(mastered), T.progress.mastered, 'tile-mastered'),
          tile(String(st.stats.streakDays), T.progress.streak, 'tile-streak'),
        ),
      ),
      h('section', { class: 'pa-panel' },
        h('h2', { class: 'pa-h2' }, T.progress.chartTitle),
        exercises14 === 0
          ? h('p', { class: 'pa-empty', 'data-testid': 'chart-empty' }, T.progress.chartEmpty)
          : h('div', null,
            buildChart(series, dayKey(now)),
            h('ul', { class: 'pa-legend' },
              h('li', null, h('span', { class: 'pa-swatch is-correct' }), T.progress.chartLegendCorrect),
              h('li', null, h('span', { class: 'pa-swatch is-wrong' }), T.progress.chartLegendWrong),
              h('li', { class: 'pa-grow pa-legend-min' }, `${minutes14} ${T.progress.minutes}`),
            )),
      ),
      h('section', { class: 'pa-panel', 'data-testid': 'hard-panel' },
        h('h2', { class: 'pa-h2' }, T.progress.hardTitle),
        h('p', { class: 'pa-hint' }, T.progress.hardHelp),
        hard.length === 0
          ? h('p', { class: 'pa-empty', 'data-testid': 'hard-empty' }, T.progress.hardEmpty)
          : h('ol', { class: 'pa-hard' }, ...hard.map((w, i) =>
            h('li', { class: 'pa-hard-row', 'data-testid': `hard-${i}` },
              h('span', { class: 'pa-hard-word' }, w.text),
              bar(w.ratio, 'is-wrong'),
              h('span', { class: 'pa-hard-num' }, T.progress.hardRow(w.wrong, w.seen))))),
      ),
      h('section', { class: 'pa-panel', 'data-testid': 'tags-panel' },
        h('h2', { class: 'pa-h2' }, T.progress.tagsTitle),
        h('p', { class: 'pa-hint' }, T.progress.tagsHelp),
        tags.length === 0
          ? h('p', { class: 'pa-empty', 'data-testid': 'tags-empty' }, T.progress.tagsEmpty)
          : h('ul', { class: 'pa-tags' }, ...tags.map((t) =>
            h('li', { class: 'pa-tag-row', 'data-testid': `tag-${t.tag}` },
              h('span', { class: 'pa-tag-name' }, T.tags[t.tag]),
              bar(t.ratio, 'is-good'),
              h('span', { class: 'pa-hard-num' }, T.progress.tagRow(t.mastered, t.items))))),
      ),
    ),
  );
});
