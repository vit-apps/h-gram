/**
 * DEV ONLY — manual test harness for the world view (world-dev.html).
 * Query: ?seed=N  ?night=1  ?biomes=all|N  ?mobs=N  ?boss=kind  ?villager=1  ?event=map|chest|trader  ?ui=0  ?art=dev
 *        ?drops=N  ?ores=N  ?approach=1  ?mode=break
 * Uses the real ART (src/art) by default; ?art=dev uses the placeholder dev-art.
 */
import type { BossKind, MobKind } from '../app/contracts';
import type { BlockId } from '../core/types';
import type { ArtLibrary } from '../art/types';
import { createDevArt } from './dev-art';
import { generateIsland } from './gen';
import type { EventMarkerKind } from './event-marker';
import { createIslandView } from './view';
import type { DropLike } from './drops';
import type { OreLike } from './ores';
import type { WorldTapNext } from './world-api';

const q = new URLSearchParams(location.search);
const art: ArtLibrary = q.get('art') === 'dev' ? createDevArt() : (await import('../art/index')).ART;
const view = createIslandView(art);
const el = document.getElementById('world')!;
view.mount(el);
view.load(generateIsland(Number(q.get('seed') ?? 1)), ['meadow']);

const BIOMES = ['forest', 'desert', 'mountains', 'caves', 'fire'];
const nb = q.get('biomes') === 'all' ? 5 : Number(q.get('biomes') ?? 0);
for (let i = 0; i < nb; i++) view.expandForBiome(BIOMES[i]!);
if (q.get('night') === '1') view.setNight(true, false);
const KINDS: MobKind[] = ['slime', 'skeleton', 'spider', 'zombie', 'ghost', 'golem'];
let mobN = Number(q.get('mobs') ?? 0);
const mobList = () => Array.from({ length: mobN }, (_, i) => ({ id: `m${i}`, itemId: `w-${i}`, kind: KINDS[i % KINDS.length]! }));
if (mobN) view.setMobs(mobList());
if (q.get('boss')) view.setBoss(q.get('boss') as BossKind);
if (q.get('villager') === '1') view.setVillager(true);
const setEvent = (k: EventMarkerKind | null) => view.setEventMarker(k);
if (q.get('event')) setEvent(q.get('event') as EventMarkerKind);

const log = document.getElementById('log')!;
const taps: WorldTapNext[] = [];
let selected: BlockId = 'planks';
// Dev stand-ins for the core explore rules (the real ones live in src/core/explore.ts).
let drops: DropLike[] = [];
let ores: OreLike[] = [];
let nextId = 1;
view.showReach(true);
view.setCameraFollow(true);
const dropN = Number(q.get('drops') ?? 0);
const oreN = Number(q.get('ores') ?? 0);
const cands = view.oreCandidates();
for (let i = 0; i < dropN && cands.length; i++) {
  const c = cands[(i * 7) % cands.length]!;
  drops.push({ id: nextId++, item: i % 3 ? 'dirt' : 'gold', count: 1, x: c.x, y: c.y, z: c.z });
}
const ORE_KINDS: OreLike['block'][] = ['coal-ore', 'iron-ore', 'gold-ore', 'diamond-ore'];
for (let i = 0; i < oreN && cands.length; i++) {
  const c = cands[(i * 13 + 5) % cands.length]!;
  ores.push({ id: nextId++, block: ORE_KINDS[i % 4]!, x: c.x, y: c.y, z: c.z, day: 'dev' });
}
view.setDrops(drops);
view.setOres(ores);
if (q.get('approach') === '1' || (q.get('night') === '1' && mobN > 0)) view.setMobApproach({ speed: 0.35, contactDist: 1.3 });
view.onMobContact((id) => { log.textContent = `contact ${id}`; });
view.onAvatarMove((p) => {
  const got = drops.filter((d) => Math.hypot(d.x + 0.5 - p.x, d.z + 0.5 - p.z) <= 0.7 && Math.abs(d.y - p.y) <= 1.5);
  if (!got.length) return;
  for (const d of got) view.collectFx(d.id);
  drops = drops.filter((d) => !got.includes(d));
  view.setDrops(drops);
});
view.onTap((t) => {
  taps.push(t);
  log.textContent = JSON.stringify(t);
  view.highlight(null);
  if (t.kind === 'ground' || (t.kind === 'block' && !t.inReach)) void view.walkTo(t.kind === 'ground' ? t : { x: t.x, z: t.z });
  else if (t.kind === 'block') {
    view.highlight(t);
    const ore = ores.find((o) => o.x === t.x && o.y === t.y && o.z === t.z);
    if (ore) { ores = ores.filter((o) => o !== ore); view.burst(t.x, t.y, t.z, t.block); view.setOres(ores); return; }
    // Dev ring stand-in: tap a block with a free top face = build, otherwise break.
    if (t.place && q.get('mode') !== 'break') view.setBlock(t.place.x, t.place.y, t.place.z, selected);
    else if (t.y > 0) {
      view.burst(t.x, t.y, t.z, t.block); view.setBlock(t.x, t.y, t.z, null);
      drops.push({ id: nextId++, item: t.block, count: 1, x: t.x, y: t.y, z: t.z });
      view.setDrops(drops);
    }
  } else if (t.kind === 'drop') void view.walkTo({ dropId: t.dropId });
  else if (t.kind === 'mob') void view.walkTo({ mobId: t.mobId }, 1.3).then(() => view.defeatMob(t.mobId));
});

const w = window as unknown as Record<string, unknown>;
w.__world = view;
w.__taps = taps;
w.__select = (b: BlockId) => { selected = b; };

if (q.get('ui') !== '0') {
  const bar = document.getElementById('bar')!;
  let night = q.get('night') === '1';
  let expanded = nb;
  const btn = (label: string, fn: () => void) => { const b = document.createElement('button'); b.textContent = label; b.onclick = fn; bar.appendChild(b); };
  btn('לילה', () => { night = !night; view.setNight(night); });
  btn('יצורים', () => { mobN = (mobN + 2) % 8; view.setMobs(mobList()); });
  btn('בוס', () => view.setBoss('treant'));
  btn('כפרי', () => view.setVillager(true));
  const EV: (EventMarkerKind | null)[] = ['map', 'chest', 'trader', null];
  let ev = 0;
  btn('אירוע', () => setEvent(EV[ev++ % EV.length]!));
  btn('סיבוב', () => void view.orbitClip(4000));
  btn('הרחבה', () => { if (expanded < 5) view.expandForBiome(BIOMES[expanded++]!); });
  btn('לפיד', () => { selected = 'torch'; });
  btn('זכוכית', () => { selected = 'glass'; });
  setInterval(() => { const d = view.debug(); log.textContent = `${d.fps} ${d.blocks} ${d.mobs} ${d.drops} ${d.ores}`; }, 1000);
}
