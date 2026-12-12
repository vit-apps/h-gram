import type { ArtLibrary } from './types';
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
};

export * from './ui';
