/** Parents' area screens. Registered by src/ui/screens/index.ts. */
import type { ScreenFactory, ScreenId } from '../../../app/contracts';
import './parents.css';
import { gateScreen } from './gate';
import { guideScreen } from './guide';
import { homeScreen } from './home';
import { listEditScreen } from './list-edit';
import { listsScreen } from './lists';
import { progressScreen } from './progress';
import { settingsScreen } from './settings';

export const PARENT_SCREENS: Partial<Record<ScreenId, ScreenFactory>> = {
  'parent-gate': gateScreen,
  'parent-home': homeScreen,
  'parent-lists': listsScreen,
  'parent-list-edit': listEditScreen,
  'parent-progress': progressScreen,
  'parent-settings': settingsScreen,
  'parent-guide': guideScreen,
};
