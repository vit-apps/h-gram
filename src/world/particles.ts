/** Pooled cube particles: block-break bursts, mob "poof" puffs and event-beacon sparks. One instanced draw. */
import * as THREE from 'three';

const MAX = 192;

export class Particles {
  readonly mesh: THREE.InstancedMesh;
  private px = new Float32Array(MAX); private py = new Float32Array(MAX); private pz = new Float32Array(MAX);
  private vx = new Float32Array(MAX); private vy = new Float32Array(MAX); private vz = new Float32Array(MAX);
  private life = new Float32Array(MAX); private max = new Float32Array(MAX); private size = new Float32Array(MAX);
  private grav = new Float32Array(MAX);
  /** 0 = falling bit, 1 = smoke puff, 2 = rising spark (shrinks out). */
  private mode = new Uint8Array(MAX);
  private next = 0;
  private alive = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();
  private c = new THREE.Color();
  private rnd = 1;

  constructor() {
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: 0xffffff }), MAX);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    for (let i = 0; i < MAX; i++) { this.mesh.setColorAt(i, this.c.set(0xffffff)); this.writeMatrix(i, 0); }
  }

  private r(): number { this.rnd = (this.rnd * 16807) % 2147483647; return this.rnd / 2147483647; }

  private spawn(x: number, y: number, z: number, color: number, speed: number, up: number, life: number, size: number, grav: number, mode = grav < 0 ? 1 : 0): void {
    const i = this.next;
    this.next = (this.next + 1) % MAX;
    this.px[i] = x; this.py[i] = y; this.pz[i] = z;
    const a = this.r() * Math.PI * 2, e = this.r();
    this.vx[i] = Math.cos(a) * speed * (0.4 + e);
    this.vz[i] = Math.sin(a) * speed * (0.4 + e);
    this.vy[i] = up * (0.5 + this.r());
    this.life[i] = life * (0.7 + this.r() * 0.6);
    this.max[i] = this.life[i]!;
    this.size[i] = size * (0.7 + this.r() * 0.6);
    this.grav[i] = grav;
    this.mode[i] = mode;
    this.mesh.setColorAt(i, this.c.set(color));
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.alive = Math.max(this.alive, 1);
  }

  /** Block break: chunky bits in the block's colors, falling with gravity. */
  burst(x: number, y: number, z: number, colors: number[]): void {
    for (let k = 0; k < 30; k++) {
      const col = colors[Math.floor(this.r() * colors.length)] ?? 0x888888;
      this.spawn(x + 0.15 + this.r() * 0.7, y + 0.15 + this.r() * 0.7, z + 0.15 + this.r() * 0.7, col, 2.6, 4.6, 1.0, 0.2, 13);
    }
  }

  /** Mob defeat: white/grey smoke puffs rising, plus a few sparkles. */
  poof(x: number, y: number, z: number, accent: number): void {
    for (let k = 0; k < 26; k++) {
      const col = k % 5 === 0 ? accent : this.r() < 0.5 ? 0xffffff : 0xd8dce6;
      this.spawn(x + (this.r() - 0.5) * 0.8, y + this.r() * 1.2, z + (this.r() - 0.5) * 0.8, col, 1.8, 1.6, 0.8, 0.28, -1.5);
    }
  }

  /** Event beacon: one small glowing spark drifting up from a chest (call a few times a second). */
  spark(x: number, y: number, z: number, color: number): void {
    this.spawn(x + (this.r() - 0.5) * 0.7, y, z + (this.r() - 0.5) * 0.7, color, 0.25, 1.3, 1.6, 0.12, -0.4, 2);
  }

  update(dt: number): void {
    if (this.alive === 0) return;
    let anyAlive = false, top = 0;
    for (let i = 0; i < MAX; i++) {
      if (this.life[i]! <= 0) {
        if (this.size[i] !== 0) { this.size[i] = 0; this.writeMatrix(i, 0); }
        continue;
      }
      anyAlive = true; top = i + 1;
      this.life[i]! -= dt;
      this.vy[i]! -= this.grav[i]! * dt;
      const mode = this.mode[i]!;
      const drag = mode === 1 ? 0.92 : mode === 2 ? 0.97 : 0.985;
      this.vx[i]! *= drag; this.vz[i]! *= drag;
      this.px[i]! += this.vx[i]! * dt; this.py[i]! += this.vy[i]! * dt; this.pz[i]! += this.vz[i]! * dt;
      const k = Math.max(0, this.life[i]! / this.max[i]!);
      const grow = mode === 1 ? 0.6 + (1 - k) * 0.9 : mode === 2 ? Math.min(1, k * 2) : Math.min(1, k * 3);
      this.writeMatrix(i, this.size[i]! * grow * (k > 0 ? 1 : 0));
    }
    this.mesh.count = anyAlive ? top : 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (!anyAlive) this.alive = 0;
  }

  private writeMatrix(i: number, s: number): void {
    this.p.set(this.px[i]!, this.py[i]!, this.pz[i]!);
    this.s.setScalar(Math.max(0.0001, s));
    this.m.compose(this.p, this.q, this.s);
    this.mesh.setMatrixAt(i, this.m);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}
