/**
 * Art data contracts. All art is generated in code: pixel patterns become
 * canvas textures for three.js; SVG strings for UI icons. No image files
 * from outside the repo (concept §4.4).
 */
import type { BlockId, CraftId, InventoryId, IslandId, SkinId } from '../core/types';
import type { BossKind, MobKind } from '../app/contracts';

/**
 * A 16×16 pixel pattern. `rows` has 16 strings of 16 chars; each char is a
 * key into `palette` ('.' = transparent). Example: palette {g:'#5fae3a', d:'#7a5634'}.
 */
export interface Pattern {
  palette: Record<string, string>;
  rows: string[];
}

export interface BlockArt {
  top: Pattern;
  side: Pattern;
  bottom: Pattern;
  /** Render with alpha (glass, leaves, flower, torch). */
  transparent?: boolean;
  /** Emits light / glows at night (torch, lantern, glow-stone, lava-rock). */
  emissive?: boolean;
  /** Not a full cube: drawn as crossed quads (flower, torch). */
  cross?: boolean;
}

/** A box-model part (Minecraft-style mob/avatar anatomy). Units: 1 = one pixel of a 16px block. */
export interface BoxPart {
  name: string;             // 'head' | 'body' | 'arm-l' ...
  size: [number, number, number];
  /** Position of the box center relative to the model origin (feet center). */
  pos: [number, number, number];
  /** Per-face pattern; missing faces use `all`. Patterns may be smaller than 16×16 (size of that face). */
  faces: { all: Pattern; front?: Pattern; back?: Pattern; top?: Pattern };
  /** Optional idle animation: swing around X axis, degrees amplitude. */
  swing?: number;
}

export interface VoxelModel {
  parts: BoxPart[];
  /** World-space scale: 1 block = 16 units → default 1/16. */
  scale?: number;
}

/** The look of one island (sky gradient, fog, clouds, night tint, rim block). */
export interface IslandPalette { skyTop: string; skyBottom: string; fog: string; cloud: string; nightTint: string; rim: BlockId }

export interface ArtLibrary {
  blocks: Record<BlockId, BlockArt>;
  mobs: Record<MobKind, VoxelModel>;
  bosses: Record<BossKind, VoxelModel>;
  villager: VoxelModel;
  /** Avatar model built for a given skin. */
  avatar(skin: SkinId): VoxelModel;
  /** Inventory / recipe icon as a self-contained SVG string (crispEdges pixel art). */
  icon(id: InventoryId | CraftId): string;
  /** Sky, fog, clouds and rim of an island. */
  islandPalette(island: IslandId): IslandPalette;
}
