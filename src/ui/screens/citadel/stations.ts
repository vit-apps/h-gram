/** The six citadel stations by id (lead). The station host starts a run's station from here. */
import type { StationRegistry } from './station-api';
import { createArenaStation } from './arena';
import { createBridgeStation } from './bridge';
import { createDetectiveStation } from './detective';
import { createDuelStation } from './duel';
import { createForgeStation } from './forge';
import { createScrollStation } from './scroll';

export const CITADEL_STATIONS_UI: StationRegistry = {
  bridge: createBridgeStation,
  duel: createDuelStation,
  detective: createDetectiveStation,
  forge: createForgeStation,
  arena: createArenaStation,
  scroll: createScrollStation,
};
