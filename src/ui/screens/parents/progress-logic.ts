/** Pure aggregations for the parents' progress screen. No DOM. */
import {
  SENTENCE_LADDER, WORD_LADDER,
  type ContentItem, type DailyStat, type ItemProgress, type SpellTag,
} from '../../../core/types';

export type ItemLookup = (id: string) => ContentItem | undefined;

export interface HardWord {
  id: string;
  text: string;
  wrong: number;
  seen: number;
  /** wrong / seen, 0..1 */
  ratio: number;
}

function ladderLength(item: ContentItem): number {
  return item.kind === 'sentence' ? SENTENCE_LADDER.length : WORD_LADDER.length;
}

/**
 * Top-N items by wrong/seen ratio. Only items with at least one miss and a known content item
 * qualify. Ties: more misses first, then more recently seen.
 */
export function hardestWords(
  progress: Record<string, ItemProgress>,
  lookup: ItemLookup,
  limit = 10,
): HardWord[] {
  const rows: (HardWord & { lastSeen: number })[] = [];
  for (const [id, p] of Object.entries(progress)) {
    if (p.wrong < 1 || p.seen < 1) continue;
    const item = lookup(id);
    if (!item) continue;
    rows.push({ id, text: item.text, wrong: p.wrong, seen: p.seen, ratio: Math.min(1, p.wrong / p.seen), lastSeen: p.lastSeen });
  }
  rows.sort((x, y) => y.ratio - x.ratio || y.wrong - x.wrong || y.lastSeen - x.lastSeen || x.id.localeCompare(y.id));
  return rows.slice(0, limit).map(({ lastSeen: _l, ...r }) => r);
}

/** An item counts as mastered once it reached one of the top two rungs of its ladder. */
export function isMastered(item: ContentItem, p: ItemProgress): boolean {
  return p.level >= ladderLength(item) - 2;
}

export interface TagMastery {
  tag: SpellTag;
  /** Items the child has met with this tag. */
  items: number;
  mastered: number;
  /** mastered / items, 0..1 */
  ratio: number;
}

/** Mastery by spelling tag: counts every started item once per tag, strongest trap first (most items). */
export function masteryByTag(
  progress: Record<string, ItemProgress>,
  lookup: ItemLookup,
): TagMastery[] {
  const acc = new Map<SpellTag, { items: number; mastered: number }>();
  for (const [id, p] of Object.entries(progress)) {
    if (p.seen < 1) continue;
    const item = lookup(id);
    if (!item) continue;
    for (const tag of new Set(item.tags)) {
      const e = acc.get(tag) ?? { items: 0, mastered: 0 };
      e.items += 1;
      if (isMastered(item, p)) e.mastered += 1;
      acc.set(tag, e);
    }
  }
  const out: TagMastery[] = [];
  for (const [tag, e] of acc) out.push({ tag, items: e.items, mastered: e.mastered, ratio: e.items ? e.mastered / e.items : 0 });
  out.sort((x, y) => (x.tag === 'basic' ? 1 : 0) - (y.tag === 'basic' ? 1 : 0) || y.items - x.items || x.tag.localeCompare(y.tag));
  return out;
}

/** Total items the child has mastered (in lookup-known content). */
export function masteredCount(progress: Record<string, ItemProgress>, lookup: ItemLookup): number {
  let n = 0;
  for (const [id, p] of Object.entries(progress)) {
    const item = lookup(id);
    if (item && p.seen > 0 && isMastered(item, p)) n += 1;
  }
  return n;
}

/** Local 'YYYY-MM-DD'. */
export function dayKey(ms: number): string {
  const d = new Date(ms);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

export interface DayPoint extends DailyStat {
  /** 0 = Sunday .. 6 = Saturday */
  weekday: number;
  /** Day of month, 1..31 */
  date: number;
}

/**
 * The last `days` days ending today, oldest first, with zero-filled gaps. Several records for
 * the same day are summed.
 */
export function lastDaysSeries(daily: DailyStat[], now: number, days = 14): DayPoint[] {
  const byDay = new Map<string, DailyStat>();
  for (const d of daily) {
    const e = byDay.get(d.day);
    if (e) {
      e.exercises += d.exercises;
      e.correct += d.correct;
      e.minutes += d.minutes;
    } else {
      byDay.set(d.day, { ...d });
    }
  }
  const out: DayPoint[] = [];
  const base = new Date(now);
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() - i, 12);
    const key = dayKey(d.getTime());
    const rec = byDay.get(key);
    out.push({
      day: key,
      exercises: rec?.exercises ?? 0,
      correct: rec?.correct ?? 0,
      minutes: rec?.minutes ?? 0,
      weekday: d.getDay(),
      date: d.getDate(),
    });
  }
  return out;
}

/** Whole-number percentage, 0 when there is nothing. */
export function percent(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}
