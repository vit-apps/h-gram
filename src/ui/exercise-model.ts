/**
 * Pure, DOM-free helpers behind the exercise overlay: the editable text line,
 * the tile tray, the answer builders used by test hooks, and diff segmenting.
 */
import type { ExerciseAnswer, ExerciseSpec } from '../core/types';

// ───────────── editable text line (caret model) ─────────────

/**
 * Text with a caret. Hebrew without nikud is one code point per letter, so
 * `Array.from` gives us grapheme-safe positions. `caret` is an insertion
 * index 0..length; tapping letter k puts the caret after it (caret = k+1), so
 * backspace deletes exactly the letter the child touched.
 */
export class TextBuffer {
  private chars: string[];
  caret: number;

  constructor(initial = '', readonly max = 80) {
    this.chars = Array.from(initial).slice(0, max);
    this.caret = this.chars.length;
  }

  get length(): number {
    return this.chars.length;
  }

  get letters(): readonly string[] {
    return this.chars;
  }

  toString(): string {
    return this.chars.join('');
  }

  insert(ch: string): boolean {
    if (this.chars.length >= this.max) return false;
    if (ch === ' ') {
      // no leading and no double spaces
      if (this.caret === 0 || this.chars[this.caret - 1] === ' ' || this.chars[this.caret] === ' ') return false;
    }
    this.chars.splice(this.caret, 0, ch);
    this.caret += 1;
    return true;
  }

  backspace(): boolean {
    if (this.caret === 0) return false;
    this.chars.splice(this.caret - 1, 1);
    this.caret -= 1;
    return true;
  }

  setCaret(index: number): void {
    this.caret = Math.max(0, Math.min(this.chars.length, index));
  }

  clear(): void {
    this.chars = [];
    this.caret = 0;
  }

  /** The text to submit: trimmed, single-spaced. */
  value(): string {
    return this.toString().trim().replace(/\s+/g, ' ');
  }
}

// ───────────── tile tray (scramble / hear-tiles) ─────────────

export interface Tile {
  id: number;
  ch: string;
}

/** Tiles live either in the tray or in the answer line, identified by index (letters repeat). */
export class TileTray {
  readonly tiles: Tile[];
  private line: number[] = [];

  constructor(letters: readonly string[]) {
    this.tiles = letters.map((ch, id) => ({ id, ch }));
  }

  /** Tiles still in the tray, in their original order. */
  tray(): Tile[] {
    return this.tiles.filter((t) => !this.line.includes(t.id));
  }

  /** Tiles in the answer line, in the order they were tapped. */
  placed(): Tile[] {
    return this.line.map((id) => this.tiles[id]!);
  }

  place(id: number): boolean {
    if (this.line.includes(id) || !this.tiles[id]) return false;
    this.line.push(id);
    return true;
  }

  remove(id: number): boolean {
    const i = this.line.indexOf(id);
    if (i < 0) return false;
    this.line.splice(i, 1);
    return true;
  }

  /** Remove the most recent tile. */
  pop(): boolean {
    return this.line.pop() !== undefined;
  }

  clear(): void {
    this.line = [];
  }

  complete(): boolean {
    return this.line.length === this.tiles.length;
  }

  value(): string {
    return this.placed().map((t) => t.ch).join('');
  }
}

// ───────────── answers for test hooks ─────────────

function wrongText(answer: string): string {
  if (answer.length > 1) return answer.slice(0, -1);
  return answer === 'ש' ? 'ת' : 'ש';
}

/** The correct word to submit for find-mob (spec.answer may be the word or the whole sentence). */
export function findMobCorrectWord(spec: Extract<ExerciseSpec, { type: 'find-mob' }>): string {
  if (/\s/.test(spec.answer.trim())) {
    return spec.answer.trim().split(/\s+/)[spec.wrongIndex] ?? spec.words[spec.wrongIndex] ?? spec.answer;
  }
  return spec.answer;
}

/**
 * An answer for `spec` that is either right or plausibly wrong. Used by
 * `window.__hgram.answerCurrent` through the exercise bridge.
 */
export function makeAnswerFor(spec: ExerciseSpec, correct: boolean): ExerciseAnswer {
  if (spec.type === 'find-mob') {
    if (correct) return { kind: 'find-mob', index: spec.wrongIndex, value: findMobCorrectWord(spec) };
    const index = spec.words.length > 1 ? (spec.wrongIndex + 1) % spec.words.length : spec.wrongIndex;
    return { kind: 'find-mob', index, value: spec.words[index] ?? '' };
  }
  if (correct) return { kind: 'text', value: spec.answer };
  switch (spec.type) {
    case 'missing-letter':
    case 'sound-alike':
    case 'pick-correct': {
      const other = spec.options.find((o) => o !== spec.answer);
      return { kind: 'text', value: other ?? wrongText(spec.answer) };
    }
    default:
      return { kind: 'text', value: wrongText(spec.answer) };
  }
}

// ───────────── diff display ─────────────

/** Sentences are diffed by word, single words by letter (see CheckResult.diff). */
export function splitForDiff(expected: string): { units: string[]; byWord: boolean } {
  const trimmed = expected.trim();
  if (/\s/.test(trimmed)) return { units: trimmed.split(/\s+/), byWord: true };
  return { units: Array.from(trimmed), byWord: false };
}

export interface Segment {
  text: string;
  bad: boolean;
}

export function diffSegments(expected: string, diff: number[]): { segments: Segment[]; byWord: boolean } {
  const { units, byWord } = splitForDiff(expected);
  const bad = new Set(diff);
  return { segments: units.map((text, i) => ({ text, bad: bad.has(i) })), byWord };
}
