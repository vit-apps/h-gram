import type { BiomeId, CraftId, InventoryId, Recipe } from '../core/types';
import { WORDS } from './bank-words';

/** Recipe table, exactly as in the build plan. `word` is the Hebrew word the child writes. */
export const RECIPE_TABLE: {
  id: CraftId; word: string; cost: Partial<Record<InventoryId, number>>; yields: number; biome: BiomeId;
}[] = [
  { id: 'planks', word: 'קרשים', cost: { wood: 1 }, yields: 4, biome: 'meadow' },
  { id: 'crafting-table', word: 'שולחן', cost: { planks: 4 }, yields: 1, biome: 'meadow' },
  { id: 'door', word: 'דלת', cost: { planks: 6 }, yields: 1, biome: 'meadow' },
  { id: 'bed', word: 'מיטה', cost: { planks: 3, string: 3 }, yields: 1, biome: 'meadow' },
  { id: 'torch', word: 'לפיד', cost: { stick: 1, coal: 1 }, yields: 4, biome: 'meadow' },
  { id: 'fence', word: 'גדר', cost: { planks: 2, stick: 2 }, yields: 3, biome: 'meadow' },
  { id: 'chest', word: 'תיבה', cost: { planks: 8 }, yields: 1, biome: 'forest' },
  { id: 'bookshelf', word: 'ספרייה', cost: { planks: 6 }, yields: 1, biome: 'forest' },
  { id: 'wool-white', word: 'צמר', cost: { string: 4 }, yields: 1, biome: 'forest' },
  { id: 'wool-red', word: 'אדום', cost: { 'wool-white': 1, flower: 1 }, yields: 1, biome: 'forest' },
  { id: 'wool-blue', word: 'כחול', cost: { 'wool-white': 1, flower: 1 }, yields: 1, biome: 'forest' },
  { id: 'wool-yellow', word: 'צהוב', cost: { 'wool-white': 1, flower: 1 }, yields: 1, biome: 'forest' },
  { id: 'pickaxe', word: 'מכוש', cost: { stick: 2, stone: 3 }, yields: 1, biome: 'forest' },
  { id: 'glass', word: 'זכוכית', cost: { sand: 2, coal: 1 }, yields: 2, biome: 'desert' },
  { id: 'brick', word: 'לבנים', cost: { dirt: 2, stone: 1 }, yields: 2, biome: 'desert' },
  { id: 'sword', word: 'חרב', cost: { stick: 1, iron: 2 }, yields: 1, biome: 'mountains' },
  { id: 'lantern', word: 'פנס', cost: { iron: 1, torch: 1 }, yields: 1, biome: 'mountains' },
  { id: 'iron-block', word: 'ברזל', cost: { iron: 9 }, yields: 1, biome: 'mountains' },
  { id: 'shield', word: 'מגן', cost: { planks: 6, iron: 1 }, yields: 1, biome: 'mountains' },
  { id: 'gold-block', word: 'זהב', cost: { gold: 9 }, yields: 1, biome: 'caves' },
  { id: 'diamond-block', word: 'יהלום', cost: { diamond: 9 }, yields: 1, biome: 'fire' },
];

/**
 * The word id is resolved from the bank (the word whose text and craftId match),
 * so the biome files may choose their own slugs. Convention: 'w-<craftId>'.
 */
export const RECIPES: Recipe[] = RECIPE_TABLE.map((r) => {
  const word = WORDS.find((w) => w.craftId === r.id && w.text === r.word);
  return { id: r.id, wordId: word?.id ?? `w-${r.id}`, cost: r.cost, yields: r.yields, biome: r.biome };
});
