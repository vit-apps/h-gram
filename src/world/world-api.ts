/**
 * The WorldView / WorldTap shape of ADR-0043, now folded into the shared
 * contract (src/app/contracts.ts, math-island T1). These aliases keep the
 * world's existing imports working; new code imports from the contract.
 */
export type {
  WorldTap as WorldTapNext, WalkTarget, WalkResult, WorldDebug, WorldView as WorldViewNext,
} from '../app/contracts';
import type { DropLike } from './drops';
import type { OreLike } from './ores';

export type GroundDropLike = DropLike;
export type OreSpotLike = OreLike;
