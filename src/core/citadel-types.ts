/**
 * Shared contracts of the citadel (word island advanced games; lead-owned, ADR-0054).
 * Re-exported from src/core/types.ts. Pure data: the core builders (src/core/citadel/*.ts, game-designer)
 * produce these puzzles from content (src/content/citadel/*, hebrew-expert), and the station screens
 * (src/ui/screens/citadel/*.ts, screens-dev) render them. Plan: design/plans/2026-12-23-math2-spelling-advanced-plan.md §A.4.
 */
import type { CitadelStation, CitadelTier, ContentItem, ExerciseType, InventoryId } from './types';

// ───────────────────────── Content (src/content/citadel/*) ─────────────────────────

/**
 * A named spelling misconception (spelling-advanced-pedagogy §1.3). Each id is a pure rule in
 * src/content/misconceptions.ts that turns a correct word into the error a child really makes.
 */
export type SpellMisconception =
  | 'merge-he' | 'split-prefix' | 'smichut-he' | 'final-mid' | 'final-missing' | 'hifil-yod' | 'piel-no-yod'
  | 'piel-extra-yod' | 'lamed-he-alef' | 'hitpael-unswap' | 'hitpael-unassimilate' | 'nifal-haser' | 'pual-haser'
  | 'plural-gender' | 'plural-stem' | 'vav-single' | 'yod-double-wrong' | 'holam-extra-vav' | 'hiriq-extra-yod'
  | 'kubuts-no-vav' | 'poss-yod';

/** A distractor built by a named rule (never equals the text or a variant; not a real word outside context formats). */
export interface SpellDistractor { text: string; rule: SpellMisconception }

/** One member of a root family. `itemId` is set when the member is a bank item (recorded normally); else practice only. */
export interface FamilyMember { text: string; speak: string; clue: string; itemId?: string }

/** A root family (spelling-advanced-pedagogy §3, gameplay §3.4). */
export interface RootFamily {
  id: string;
  /** Three root letters in regular form, e.g. 'כתב'. */
  root: string;
  members: FamilyMember[];
  /** Diamond tier: a look-alike word from another root, to reject. */
  intruder: FamilyMember;
  /** A family whose root sounds the same and is spelled differently (the sorting pair), if any. */
  soundPair?: string;
}

/** A homophone set (pedagogy §7): the words, and the context sentences (SentenceItem ids with `choice`). */
export interface HomophoneSet { id: string; words: string[]; sentenceIds: string[]; step: 'A' | 'B' | 'C' }

/** Where the prefixes of one bank sentence split (gameplay §6.3). Words without a prefix are not listed. */
export interface PrefixSplit { sentenceId: string; words: { index: number; prefixes: string; stem: string }[] }

/** A citadel scroll: 3 connected sentences (pedagogy §10 paragraphs; SentenceItem ids, in order). */
export interface ScrollDef { id: string; tier: CitadelTier; sentenceIds: string[]; /** art key of the block picture */ picture: string }

export interface CitadelContent {
  families: RootFamily[];
  homophones: HomophoneSet[];
  prefixSplits: PrefixSplit[];
  scrolls: ScrollDef[];
  /** The advanced items (track 'citadel', grade 6). Not in ContentRegistry.all(); get() resolves them. */
  items: ContentItem[];
}

// ───────────────────────── Puzzles (src/core/citadel/*.ts → src/ui/screens/citadel/*.ts) ─────────────────────────

/** Sentence bridge (gameplay §3.1). */
export interface BridgePuzzle {
  sentenceId: string;
  /** The answer, word by word. */
  words: string[];
  /** The blocks in shuffled order. `bare`: an iron-tier block that comes without its prefix (the child glues `prefixes`). */
  blocks: { text: string; bare?: { stem: string; prefixes: string } }[];
  /** Iron: the prefix chip shelf (ו ה ב כ ל מ ש). */
  chips: string[];
  /** Diamond: word indices the child types in full on the in-game keyboard. */
  typed: number[];
}

/** One duel round (gameplay §3.2): a context sentence with 1–2 gaps. */
export interface DuelRound {
  sentenceId: string;
  words: string[];
  gaps: { index: number; options: string[]; answer: string }[];
  /** Stone: TTS reads the sentence. */
  readAloud: boolean;
  /** Diamond: the gap word is typed. */
  typed: boolean;
}

/** Proofreading detective (gameplay §3.3; pedagogy §11). */
export interface DetectivePuzzle {
  sentenceIds: string[];
  /** The note as shown, sentence by sentence, word by word (errors planted). */
  shown: string[][];
  errors: { s: number; w: number; wrong: string; right: string; rule?: SpellMisconception }[];
  /** Iron: correct but tricky words (a tap is a lantern). */
  decoys: { s: number; w: number }[];
  /** Stone and iron: "יש כאן N טעויות". Diamond: hidden, the child presses "הפתק מתוקן". */
  countShown: boolean;
}

/** Root forge (gameplay §3.4; pedagogy §3). */
export interface ForgePuzzle {
  familyId: string;
  root: string;
  /** Stone, iron: the root is shown. Diamond: the child hears an anchor word and finds the root. */
  showRoot: boolean;
  /** Stone: first strike, tap the 3 root letters of this word (indices into its letters). */
  rootTap?: { word: string; letters: string[]; rootIdx: number[] };
  /** The words to forge. Stone: `tiles` are the pattern letters around locked root ingots. */
  words: { text: string; clue: string; speak: string; itemId?: string; tiles?: string[] }[];
  /** Diamond: one look-alike word to reject. */
  intruder?: { text: string; clue: string };
}

/** One arena wave (gameplay §3.5). */
export interface ArenaWave {
  index: number;
  items: { itemId: string; type: ExerciseType }[];
  /** Multiplies every fuse limit (1, 0.95, 0.9025, … never below the floor). */
  limitFactor: number;
}

/** Story scroll, the citadel boss (gameplay §3.6). */
export interface ScrollPuzzle {
  scrollId: string;
  sentenceIds: string[];
  /** The dictation limit × this (1.5). */
  limitFactor: number;
  /** Replays allowed per sentence. */
  replays: number;
}

/** How one word ended in a station (recordCitadelWord; gameplay §2.3). */
export type CitadelWordOutcome = 'produced' | 'chosen' | 'wrong' | 'timeout' | 'helped';

/** The end of a run, reported by the station host to core settleRun. */
export interface CitadelRunResult {
  station: CitadelStation;
  tier: CitadelTier;
  lanternsLost: number;
  /** False when the lanterns ran out. */
  completed: boolean;
  correctWords: number;
  /** Arena score; scroll: the scroll id (won when completed). */
  score?: number;
  scrollId?: string;
  familyId?: string;
}

/** What the run's chest pays (gameplay §4.1). */
export interface CitadelReward {
  stars: number;
  items: Partial<Record<InventoryId, number>>;
  emeralds: number;
  newBest: boolean;
  skin: 'citadel-knight' | null;
}
