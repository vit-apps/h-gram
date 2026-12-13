/**
 * DEV ONLY — manual test harness for the world view (world-dev.html).
 * Query: ?seed=N  ?night=1  ?biomes=all|N  ?mobs=N  ?boss=kind  ?villager=1  ?event=map|chest|trader  ?ui=0  ?art=dev
 * Uses the real ART (src/art) by default; ?art=dev uses the placeholder dev-art.
 */
import type { BossKind, MobKind, WorldTap } from '../app/contracts';
import type { BlockId } from '../core/types';
import type { ArtLibrary } from '../art/types';
import { createDevArt } from './dev-art';
import { generateIsland } from './gen';
import type { EventMarkerKind } from './event-marker';
import { createWorldView } from './view';

const q = new URLSearchParams(location.search);
const art: ArtLibrary = q.get('art') === 'dev' ? createDevArt() : (await import('../art/index')).ART;
const view = createWorldView(art);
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
// setEventMarker joins the WorldView contract in the events change; dev cast until then.
const setEvent = (k: EventMarkerKind | null) => (view as unknown as { setEventMarker(k: EventMarkerKind | null): void }).setEventMarker(k);
if (q.get('event')) setEvent(q.get('event') as EventMarkerKind);

const log = document.getElementById('log')!;
const taps: WorldTap[] = [];
let selected: BlockId = 'planks';
view.onTap((t) => {
  taps.push(t);
  log.textContent = JSON.stringify(t);
  if (t.kind === 'place') { view.setBlock(t.x, t.y, t.z, selected); view.walkAvatarTo(t.x, t.z); }
  if (t.kind === 'ground') view.walkAvatarTo(t.x, t.z);
  if (t.kind === 'break' && t.y > 0) { view.burst(t.x, t.y, t.z, t.block); view.setBlock(t.x, t.y, t.z, null); }
  if (t.kind === 'mob') void view.defeatMob(t.mobId);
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
  setInterval(() => { const d = view.debug(); log.textContent = `${d.fps} ${d.blocks} ${d.mobs}`; }, 1000);
}
