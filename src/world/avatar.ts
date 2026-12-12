/** The player's blocky avatar: walks in a straight line to a target column, with a hop. */
import * as THREE from 'three';
import type { ArtLibrary } from '../art/types';
import type { SkinId } from '../core/types';
import { animateModel, buildModel, type ModelInstance } from './models';
import type { Terrain } from './terrain';

const SPEED = 3.2; // blocks per second

export class Avatar {
  readonly group = new THREE.Group();
  private model: ModelInstance | null = null;
  /** Current feet position (block units). */
  readonly pos = new THREE.Vector3();
  private target = { x: 0, z: 0 };
  private walking = 0;
  private hopPhase = 0;
  private skin: SkinId = 'classic';
  private facing = 0;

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
    const y = this.terrain.standY(x, z, 99);
    this.pos.set(x + 0.5, Math.max(0, y), z + 0.5);
    this.walking = 0;
    this.sync();
  }

  walkTo(x: number, z: number): void {
    this.target = { x: Math.floor(x), z: Math.floor(z) };
  }

  /** Saved position = the target column. */
  cell(): { x: number; z: number } { return { x: this.target.x, z: this.target.z }; }

  /** Current column under the feet. */
  current(): { x: number; z: number } { return { x: Math.floor(this.pos.x), z: Math.floor(this.pos.z) }; }

  height(): number { return this.model?.height ?? 2; }

  update(dt: number, t: number): void {
    const tx = this.target.x + 0.5, tz = this.target.z + 0.5;
    const dx = tx - this.pos.x, dz = tz - this.pos.z;
    const dist = Math.hypot(dx, dz);
    let moving = false;
    if (dist > 0.02) {
      const step = Math.min(dist, SPEED * dt);
      this.pos.x += (dx / dist) * step;
      this.pos.z += (dz / dist) * step;
      this.hopPhase += step * Math.PI;
      const want = Math.atan2(dx, dz);
      let d = want - this.facing;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      this.facing += d * Math.min(1, dt * 12);
      moving = true;
    }
    this.walking += ((moving ? 1 : 0) - this.walking) * Math.min(1, dt * 8);
    const ground = this.terrain.standY(Math.floor(this.pos.x), Math.floor(this.pos.z), this.pos.y);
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
