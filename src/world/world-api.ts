/**
 * The WorldView / WorldTap shape decided in ADR-0043 (lead, pre-approved).
 *
 * TEMPORARY MIRROR: until the lead lands the contract change in
 * src/app/contracts.ts and src/core/types.ts, the world implements this local
 * copy. The shapes are identical to the decision, so once the contract lands
 * this file should re-export from the contracts (or be deleted) with no other
 * change in src/world.
 */
import type { MobView, BossKind } from '../app/contracts';
import type { BlockId, SaveState, SkinId } from '../core/types';
import type { DropLike } from './drops';
import type { OreLike } from './ores';
import type { Reach } from './reach';

export type GroundDropLike = DropLike;
export type OreSpotLike = OreLike;

export type WorldTapNext =
  | { kind: 'block'; x: number; y: number; z: number; block: BlockId; place: { x: number; y: number; z: number } | null; inReach: boolean }
  | { kind: 'drop'; dropId: number }
  | { kind: 'mob'; mobId: string }
  | { kind: 'villager' }
  | { kind: 'boss' }
  | { kind: 'event' }
  | { kind: 'ground'; x: number; z: number };

export type WalkTarget =
  | { x: number; z: number }
  | { mobId: string }
  | { actor: 'villager' | 'boss' | 'event' }
  | { dropId: number };

export type WalkResult = 'arrived' | 'nearest' | 'cancelled';

export interface WorldDebug {
  blocks: number; mobs: number; night: boolean; fps: number;
  avatar: { x: number; y: number; z: number };
  walking: boolean; drops: number; ores: number; approaching: boolean;
  /** Event marker state (already in debug() before ADR-0043). */
  event?: unknown;
  /** Live (not dying) mobs in setMobs order, feet position in block units. */
  mobList?: { id: string; x: number; y: number; z: number }[];
}

export interface WorldViewNext {
  mount(container: HTMLElement): void;
  load(world: SaveState['world'], biomeIds: string[]): void;
  save(): SaveState['world'];
  getBlock(x: number, y: number, z: number): BlockId | null;
  setBlock(x: number, y: number, z: number, id: BlockId | null): void;
  expandForBiome(biome: string): void;
  setNight(night: boolean, animate?: boolean): void;
  setMobs(mobs: MobView[]): void;
  defeatMob(mobId: string): Promise<void>;
  setVillager(visible: boolean): void;
  setBoss(kind: BossKind | null): void;
  setAvatarSkin(skin: SkinId): void;
  /** Thin alias of walkTo({ x, z }). */
  walkAvatarTo(x: number, z: number): void;
  setEventMarker(kind: 'map' | 'chest' | 'trader' | null): void;
  burst(x: number, y: number, z: number, block: BlockId): void;
  onTap(cb: (t: WorldTapNext) => void): void;
  orbitClip(durationMs: number): Promise<void>;
  canvas(): HTMLCanvasElement;
  setPaused(paused: boolean): void;
  dispose(): void;

  setReach(r: Reach): void;
  showReach(on: boolean): void;
  walkTo(target: WalkTarget, stopWithin?: number): Promise<WalkResult>;
  /** Feet position in block units (x, z at the figure's centre). */
  avatarPos(): { x: number; y: number; z: number };
  onAvatarMove(cb: (p: { x: number; y: number; z: number }) => void): void;
  /** Canvas-local CSS px of a world point, or null when behind the camera / not mounted. */
  project(x: number, y: number, z: number): { x: number; y: number } | null;
  highlight(cell: { x: number; y: number; z: number } | null): void;
  setDrops(drops: GroundDropLike[]): void;
  collectFx(dropId: number): void;
  setOres(ores: OreSpotLike[]): void;
  oreCandidates(): { x: number; y: number; z: number }[];
  setMobApproach(opts: { speed: number; contactDist: number } | null): void;
  onMobContact(cb: (mobId: string) => void): void;
  setCameraFollow(on: boolean): void;
  /** Test/debug: canvas-local CSS px where a tap picks the index-th live mob, or null. */
  mobScreen(index: number): { x: number; y: number } | null;

  debug(): WorldDebug;
}
