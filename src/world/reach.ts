/**
 * Reach (ADR-0043): which cells the figure can break / build on without walking,
 * plus the soft circle decal that shows that reach under the figure.
 * The pure rule functions are DOM-free; ReachRing is the three.js edge.
 * Numbers come from core (screens pass them via WorldView.setReach); the
 * default here only mirrors them until setReach is called.
 */
import * as THREE from 'three';

export interface Reach { radius: number; up: number; down: number }
export interface Cell { x: number; y: number; z: number }

export const DEFAULT_REACH: Reach = { radius: 2.25, up: 2, down: 2 };

/**
 * avatar: the avatar's feet cell (x, z column, y = feet y). The test is the horizontal
 * Euclidean distance between cell centres (<= radius) and dy = cell.y - feet.y in
 * [-down - 1, up] (the block under the feet is dy = -1).
 */
export function inReachCell(avatar: Cell, cell: Cell, r: Reach): boolean {
  const dx = cell.x - avatar.x, dz = cell.z - avatar.z, dy = cell.y - avatar.y;
  if (dy < -r.down - 1 || dy > r.up) return false;
  return dx * dx + dz * dz <= r.radius * r.radius + 1e-9;
}

export interface PlaceGrid { inBounds(x: number, y: number, z: number): boolean; get(x: number, y: number, z: number): number }

/**
 * The empty cell next to the tapped face, or null when the ray started inside the
 * block, the cell is out of bounds or occupied, or it is the avatar's feet or head cell.
 */
export function placeCellFor(
  g: PlaceGrid,
  hit: { x: number; y: number; z: number; nx: number; ny: number; nz: number },
  feet: Cell,
): Cell | null {
  if (hit.nx === 0 && hit.ny === 0 && hit.nz === 0) return null;
  const x = hit.x + hit.nx, y = hit.y + hit.ny, z = hit.z + hit.nz;
  if (!g.inBounds(x, y, z) || g.get(x, y, z) !== 0) return null;
  if (x === feet.x && z === feet.z && (y === feet.y || y === feet.y + 1)) return null;
  return { x, y, z };
}

/** A soft dashed circle on the ground around the figure; radius = reach radius. */
export class ReachRing {
  readonly mesh: THREE.Mesh;
  private mat: THREE.MeshBasicMaterial;
  private tex: THREE.Texture;
  private on = false;
  private fade = 0;

  constructor() {
    this.tex = ringTexture();
    this.mat = new THREE.MeshBasicMaterial({
      map: this.tex, transparent: true, opacity: 0, depthWrite: false, fog: false,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), this.mat);
    this.mesh.renderOrder = 3;
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
  }

  setRadius(r: number): void {
    // The texture's ring sits at 0.92 of the half-size: scale so the line is exactly at r,
    // so a cell whose centre is inside the circle is in reach (the drawn circle is the rule).
    const s = (r * 2) / 0.92;
    this.mesh.scale.set(s, 1, s);
  }

  show(on: boolean): void { this.on = on; }

  /** Follows the figure's feet; fades in and out. `night` 0..1 brightens it a little. */
  update(dt: number, x: number, y: number, z: number, time: number, night: number): void {
    this.fade += ((this.on ? 1 : 0) - this.fade) * Math.min(1, dt * 6);
    const vis = this.fade > 0.01;
    this.mesh.visible = vis;
    if (!vis) return;
    this.mesh.position.set(x, y + 0.03, z);
    this.mesh.rotation.y = time * 0.15; // slow drift of the dashes: alive, not busy
    this.mat.opacity = this.fade * (0.42 + night * 0.18);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mat.dispose();
    this.tex.dispose();
  }
}

/** 128 px dashed ring with a soft inner fill, generated in code. */
function ringTexture(): THREE.Texture {
  const N = 128;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const ctx = c.getContext('2d')!;
  const R = (N / 2) * 0.92;
  const g = ctx.createRadialGradient(N / 2, N / 2, R * 0.2, N / 2, N / 2, R);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.8, 'rgba(255,255,255,0.06)');
  g.addColorStop(1, 'rgba(255,255,255,0.22)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(N / 2, N / 2, R, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = 4;
  ctx.setLineDash([9, 7]);
  ctx.beginPath(); ctx.arc(N / 2, N / 2, R - 2, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = 'rgba(40,40,40,0.35)';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(N / 2, N / 2, R - 5, 0, Math.PI * 2); ctx.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
