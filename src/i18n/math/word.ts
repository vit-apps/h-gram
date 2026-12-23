/**
 * Strings of the word math game (כפר הסיפורים; phase 2, plan 2026-12-23 §B). Hebrew only; digits and the math signs
 * × − + = / : are allowed. No Latin letters. Never put a spaced number expression in a string (it renders
 * reversed inside an RTL paragraph): expressions are built in the code and shown in a dir="ltr" box.
 * The story texts, names and units are not here: they are HE-WORD's (word-stories.ts). This file holds the game's
 * own chrome: the prompts, the read-aloud button, the row labels, the slip hints and the villager's thanks.
 * Owned by the game's build task; hebrew-expert reviews (HE2).
 */
import type { WordUnit } from '../../core/types';

export const MATH_WORD = {
  title: 'כפר הסיפורים',
  /** The host's instruction line, by step (guided is the default and the fallback). */
  prompt: 'קראו את הסיפור ופתרו',
  promptGuided: 'קראו את הסיפור, בחרו את התרגיל ופתרו',
  promptPlain: 'קראו את הסיפור, בחרו פעולה לכל שלב ופתרו',
  promptSolo: 'קראו את הסיפור ופתרו לבד',

  /** The villager's speech bubble, for a screen reader. */
  bubbleAria: 'הסיפור של תושב הכפר',
  /** The read-aloud button: first time and again. */
  hear: 'הקראה',
  hearAgain: 'שוב',
  hearAria: 'הקראת הסיפור בקול',
  hearAgainAria: 'הקראת הסיפור שוב',

  /** Row labels. */
  rowPlan: 'התרגיל',
  rowWho: 'מי?',
  /** W3 asks two questions: the row marks (א, then ב). */
  questionMark: ['א', 'ב'] as readonly string[],
  /** The work area, for a screen reader. */
  workAria: 'מחברת החישובים',
  pickAria: 'בחרו תשובה',
  /** A number box. */
  boxAria: 'תיבת מספר',
  boxFilledAria: (n: string): string => `המספר ${n}`,

  /** The operation tiles. */
  opAria: { '+': 'חיבור', '-': 'חיסור', '×': 'כפל', ':': 'חילוק' } as Readonly<Record<'+' | '-' | '×' | ':', string>>,
  opSlotAria: 'הפעולה',

  /** A kind line after the first slip (the host's longer help line comes after a miss). */
  slip: {
    'wrong-operation': 'בדקו שוב את הפעולה',
    'one-step-only': 'זה עוד לא הסוף, יש עוד שלב',
    'missed-group': 'חסרה עוד קבוצה בסיפור',
    'compared-unit-values': 'קודם סכום כולל לכל אחד',
    other: 'כמעט, נסו שוב',
  } as Readonly<Record<'wrong-operation' | 'one-step-only' | 'missed-group' | 'compared-unit-values' | 'other', string>>,
  /** The answer after a miss. */
  missNote: 'ככה זה יוצא',

  /** The payoff: the story comes true. `name` is the villager the story is about. */
  thanks: (name: string): string => `תודה ${name}!`,
  payoffAria: 'הסיפור התגשם',
  /** The icons that pop up for each unit (decorative). */
  icons: {
    cards: '🃏',
    flowers: '🌸',
    trees: '🌳',
    shekels: '🪙',
    km: '🚂',
    pages: '📄',
    books: '📚',
    blocks: '🧱',
    emeralds: '💎',
    people: '🧒',
  } as Readonly<Record<WordUnit, string>>,
} as const;
