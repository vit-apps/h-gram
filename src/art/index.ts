import type { ArtLibrary, IslandPalette } from './types';
import type { IslandId } from '../core/types';
import { BLOCK_ART } from './blocks';
import { MOBS, VILLAGER } from './mobs';
import { BOSSES } from './bosses';
import { avatarModel } from './avatar';
import { iconSvg } from './icons';

export const ART: ArtLibrary = {
  blocks: BLOCK_ART,
  mobs: MOBS,
  bosses: BOSSES,
  villager: VILLAGER,
  avatar: avatarModel,
  icon: iconSvg,
  islandPalette,
};

/**
 * The look of each island. The word island keeps exactly the colours the sky has always used
 * (src/world/sky.ts day gradient and fog); the math island is a warm sandstone-and-terracotta
 * place with a peach sky, so the child feels the dimension change.
 */
const ISLAND_PALETTES: Record<IslandId, IslandPalette> = {
  word: { skyTop: '#4aa3f0', skyBottom: '#e9f6ff', fog: '#a9dcff', cloud: '#ffffff', nightTint: '#25356e', rim: 'dirt' },
  math: { skyTop: '#f2b27a', skyBottom: '#fff0d2', fog: '#f6d9b0', cloud: '#fff8ec', nightTint: '#3a2f5a', rim: 'terracotta' },
};

function islandPalette(island: IslandId): IslandPalette {
  return { ...(ISLAND_PALETTES[island] ?? ISLAND_PALETTES.word) };
}

export * from './ui';
export * from './explore';
export { ORE_GLOW, ORE_TINT, ORE_BLOCKS, type OreBlockId } from './blocks';
export { DIGIT_FONT, NUMBER_STONE_COLORS, NUMBER_STONE_GLYPH, numberStonePattern, stampDigit } from './blocks';
export { ringPickaxeSvg, blockSlotFrameSvg, tapFingerSvg, disabledOverlaySvg } from './icons';
// phase 2: the table board, the citadel key, lanterns (lit / blown out), the six stations, the three tier ores
export {
  tableGridRaster, tableGridSvg, citadelKeyRaster, citadelKeySvg, lanternRaster, lanternSvg,
  stationIconRaster, stationIconSvg, tierOreRaster, tierOreSvg,
} from './icons';
