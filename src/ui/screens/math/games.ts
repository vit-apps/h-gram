/**
 * The five math games by spec kind (lead). The overlay host starts a spec's game from here,
 * so the host and the five games can be built in parallel without editing each other's files.
 */
import type { MathGameRegistry } from './game-api';
import { createColumnGame } from './column';
import { createCartGame } from './cart';
import { createTowerGame } from './tower';
import { createCompareGame } from './compare';
import { createWellGame } from './well';

export const MATH_GAMES: MathGameRegistry = {
  column: createColumnGame,
  fact: createCartGame,
  tower: createTowerGame,
  compare: createCompareGame,
  well: createWellGame,
};
