/**
 * The math games by spec kind (lead). The overlay host starts a spec's game from here, so the host and the
 * games can be built in parallel without editing each other's files. Phase 2 adds seven games; their host
 * texts (prompt, expected, scene) come from PHASE2_META, exported by each game file.
 */
import type { MathGameRegistry, Phase2MetaRegistry } from './game-api';
import { createColumnGame } from './column';
import { createCartGame } from './cart';
import { createTowerGame } from './tower';
import { createCompareGame } from './compare';
import { createWellGame } from './well';
import { createOrderGame, orderMeta } from './order';
import { createTableGame, tableMeta } from './table';
import { createRectGame, rectMeta } from './rect';
import { createPolyGame, polyMeta } from './poly';
import { createOpsGame, opsMeta } from './ops';
import { createRoundGame, roundMeta } from './round';
import { createWordGame, wordMeta } from './word';

export const MATH_GAMES: MathGameRegistry = {
  column: createColumnGame,
  fact: createCartGame,
  tower: createTowerGame,
  compare: createCompareGame,
  well: createWellGame,
  order: createOrderGame,
  table: createTableGame,
  rect: createRectGame,
  poly: createPolyGame,
  ops: createOpsGame,
  round: createRoundGame,
  word: createWordGame,
};

export const PHASE2_META: Phase2MetaRegistry = {
  order: orderMeta,
  table: tableMeta,
  rect: rectMeta,
  poly: polyMeta,
  ops: opsMeta,
  round: roundMeta,
  word: wordMeta,
};
