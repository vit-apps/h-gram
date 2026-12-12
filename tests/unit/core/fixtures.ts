import type { BiomeDef, ContentItem, Recipe, SaveState, SentenceItem, WordItem, WorldSave } from '../../../src/core/types';
import { createInitialState } from '../../../src/core/state';

export const NOW = new Date(2026, 11, 13, 10, 0, 0).getTime();
export const MIN = 60_000;
export const DAY = 24 * 60 * MIN;

export const WORLD: WorldSave = { size: [4, 4, 4], blocks: '', avatar: { x: 0, z: 0 } };

export function state(now = NOW): SaveState {
  return createInitialState(now, WORLD);
}

export function word(id: string, text: string, extra: Partial<WordItem> = {}): WordItem {
  return { kind: 'word', id, text, grade: 2, biome: 'meadow', tags: ['basic'], source: 'builtin', ...extra };
}

export function sentence(id: string, text: string, focus: string[], extra: Partial<SentenceItem> = {}): SentenceItem {
  return { kind: 'sentence', id, text, focus, grade: 2, biome: 'meadow', tags: ['basic'], source: 'builtin', ...extra };
}

/** Small inline bank (not src/content). */
export const SAMPLE: ContentItem[] = [
  word('w-table', 'שולחן', { tags: ['final-letters', 'male-haser'], hint: 'עליו אוכלים' }),
  word('w-mom', 'אמא', { variants: ['אימא'], tags: ['he-alef-end'] }),
  word('w-house', 'בית', { tags: ['tet-tav'] }),
  word('w-dog', 'כלב', { tags: ['kaf-kuf', 'vav-bet'] }),
  word('w-sun', 'שמש', { tags: ['basic'] }),
  word('w-tree', 'עץ', { tags: ['alef-ayin', 'final-letters'] }),
  word('w-book', 'ספר', { tags: ['samech-sin'] }),
  word('w-bread', 'לחם', { tags: ['het-chaf', 'final-letters'] }),
  word('w-chips', 'צ׳יפס', { tags: ['basic'] }),
  word('w-girls', 'ילדות', { tags: ['plural-suffix'], grade: 3, biome: 'forest' }),
  sentence('s-run', 'הילד רץ לגן.', ['רץ'], { tags: ['final-letters'] }),
  sentence('s-cat', 'החתול שותה חלב בבוקר', ['חלב', 'בבוקר'], { tags: ['het-chaf'] }),
  sentence('s-mom', 'אמא קוראת ספר', ['קוראת'], { variants: ['אימא קוראת ספר'], tags: ['alef-ayin'] }),
];

export const BIOMES: BiomeDef[] = [
  { id: 'meadow', order: 0, grades: [2], blocks: ['grass', 'dirt', 'stone', 'wood', 'planks', 'leaves', 'flower', 'crafting-table', 'door', 'bed', 'torch', 'fence'], bossThreshold: 0.6, rewardSkin: 'explorer' },
  { id: 'forest', order: 1, grades: [2, 3], blocks: ['chest', 'bookshelf', 'wool-white', 'wool-red', 'wool-blue', 'wool-yellow'], bossThreshold: 0.6, rewardSkin: 'knight' },
  { id: 'desert', order: 2, grades: [3], blocks: ['sand', 'sandstone', 'cactus', 'glass', 'brick'], bossThreshold: 0.6, rewardSkin: 'desert-runner' },
  { id: 'mountains', order: 3, grades: [3, 4], blocks: ['snow', 'ice', 'iron-ore', 'iron-block', 'lantern'], bossThreshold: 0.6, rewardSkin: 'mountain-climber' },
  { id: 'caves', order: 4, grades: [4], blocks: ['coal-ore', 'gold-ore', 'gold-block', 'glow-stone'], bossThreshold: 0.6, rewardSkin: 'miner' },
  { id: 'fire', order: 5, grades: [5], blocks: ['lava-rock', 'diamond-ore', 'diamond-block', 'emerald-block'], bossThreshold: 0.6, rewardSkin: 'fire-hero' },
];

/** The plan's recipe table, inline (word ids are placeholders). */
export const RECIPES: Recipe[] = [
  { id: 'planks', wordId: 'w-planks', cost: { wood: 1 }, yields: 4, biome: 'meadow' },
  { id: 'crafting-table', wordId: 'w-table', cost: { planks: 4 }, yields: 1, biome: 'meadow' },
  { id: 'door', wordId: 'w-door', cost: { planks: 6 }, yields: 1, biome: 'meadow' },
  { id: 'bed', wordId: 'w-bed', cost: { planks: 3, string: 3 }, yields: 1, biome: 'meadow' },
  { id: 'torch', wordId: 'w-torch', cost: { stick: 1, coal: 1 }, yields: 4, biome: 'meadow' },
  { id: 'fence', wordId: 'w-fence', cost: { planks: 2, stick: 2 }, yields: 3, biome: 'meadow' },
  { id: 'chest', wordId: 'w-chest', cost: { planks: 8 }, yields: 1, biome: 'forest' },
  { id: 'bookshelf', wordId: 'w-bookshelf', cost: { planks: 6 }, yields: 1, biome: 'forest' },
  { id: 'wool-white', wordId: 'w-wool', cost: { string: 4 }, yields: 1, biome: 'forest' },
  { id: 'wool-red', wordId: 'w-red', cost: { 'wool-white': 1, flower: 1 }, yields: 1, biome: 'forest' },
  { id: 'wool-blue', wordId: 'w-blue', cost: { 'wool-white': 1, flower: 1 }, yields: 1, biome: 'forest' },
  { id: 'wool-yellow', wordId: 'w-yellow', cost: { 'wool-white': 1, flower: 1 }, yields: 1, biome: 'forest' },
  { id: 'pickaxe', wordId: 'w-pickaxe', cost: { stick: 2, stone: 3 }, yields: 1, biome: 'forest' },
  { id: 'glass', wordId: 'w-glass', cost: { sand: 2, coal: 1 }, yields: 2, biome: 'desert' },
  { id: 'brick', wordId: 'w-brick', cost: { dirt: 2, stone: 1 }, yields: 2, biome: 'desert' },
  { id: 'sword', wordId: 'w-sword', cost: { stick: 1, iron: 2 }, yields: 1, biome: 'mountains' },
  { id: 'lantern', wordId: 'w-lantern', cost: { iron: 1, torch: 1 }, yields: 1, biome: 'mountains' },
  { id: 'iron-block', wordId: 'w-iron', cost: { iron: 9 }, yields: 1, biome: 'mountains' },
  { id: 'shield', wordId: 'w-shield', cost: { planks: 6, iron: 1 }, yields: 1, biome: 'mountains' },
  { id: 'gold-block', wordId: 'w-gold', cost: { gold: 9 }, yields: 1, biome: 'caves' },
  { id: 'diamond-block', wordId: 'w-diamond', cost: { diamond: 9 }, yields: 1, biome: 'fire' },
];
