import type { SentenceItem } from '../core/types';
import { SENTENCES_CAVES } from './bank/caves';
import { SENTENCES_DESERT } from './bank/desert';
import { SENTENCES_FIRE } from './bank/fire';
import { SENTENCES_FOREST } from './bank/forest';
import { SENTENCES_MEADOW } from './bank/meadow';
import { SENTENCES_MOUNTAINS } from './bank/mountains';
import { withWordVariants } from './sentence-variants';

/** All built-in sentences, biome order, with word-level variants (אמא → also אימא) added. */
export const SENTENCES: SentenceItem[] = [
  ...SENTENCES_MEADOW, ...SENTENCES_FOREST, ...SENTENCES_DESERT,
  ...SENTENCES_MOUNTAINS, ...SENTENCES_CAVES, ...SENTENCES_FIRE,
].map(withWordVariants);
