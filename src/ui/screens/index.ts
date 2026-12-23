import type { ScreenFactory, ScreenId } from '../../app/contracts';
import { PARENT_SCREENS } from './parents/index';
import { achievementsScreen } from './achievements';
import { bossScreen } from './boss';
import { craftingScreen } from './crafting';
import { eventScreen } from './event';
import { inventoryScreen } from './inventory';
import { mapScreen } from './map';
import { mathBossScreen } from './math-boss';
import { mathMiningScreen } from './math-mining';
import { mathOrderScreen } from './math-order';
import { mathRideScreen } from './math-ride';
import { miningScreen } from './mining';
import { nightScreen } from './night';
import { onboardingScreen } from './onboarding';
import { questScreen } from './quest';
import { recoveryScreen } from './recovery';
import { shareScreen } from './share';
import { skinsScreen } from './skins';
import { splashScreen } from './splash';
import { worldScreen } from './world';
import { parentMathScreen } from './parents/math';
import { mathTableScreen } from './math-table';
import { mathJumpScreen } from './math-jump';
import { citadelScreen } from './citadel';
import { citadelStationScreen } from './citadel-station';

export const GAME_SCREENS: Partial<Record<ScreenId, ScreenFactory>> = {
  splash: splashScreen,
  onboarding: onboardingScreen,
  world: worldScreen,
  mining: miningScreen,
  crafting: craftingScreen,
  inventory: inventoryScreen,
  night: nightScreen,
  boss: bossScreen,
  recovery: recoveryScreen,
  quest: questScreen,
  achievements: achievementsScreen,
  skins: skinsScreen,
  share: shareScreen,
  map: mapScreen,
  event: eventScreen,
  // math island (plan §A.6)
  'math-mining': mathMiningScreen,
  'math-boss': mathBossScreen,
  'math-ride': mathRideScreen,
  'math-order': mathOrderScreen,
  // phase 2 (plan 2026-12-23 §A.6)
  'math-table': mathTableScreen,
  'math-jump': mathJumpScreen,
  citadel: citadelScreen,
  'citadel-station': citadelStationScreen,
};

/** Parents' screens registered here rather than in parents/index.ts (owned by the parents' area builders). */
const EXTRA_PARENT_SCREENS: Partial<Record<ScreenId, ScreenFactory>> = {
  'parent-math': parentMathScreen,
};

export const ALL_SCREEN_IDS: readonly ScreenId[] = [
  'splash', 'onboarding', 'world', 'mining', 'crafting', 'inventory', 'night', 'boss', 'recovery', 'quest',
  'achievements', 'skins', 'share', 'map', 'event',
  'math-mining', 'math-boss', 'math-ride', 'math-order',
  'math-table', 'math-jump', 'citadel', 'citadel-station',
  'parent-gate', 'parent-home', 'parent-lists', 'parent-list-edit', 'parent-progress', 'parent-settings', 'parent-guide',
  'parent-math',
];

/** Every ScreenId: the game screens here plus the parents' area. */
export const SCREENS = { ...GAME_SCREENS, ...PARENT_SCREENS, ...EXTRA_PARENT_SCREENS } as Record<ScreenId, ScreenFactory>;

const missing = ALL_SCREEN_IDS.filter((id) => !SCREENS[id]);
if (missing.length > 0) console.warn('screens missing:', missing.join(', '));
