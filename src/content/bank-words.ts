import type { WordItem } from '../core/types';
import { WORDS_CAVES } from './bank/caves';
import { WORDS_DESERT } from './bank/desert';
import { WORDS_FIRE } from './bank/fire';
import { WORDS_FOREST } from './bank/forest';
import { WORDS_MEADOW } from './bank/meadow';
import { WORDS_MOUNTAINS } from './bank/mountains';

/** All built-in words, biome order. */
export const WORDS: WordItem[] = [
  ...WORDS_MEADOW, ...WORDS_FOREST, ...WORDS_DESERT, ...WORDS_MOUNTAINS, ...WORDS_CAVES, ...WORDS_FIRE,
];
