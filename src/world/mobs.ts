/**
 * Night mobs, the villager and the boss: placement, idle animation, hit-tests, defeat poof.
 * Fast (timed) mobs get a lit fuse on the head with sparks, an orange glow shell and ground
 * glow, a quicker bob and their own approach speed; math mobs can carry a number badge.
 */
import * as THREE from 'three';
import type { ArtLibrary } from '../art/types';
import type { BossKind, MobKind, MobView } from '../app/contracts';
import { animateModel, buildModel, setModelGlow, type ModelInstance } from './models';
import type { Terrain } from './terrain';

export interface Actor {
  id: string;
  kind: 'mob' | 'villager' | 'boss';
  model: ModelInstance;
  /** Feet position. */
  pos: THREE.Vector3;
  phase: number;
  /** 0..1 while dying; -1 alive. */
  dying: number;
  float: number;
  scale: number;
  /** Night ground glow under mobs (null for villager / boss). */
  halo: THREE.Mesh | null;
  /** Timed creature (MobView.fast). */
  fast: boolean;
  /** Sanitized badge text, or null. */
  badge: string | null;
  badgeSprite: THREE.Sprite | null;
  /** Fuse (cord + spark) on the head and the glow shell; children of the model root. */
  fuse: THREE.Group | null;
  shell: THREE.Mesh | null;
  sparkT: number;
}

/** Longest badge drawn ('12×12=?' fits). */
export const MAX_BADGE_CHARS = 8;
const BADGE_CHARS = /[0-9+\-−×÷=/:?.() ]/u;

/** Digits and math signs only (no letters of any script), trimmed and capped. */
export function sanitizeBadge(s: string | undefined | null): string {
  if (!s) return '';
  let out = '';
  for (const ch of s) if (BADGE_CHARS.test(ch)) out += ch;
  return out.trim().slice(0, MAX_BADGE_CHARS);
}

/** Fast mob look (ADR-0045 / gameplay §4.1). */
const FAST = {
  bob: 4.6, normalBob: 3,
  sparkEvery: 0.16, sparkColor: 0xffb347,
  glow: 0xff8a1c, shellOpacity: 0.32, haloDay: 0.4,
};
const HALO_COLOR = 0xffd98a;

const GHOSTLY: MobKind[] = ['ghost'];

/** Plans a walk from a mob's feet cell to the figure (path.ts via the view). */
export type ApproachPlanner = (x: number, y: number, z: number, stopWithin: number) => { x: number; y: number; z: number }[];

/** Scale so the model reads well on the island: mobs ≥ ~1.3 blocks, bosses ~4.5 blocks tall. */
function fitScale(height: number, kind: Actor['kind']): number {
  if (height <= 0) return 1;
  if (kind === 'boss') return Math.min(2, Math.max(1, 4.5 / height));
  if (kind === 'mob') return Math.min(1.5, Math.max(1, 1.3 / height));
  return 1;
}

/** Night treatment strengths (scaled by the night blend 0..1). */
const MOB_GLOW = 1, BOSS_GLOW = 0.35, HALO_OPACITY = 0.6;

export class Actors {
  readonly group = new THREE.Group();
  /** Set by the view: a spark particle (fast mobs' fuses). */
  spark: ((x: number, y: number, z: number, color: number) => void) | null = null;
  /** Sparks emitted so far (debug/tests). */
  sparks = 0;
  private fuseCordGeo = new THREE.BoxGeometry(0.08, 0.3, 0.08).translate(0, 0.15, 0);
  private fuseCordMat = new THREE.MeshLambertMaterial({ color: 0x3b2a1a });
  private fuseSparkMat: THREE.SpriteMaterial;
  private shellGeo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  private shellMat = new THREE.MeshBasicMaterial({
    color: FAST.glow, transparent: true, opacity: FAST.shellOpacity, side: THREE.BackSide,
    depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  });
  private night = 0;
  private haloGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  private haloTex = haloTexture();
  readonly mobs = new Map<string, Actor>();
  villager: Actor | null = null;
  boss: Actor | null = null;
  private center = new THREE.Vector3(16, 8, 16);
  private tmpBox = new THREE.Box3();
  /** The one mob drifting toward the figure at night (ADR-0043), or null. */
  approachId: string | null = null;
  private approachTarget = new THREE.Vector3();
  private approachPath: { x: number; y: number; z: number }[] = [];
  private approachIdx = 0;
  private repathT = 0;

