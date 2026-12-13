import type { ContentRegistry } from '../app/contracts';
import type { ContentItem, SaveState } from '../core/types';
import { SENTENCES } from './bank-sentences';
import { WORDS } from './bank-words';
import { BIOMES } from './biomes';
import { RECIPES } from './recipes';
import { withWordVariants } from './sentence-variants';

/**
 * Built-in bank + items of the active parent lists.
 * `byBiome` returns built-in items only: parent items carry a placeholder biome
 * and must not count toward a biome's boss threshold.
 */
export function createContentRegistry(): ContentRegistry {
  const builtin: ContentItem[] = [...WORDS, ...SENTENCES];
  const builtinById = new Map(builtin.map((i) => [i.id, i]));
  let parent: ContentItem[] = [];
  let parentById = new Map<string, ContentItem>();
  let allItems: ContentItem[] = builtin;

  return {
    all: () => allItems,
    get: (id) => builtinById.get(id) ?? parentById.get(id),
    byBiome: (biome) => builtin.filter((i) => i.biome === biome),
    recipes: () => RECIPES,
    biomes: () => BIOMES,
    refreshParentItems(state: SaveState) {
      // Items saved before sentence variants existed get them here (idempotent).
      parent = state.parentLists.filter((l) => l.active).flatMap((l) => l.items).map(withWordVariants);
      parentById = new Map(parent.map((i) => [i.id, i]));
      allItems = [...builtin, ...parent];
    },
  };
}
