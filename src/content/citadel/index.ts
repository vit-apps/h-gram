/**
 * The citadel's content (lead; the data files are hebrew-expert's). ContentRegistry.citadel() returns this.
 */
import type { CitadelContent } from '../../core/types';
import { FAMILIES } from './families';
import { HOMOPHONES } from './homophones';
import { ITEMS } from './items';
import { PREFIX_SPLITS } from './prefix-split';
import { SCROLLS } from './scrolls';

let cached: CitadelContent | null = null;

export function citadelContent(): CitadelContent {
  cached ??= {
    families: [...FAMILIES],
    homophones: [...HOMOPHONES],
    prefixSplits: [...PREFIX_SPLITS],
    scrolls: [...SCROLLS],
    items: [...ITEMS],
  };
  return cached;
}