  /** Set by the view: is a point visible from the camera (not hidden behind blocks)? */
  visible: (x: number, y: number, z: number) => boolean = () => true;

  constructor(private art: ArtLibrary, private terrain: Terrain) {
    this.fuseSparkMat = new THREE.SpriteMaterial({ map: sparkTexture(), color: 0xffe08a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  }

  setCenter(c: THREE.Vector3): void { this.center.copy(c); }

  setMobs(list: MobView[], frontYaw: number): void {
    const keep = new Set(list.map((m) => m.id));
    for (const [id, a] of this.mobs) if (!keep.has(id) && a.dying < 0) this.remove(a);
    // Mobs that stay may change look (timers switched off, a new badge).
    for (const m of list) {
      const a = this.mobs.get(m.id);
      if (a && a.dying < 0) { this.applyFast(a, !!m.fast); this.applyBadge(a, m.badge); }
    }
    const fresh = list.filter((m) => !this.mobs.has(m.id));
    const n = this.mobs.size + fresh.length;
    let i = this.mobs.size;
    for (const m of fresh) {
      const model = buildModel(this.art.mobs[m.kind], { opacity: GHOSTLY.includes(m.kind) ? 0.78 : 1 });
      const a: Actor = { ...actorBase(m.id, 'mob', model), phase: i * 1.7, float: GHOSTLY.includes(m.kind) ? 0.6 : 0, scale: fitScale(model.height, 'mob'), halo: this.makeHalo(model) };
      // Spread mobs on an arc facing the camera so the child sees them all;
      // nudge each one sideways until it is not hidden behind trees or hills.
      const spread = Math.min(Math.PI * 1.6, 0.55 * n);
      const ang = frontYaw + (n === 1 ? 0 : -spread / 2 + (spread * i) / (n - 1));
      const taken = [...this.mobs.values()].map((o) => o.pos);
      for (const off of [0, 0.22, -0.22, 0.44, -0.44, 0.7, -0.7, 1, -1]) {
        this.edgeSpot(ang + off, a.pos, 1.2);
        const crowded = taken.some((p) => Math.hypot(p.x - a.pos.x, p.z - a.pos.z) < 1.3);
        if (!crowded && this.visible(a.pos.x, a.pos.y + model.height * a.scale * 0.6, a.pos.z)) break;
      }
      this.group.add(model.root);
      if (a.halo) this.group.add(a.halo);
      setModelGlow(model, this.night * MOB_GLOW);
      this.mobs.set(m.id, a);
      this.applyFast(a, !!m.fast);
      this.applyBadge(a, m.badge);
      i++;
    }
  }

  setVillager(visible: boolean): void {
    if (!visible) { if (this.villager) this.remove(this.villager); this.villager = null; return; }
    if (this.villager) return;
    const model = buildModel(this.art.villager);
    const a: Actor = { ...actorBase('villager', 'villager', model), phase: 0.3 };
    // A visible spot a few blocks from the center, on the ground.
    const cx = Math.floor(this.center.x), cz = Math.floor(this.center.z);
    for (const [dx, dz] of [[-3, 2], [2, -3], [3, 1], [-2, -3], [1, 3], [-3, -1], [3, -2]] as const) {
      const x = cx + dx, z = cz + dz;
      const y = this.terrain.groundY(x, z);
      if (y < 0) continue;
      a.pos.set(x + 0.5, y, z + 0.5);
      if (this.visible(a.pos.x, y + model.height * 0.6, a.pos.z)) break;
    }
    this.group.add(model.root);
    this.villager = a;
  }

  /**
   * Shows the boss at the island rim facing the camera (frontYaw). With `preferYaw` (a math
   * boss's own lobe) it stands at that rim instead, when the spot is visible from the camera.
   */
  setBoss(kind: BossKind | null, frontYaw: number, preferYaw: number | null = null): void {
    if (this.boss) { this.remove(this.boss); this.boss = null; }
    if (!kind) return;
    const model = buildModel(this.art.bosses[kind]);
    const a: Actor = { ...actorBase('boss', 'boss', model), scale: fitScale(model.height, 'boss') };
    let placed = false;
    if (preferYaw !== null) {
      this.edgeSpot(preferYaw, a.pos, 2.5);
      placed = this.terrain.groundY(Math.floor(a.pos.x), Math.floor(a.pos.z)) >= 0
        && this.visible(a.pos.x, a.pos.y + model.height * a.scale * 0.6, a.pos.z);
    }
    if (!placed) this.edgeSpot(frontYaw, a.pos, 2.5);
    this.group.add(model.root);
    setModelGlow(model, this.night * BOSS_GLOW);
    this.boss = a;
  }

  /** Finds the island rim along a direction (angle in the xz plane) and stands there. */
  private edgeSpot(angle: number, out: THREE.Vector3, inset: number): void {
    const dx = Math.sin(angle), dz = Math.cos(angle);
    let lastX = Math.floor(this.center.x), lastZ = Math.floor(this.center.z);
    for (let r = 0; r < 24; r += 0.5) {
      const x = Math.floor(this.center.x + dx * r), z = Math.floor(this.center.z + dz * r);
      if (this.terrain.groundY(x, z) >= 0) { lastX = x; lastZ = z; }
    }
    let rx = lastX + 0.5 - dx * inset, rz = lastZ + 0.5 - dz * inset;
    let y = this.terrain.groundY(Math.floor(rx), Math.floor(rz));
    if (y < 0) { rx = lastX + 0.5; rz = lastZ + 0.5; y = this.terrain.groundY(lastX, lastZ); }
    out.set(rx, Math.max(0, y), rz);
  }

  /** Mark the mob as dying (poof handled by the view). Returns its position or null. */
  kill(id: string): Actor | null {
    const a = id === 'boss' ? this.boss : this.mobs.get(id);
    if (!a || a.dying >= 0) return null;
    a.dying = 0;
    return a;
  }

  forceRemove(id: string): void {
    const a = id === 'boss' ? this.boss : this.mobs.get(id);
    if (a) this.remove(a);
  }

  /** A soft warm disc on the ground under a mob; visible only at night. */
  private makeHalo(model: ModelInstance): THREE.Mesh {
    const mat = new THREE.MeshBasicMaterial({
      map: this.haloTex, color: HALO_COLOR, transparent: true, opacity: 0, depthWrite: false,
      blending: THREE.AdditiveBlending, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    const m = new THREE.Mesh(this.haloGeo, mat);
    m.renderOrder = 2;
    m.visible = false;
    m.userData.size = Math.max(1.6, model.radius * 2.6 + 0.8);
    return m;
  }

  /** t: 0 = day, 1 = night. Mobs get a self-lit tint, glowing eyes and a ground glow. */
  setNight(t: number): void {
    this.night = t;
    for (const a of this.mobs.values()) setModelGlow(a.model, t * MOB_GLOW);
    if (this.boss) setModelGlow(this.boss.model, t * BOSS_GLOW);
  }

  /** Fuse, glow shell and orange ground glow on/off. */
  private applyFast(a: Actor, fast: boolean): void {
    if (a.fast === fast) return;
    a.fast = fast;
    if (fast) {
      const fuse = new THREE.Group();
      fuse.add(new THREE.Mesh(this.fuseCordGeo, this.fuseCordMat));
      const spark = new THREE.Sprite(this.fuseSparkMat);
      spark.position.y = 0.32;
      spark.scale.setScalar(0.26);
      fuse.add(spark);
      // Model-local units (the root carries the mob scale).
      fuse.position.set(0, a.model.height, 0);
      fuse.rotation.z = 0.25;
      const shell = new THREE.Mesh(this.shellGeo, this.shellMat);
      const w = a.model.radius * 2 + 0.16;
      shell.scale.set(w, a.model.height + 0.1, w);
      shell.position.y = -0.04;
      shell.renderOrder = 2;
      a.model.root.add(fuse, shell);
      a.fuse = fuse; a.shell = shell;
      a.sparkT = 0;
    } else {
      if (a.fuse) a.model.root.remove(a.fuse);
      if (a.shell) a.model.root.remove(a.shell);
      a.fuse = null; a.shell = null;
    }
    if (a.halo) (a.halo.material as THREE.MeshBasicMaterial).color.setHex(fast ? FAST.glow : HALO_COLOR);
  }

  private applyBadge(a: Actor, raw: string | undefined): void {
    const text = sanitizeBadge(raw) || null;
    if (text === a.badge) return;
    this.dropBadge(a);
    a.badge = text;
    if (!text) return;
    const { texture, aspect } = badgeTexture(text);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, fog: false }));
    const h = 0.42;
    sprite.scale.set(h * aspect, h, 1);
    sprite.renderOrder = 3;
    a.badgeSprite = sprite;
    this.group.add(sprite);
  }

  private dropBadge(a: Actor): void {
    const s = a.badgeSprite;
    if (!s) return;
    this.group.remove(s);
    s.material.map?.dispose();
    s.material.dispose();
    a.badgeSprite = null;
  }

  private remove(a: Actor): void {
    this.group.remove(a.model.root);
    this.dropBadge(a);
    if (a.halo) { this.group.remove(a.halo); (a.halo.material as THREE.Material).dispose(); }
    a.model.dispose();
    if (a.kind === 'mob') this.mobs.delete(a.id);
    if (a.id === this.approachId) this.approachId = null;
    if (a === this.boss) this.boss = null;
    if (a === this.villager) this.villager = null;
  }

  update(dt: number, t: number, lookAt: THREE.Vector3): void {
    for (const a of this.mobs.values()) this.animate(a, dt, t, lookAt);
    if (this.villager) this.animate(this.villager, dt, t, lookAt);
    if (this.boss) this.animate(this.boss, dt, t, lookAt);
  }

  private animate(a: Actor, dt: number, t: number, lookAt: THREE.Vector3): void {
    const r = a.model.root;
    const bob = a.kind === 'mob' ? Math.abs(Math.sin(t * (a.fast ? FAST.bob : FAST.normalBob) + a.phase)) * 0.18 : 0;
    const fl = a.float ? a.float + Math.sin(t * 2 + a.phase) * 0.15 : 0;
    r.position.set(a.pos.x, a.pos.y + bob + fl, a.pos.z);
    // Face the camera-ish point; the approaching mob faces the figure.
    const look = a.id === this.approachId && a.kind === 'mob' ? this.approachTarget : lookAt;
    r.rotation.y = Math.atan2(look.x - a.pos.x, look.z - a.pos.z);
    animateModel(a.model, t, a.kind === 'boss' ? 0.3 : a.id === this.approachId ? 0.6 : 0, a.phase);
    if (a.dying >= 0) {
      a.dying += dt / 0.35;
      const k = Math.min(1, a.dying);
      r.scale.set(a.scale * (1 + k * 0.4), a.scale * Math.max(0.01, 1 - k), a.scale * (1 + k * 0.4));
      if (k >= 1) this.remove(a);
    } else {
      // Squash and stretch for life.
      const sq = a.kind === 'mob' ? Math.sin(t * 6 + a.phase) * 0.04 : Math.sin(t * 1.5) * 0.02;
      r.scale.set(a.scale * (1 + sq), a.scale * (1 - sq), a.scale * (1 + sq));
    }
    if (a.fast && a.dying < 0) this.animateFuse(a, dt, t);
    const bs = a.badgeSprite;
    if (bs) {
      bs.visible = a.dying < 0;
      bs.position.set(a.pos.x, r.position.y + a.model.height * a.scale + (a.fast ? 0.78 : 0.42), a.pos.z);
    }
    const h = a.halo;
    if (h) {
      // Fast mobs keep an orange ground glow by day too (they are the ones to catch).
      const strength = Math.max(this.night * HALO_OPACITY, a.fast ? FAST.haloDay : 0);
      h.visible = strength > 0.01;
      if (h.visible) {
        // Gentle pulse, so the child's eye is drawn to each mob.
        const pulse = 0.5 + 0.5 * Math.sin(t * (a.fast ? 6 : 3.2) + a.phase * 1.3);
        const fade = a.dying >= 0 ? Math.max(0, 1 - a.dying) : 1;
        (h.material as THREE.MeshBasicMaterial).opacity = strength * (0.65 + 0.35 * pulse) * fade;
        const s = (h.userData.size as number) * a.scale * (0.92 + 0.12 * pulse);
        h.scale.set(s, 1, s);
        h.position.set(a.pos.x, a.pos.y + 0.03, a.pos.z);
      }
    }
  }

  /**
   * Night approach: only the nearest living mob drifts toward `target` (feet position)
   * at `speed` blocks/s along a walkable path (re-planned and re-picked about once a
   * second), stopping just inside `contactDist`. With no path at all (another island
   * part) it glides straight, so night tension never silently stalls.
   * Returns the mover's horizontal distance to the target, or -1 when no mob moves.
   */
  approach(dt: number, target: THREE.Vector3, speed: number, contactDist: number, plan: ApproachPlanner, fastSpeed = speed): number {
    this.repathT -= dt;
    let a = this.approachId ? this.mobs.get(this.approachId) : undefined;
    if (!a || a.dying >= 0 || this.repathT <= 0) {
      let best: Actor | undefined, bestD = Infinity;
      for (const m of this.mobs.values()) {
        if (m.dying >= 0) continue;
        const d = Math.hypot(m.pos.x - target.x, m.pos.z - target.z);
        if (d < bestD) { bestD = d; best = m; }
      }
      if (best !== a) this.approachPath = [];
      a = best;
      this.approachId = a ? a.id : null;
      if (a) {
        this.repathT = 1;
        this.approachPath = plan(Math.floor(a.pos.x), Math.round(a.pos.y), Math.floor(a.pos.z), contactDist * 0.85);
        this.approachIdx = 0;
      }
    }
    if (!a) return -1;
    this.approachTarget.copy(target);
    const dist = Math.hypot(target.x - a.pos.x, target.z - a.pos.z);
    const stopAt = contactDist * 0.85;
    if (dist <= stopAt) return dist;
    let step = (a.fast ? fastSpeed : speed) * dt;
    const path = this.approachPath;
    while (step > 1e-6 && this.approachIdx < path.length) {
      const wp = path[this.approachIdx]!;
      const tx = wp.x + 0.5, tz = wp.z + 0.5;
      const dx = tx - a.pos.x, dz = tz - a.pos.z, d = Math.hypot(dx, dz);
      a.pos.y += (wp.y - a.pos.y) * Math.min(1, dt * 10);
      if (d <= step) { a.pos.x = tx; a.pos.z = tz; step -= d; this.approachIdx++; continue; }
      a.pos.x += (dx / d) * step; a.pos.z += (dz / d) * step;
      step = 0;
    }
    if (step > 1e-6 && this.approachIdx >= path.length) {
      // No (more) path: glide straight toward the figure.
      const dx = target.x - a.pos.x, dz = target.z - a.pos.z, d = Math.hypot(dx, dz);
      const st = Math.min(d - stopAt, step);
      if (st > 0) {
        a.pos.x += (dx / d) * st; a.pos.z += (dz / d) * st;
        const y = this.terrain.standY(Math.floor(a.pos.x), Math.floor(a.pos.z), a.pos.y);
        if (y >= 0) a.pos.y += (y - a.pos.y) * Math.min(1, dt * 10);
      }
    }
    return Math.hypot(target.x - a.pos.x, target.z - a.pos.z);
  }

  stopApproach(): void { this.approachId = null; this.approachPath = []; this.repathT = 0; }



  /** Ray vs actor boxes. Returns the nearest actor and its distance along the ray. */
  hit(ray: THREE.Ray): { actor: Actor; t: number } | null {
    let best: { actor: Actor; t: number } | null = null;
    const p = new THREE.Vector3();
    const test = (a: Actor) => {
      if (a.dying >= 0) return;
      // Generous boxes: small fingers, moving targets.
      const r = Math.max(0.45, a.model.radius * a.scale) + 0.3;
      const h = a.model.height * a.scale + 0.3;
      const y0 = a.model.root.position.y;
      this.tmpBox.min.set(a.pos.x - r, y0, a.pos.z - r);
      this.tmpBox.max.set(a.pos.x + r, y0 + h, a.pos.z + r);
      if (ray.intersectBox(this.tmpBox, p)) {
        const t = p.distanceTo(ray.origin);
        if (!best || t < best.t) best = { actor: a, t };
      }
    };
    for (const a of this.mobs.values()) test(a);
    if (this.villager) test(this.villager);
    if (this.boss) test(this.boss);
    return best;
  }

  /** Flickering spark on the fuse tip, plus a spark particle a few times a second. */
  private animateFuse(a: Actor, dt: number, t: number): void {
    const spark = a.fuse?.children[1];
    if (spark) spark.scale.setScalar(0.22 + 0.1 * Math.abs(Math.sin(t * 23 + a.phase * 5)));
    this.shellMat.opacity = FAST.shellOpacity * (0.75 + 0.25 * Math.sin(t * 6));
    a.sparkT -= dt;
    if (a.sparkT > 0) return;
    a.sparkT += FAST.sparkEvery;
    if (a.sparkT < 0) a.sparkT = FAST.sparkEvery;
    this.sparks++;
    this.spark?.(a.pos.x, a.model.root.position.y + (a.model.height + 0.36) * a.scale, a.pos.z, FAST.sparkColor);
  }

  count(): number {
    let n = 0;
    for (const a of this.mobs.values()) if (a.dying < 0) n++;
    return n;
  }

  /** Live mobs with fast = true. */
  fastCount(): number {
    let n = 0;
    for (const a of this.mobs.values()) if (a.dying < 0 && a.fast) n++;
    return n;
  }

  dispose(): void {
    for (const a of [...this.mobs.values()]) this.remove(a);
    if (this.villager) this.remove(this.villager);
    if (this.boss) this.remove(this.boss);
    this.haloGeo.dispose();
    this.haloTex.dispose();
    this.fuseCordGeo.dispose();
    this.fuseCordMat.dispose();
    this.fuseSparkMat.map?.dispose();
    this.fuseSparkMat.dispose();
    this.shellGeo.dispose();
    this.shellMat.dispose();
  }
}

function actorBase(id: string, kind: Actor['kind'], model: ModelInstance): Actor {
  return {
    id, kind, model, pos: new THREE.Vector3(), phase: 0, dying: -1, float: 0, scale: 1, halo: null,
    fast: false, badge: null, badgeSprite: null, fuse: null, shell: null, sparkT: 0,
  };
}

/** Badge text on a dark stone plate with a gold rim, left to right, in the clear font. */
function badgeTexture(text: string): { texture: THREE.CanvasTexture; aspect: number } {
  const H = 48, PAD = 12;
  const font = '800 34px "Noto Sans Hebrew", "Rubik", "Arial Hebrew", Arial, sans-serif';
  const probe = document.createElement('canvas').getContext('2d');
  let tw = text.length * 20;
  if (probe) { probe.font = font; tw = Math.ceil(probe.measureText(text).width); }
  const W = Math.max(H, tw + PAD * 2);
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ffd54a';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#2b2140';
    ctx.fillRect(4, 4, W - 8, H - 8);
    ctx.font = font;
    ctx.direction = 'ltr';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, W / 2, H / 2 + 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  return { texture: t, aspect: W / H };
}

/** A tiny bright pixel star for the fuse tip. */
function sparkTexture(): THREE.Texture {
  const N = 8;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ffb347'; ctx.fillRect(3, 0, 2, 8); ctx.fillRect(0, 3, 8, 2);
    ctx.fillStyle = '#fff6c0'; ctx.fillRect(2, 2, 4, 4);
  }
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Radial soft disc (bright core, smooth falloff). Generated once. */
function haloTexture(): THREE.Texture {
  const N = 64;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, N, N);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
