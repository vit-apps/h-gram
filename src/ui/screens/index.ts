import type { ScreenFactory, ScreenId } from '../../app/contracts';
import { PARENT_SCREENS } from './parents/index';
import { achievementsScreen } from './achievements';
import { bossScreen } from './boss';
import { craftingScreen } from './crafting';
import { eventScreen } from './event';
import { inventoryScreen } from './inventory';
import { mapScreen } from './map';
import { miningScreen } from './mining';
import { nightScreen } from './night';
import { onboardingScreen } from './onboarding';
import { questScreen } from './quest';
import { recoveryScreen } from './recovery';
import { shareScreen } from './share';
import { skinsScreen } from './skins';
import { splashScreen } from './splash';
import { worldScreen } from './world';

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
};

export const ALL_SCREEN_IDS: readonly ScreenId[] = [
  'splash', 'onboarding', 'world', 'mining', 'crafting', 'inventory', 'night', 'boss', 'recovery', 'quest',
  'achievements', 'skins', 'share', 'map', 'event',
  'parent-gate', 'parent-home', 'parent-lists', 'parent-list-edit', 'parent-progress', 'parent-settings', 'parent-guide',
];

/** Every ScreenId: the game screens here plus the parents' area. */
export const SCREENS = { ...GAME_SCREENS, ...PARENT_SCREENS } as Record<ScreenId, ScreenFactory>;

const missing = ALL_SCREEN_IDS.filter((id) => !SCREENS[id]);
if (missing.length > 0) console.warn('screens missing:', missing.join(', '));
