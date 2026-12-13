/** The player's blocky avatar: follows a path of cells (path.ts) with a little hop. */
import * as THREE from 'three';
import type { ArtLibrary } from '../art/types';
import type { SkinId } from '../core/types';
import { animateModel, buildModel, type ModelInstance } from './models';
import type { PathCell } from './path';
import type { Terrain } from './terrain';

/** Blocks per second (ADR-0043: the 15-cell island in under 5 s). */
export const WALK_SPEED = 3.5;

export class Avatar {
  readonly group = new THREE.Group();
  private model: ModelInstance | null = null;
  /** Current feet position (block units). */
  readonly pos = new THREE.Vector3();
  /** Final column of the current walk (the saved position). */
  private target = { x: 0, z: 0 };
  private path: PathCell[] = [];
  private idx = 0;
  /** Walking towards the centre of the current cell after a stop. */
  private settle = false;
  private walking = 0;
  private hopPhase = 0;
  private skin: SkinId = 'classic';
  private facing = 0;
  private movingNow = false;

  constructor(private art: ArtLibrary, private terrain: Terrain) {}

  setSkin(skin: SkinId): void {
    this.skin = skin;
    if (this.model) { this.group.remove(this.model.root); this.model.dispose(); }
    this.model = buildModel(this.art.avatar(skin));
    this.group.add(this.model.root);
  }

  currentSkin(): SkinId { return this.skin; }

  /** Teleport (on load). */
  place(x: number, z: number): void {
    this.target = { x, z };
    this.path = []; this.idx = 0; this.settle = false;
    const y = this.terrain.standY(x, z, 99);
    this.pos.set(x + 0.5, Math.max(0, y), z + 0.5);
    this.walking = 0;
    this.movingNow = false;
    this.sync();
  }

  /** Walk through these cells (excluding the start cell). */
  walkPath(cells: PathCell[]): void {
    this.path = cells; this.idx = 0; this.settle = cells.length === 0;
    const last = cells[cells.length - 1];
    const c = this.current();
    this.target = last ? { x: last.x, z: last.z } : c;
  }

  /** Stop at the cell the figure is in now (finishes the step to its centre). */
  stop(): void {
    this.path = []; this.idx = 0;
    this.target = this.current();
    this.settle = true;
  }

  /** Saved position = the target column. */
  cell(): { x: number; z: number } { return { x: this.target.x, z: this.target.z }; }

  /** Current column under the feet. */
  current(): { x: number; z: number } { return { x: Math.floor(this.pos.x), z: Math.floor(this.pos.z) }; }

  /** The feet cell (column + feet y). */
  feetCell(): { x: number; y: number; z: number } {
    return { x: Math.floor(this.pos.x), y: Math.round(this.pos.y), z: Math.floor(this.pos.z) };
  }

  /** Still following a path or finishing a step. */
  isMoving(): boolean { return this.movingNow || this.idx < this.path.length || this.settle; }

  height(): number { return this.model?.height ?? 2; }

  update(dt: number, t: number): void {
    let step = WALK_SPEED * dt;
    let moving = false;
    let nearY = this.pos.y;
    while (step > 1e-6) {
      const wp = this.idx < this.path.length ? this.path[this.idx]! : null;
      if (!wp && !this.settle) break;
      const tx = (wp ? wp.x : this.target.x) + 0.5, tz = (wp ? wp.z : this.target.z) + 0.5;
      const dx = tx - this.pos.x, dz = tz - this.pos.z;
      const dist = Math.hypot(dx, dz);
      if (wp) nearY = wp.y;
      if (dist <= step) {
        this.pos.x = tx; this.pos.z = tz;
        step -= dist;
        if (dist > 1e-6) moving = true;
        if (wp) this.idx++; else this.settle = false;
        continue;
      }
      this.pos.x += (dx / dist) * step;
      this.pos.z += (dz / dist) * step;
      this.hopPhase += step * Math.PI;
      const want = Math.atan2(dx, dz);
      let d = want - this.facing;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      this.facing += d * Math.min(1, dt * 12);
      moving = true;
      step = 0;
    }
    if (this.idx >= this.path.length && this.path.length) { this.path = []; this.idx = 0; }
    this.movingNow = moving;
    this.walking += ((moving ? 1 : 0) - this.walking) * Math.min(1, dt * 8);
    // Settles to the surface under the feet, including after the block below was broken.
    const ground = this.terrain.standY(Math.floor(this.pos.x), Math.floor(this.pos.z), nearY);
    if (ground >= 0) this.pos.y += (ground - this.pos.y) * Math.min(1, dt * 14);
    this.sync(moving ? Math.abs(Math.sin(this.hopPhase)) * 0.22 : 0);
    if (this.model) animateModel(this.model, t, this.walking);
  }

  private sync(hop = 0): void {
    this.group.position.set(this.pos.x, this.pos.y + hop, this.pos.z);
    this.group.rotation.y = this.facing;
  }

  dispose(): void { this.model?.dispose(); }
}
