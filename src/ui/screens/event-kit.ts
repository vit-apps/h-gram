/** Shared bits of the three event games (ADR-0042). */
import type { AppCtx } from '../../app/contracts';
import type { EventKind } from '../../core/events';
import type { SolveMode } from '../event-bridge';
import { lockSvg, traderPortraitSvg, treasureMapSvg } from '../../art/ui';
import { G } from '../../i18n/he-game';
import { h, markup } from '../dom';

export interface GameEnv {
  ctx: AppCtx;
  /** Where the game builds its UI (below the header). */
  host: HTMLElement;
  /** false after the screen unmounted: stop touching the DOM. */
  alive(): boolean;
  onCleanup(fn: () => void): void;
  /** Registers the test-hook driver for this game. */
  register(solve: (mode: SolveMode) => void | Promise<void>): void;
}

export const EVENT_EMOJI: Record<EventKind, string> = { crossword: '🗺️', 'secret-word': '🔒', 'letter-chest': '🧳' };

/** The kind names the 3D world's marker uses. */
export const MARKER_OF: Record<EventKind, 'map' | 'chest' | 'trader'> = { crossword: 'map', 'secret-word': 'chest', 'letter-chest': 'trader' };

export function eventArt(kind: EventKind): HTMLElement {
  const svg = kind === 'crossword' ? treasureMapSvg() : kind === 'secret-word' ? lockSvg() : traderPortraitSvg();
  return markup(svg, 'ev-art');
}

/** The wooden clue sign used by the exercises, reused for event clues. */
export function clueSign(tab: string, text: string, testid: string, tabSub?: string): HTMLElement {
  return h('div', { class: 'hint-card ev-sign', testid },
    h('span', { class: 'hint-tab' }, tab, tabSub ? h('small', { class: 'hint-tab-sub' }, tabSub) : null),
    h('span', { class: 'hint-text' }, text));
}

export function eventName(kind: EventKind): string {
  return G.events.names[kind];
}
