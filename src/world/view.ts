/**
 * The floating island WorldView (three.js). Owns renderer, scene, camera,
 * terrain, actors, sky, particles and touch controls. Pure logic lives in
 * gen / grid / dda / mesher / gesture; this file is the WebGL edge.
 */
import * as THREE from 'three';
import type { ArtLibrary } from '../art/types';
import type { BossKind, MobView, WorldTap, WorldView } from '../app/contracts';
import type { BiomeId, BlockId, SaveState, SkinId } from '../core/types';
import { Avatar } from './avatar';
import { OrbitControls } from './controls';
import { raycastVoxels } from './dda';
import { expandWorld, generateIsland } from './gen';
import { VoxelGrid } from './grid';
import { Actors } from './mobs';
import { Particles } from './particles';
import { Sky } from './sky';
import { Terrain } from './terrain';
import { buildBlockAtlas, type BlockAtlas } from './textures';

const BIOME_ORDER: BiomeId[] = ['meadow', 'forest', 'desert', 'mountains', 'caves', 'fire'];
const EXPAND_SEED = 0x51ed;
const NIGHT_MS = 1500;
const DEG = Math.PI / 180;

const DAY_LIGHT = { hemiSky: new THREE.Color('#dff1ff'), hemiGround: new THREE.Color('#8a7a5a'), hemi: 1.9, sun: new THREE.Color('#fff1d6'), sunI: 2.4 };
const NIGHT_LIGHT = { hemiSky: new THREE.Color('#7088d8'), hemiGround: new THREE.Color('#3a3460'), hemi: 1.35, sun: new THREE.Color('#a8bcff'), sunI: 1.1 };

export function createWorldView(art: ArtLibrary): WorldView {
  return new IslandView(art);
}

class IslandView implements WorldView {
  private atlas: BlockAtlas;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(50, 1, 0.5, 1200);
  private renderer: THREE.WebGLRenderer | null = null;
  private container: HTMLElement | null = null;
  private controls: OrbitControls | null = null;
  private resizeObs: ResizeObserver | null = null;
  private terrain: Terrain;
  private avatar: Avatar;
  private actors: Actors;
  private sky = new Sky();
  private particles = new Particles();
  private hemi = new THREE.HemisphereLight();
  private sun = new THREE.DirectionalLight();
  private outline: THREE.Group;
  private outlineMat: THREE.LineBasicMaterial;
  private shadeMat: THREE.MeshBasicMaterial;
  private pressTarget: { x: number; y: number; z: number } | null = null;
  private tapCbs: ((t: WorldTap) => void)[] = [];
  private biomes: string[] = ['meadow'];

  private raf = 0;
  private paused = false;
  private disposed = false;
  private last = 0;
  private time = 0;
  private night = false;
  private nightT = 0;
  private nightFrom = 0;
  private nightStart = -1;

  private fps = 0;
  private frames = 0;
  private fpsWindowStart = 0;
  private runningMs = 0;
  private quality = 2; // 2 = full, 1 = pixel ratio 1, 0 = pixel ratio 1 and no shadows
  private clip: { start: number; dur: number; yaw0: number; resolve: () => void } | null = null;

  private ray = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private lookAt = new THREE.Vector3();
  private center = new THREE.Vector3(16, 6, 16);

  constructor(private art: ArtLibrary) {
    this.atlas = buildBlockAtlas(art);
    this.terrain = new Terrain(this.atlas);
    this.avatar = new Avatar(art, this.terrain);
    this.actors = new Actors(art, this.terrain);
    this.avatar.setSkin('classic');
    this.actors.visible = (x, y, z) => this.visibleFromCamera(x, y, z);

    this.scene.add(this.sky.group, this.terrain.group, this.avatar.group, this.actors.group, this.particles.mesh);
    this.scene.fog = new THREE.Fog(0xa9dcff, 90, 260);
    this.scene.add(this.hemi, this.sun, this.sun.target);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    const sc = this.sun.shadow.camera;
    sc.left = -24; sc.right = 24; sc.top = 24; sc.bottom = -24; sc.near = 1; sc.far = 120;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;

    // Press indicator: crisp outline + darkening shell that grows toward a long-press.
    this.outlineMat = new THREE.LineBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.8, depthTest: true });
    this.shadeMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    this.outline = new THREE.Group();
    this.outline.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.01, 1.01, 1.01)), this.outlineMat));
    this.outline.add(new THREE.Mesh(new THREE.BoxGeometry(1.004, 1.004, 1.004), this.shadeMat));
    this.outline.visible = false;
    this.scene.add(this.outline);

    this.applyNight(0);
    this.load(generateIsland(1), ['meadow']);
  }

  // ───────────── lifecycle ─────────────

  private ensureRenderer(): THREE.WebGLRenderer {
    if (this.renderer) return this.renderer;
    const r = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.domElement.style.display = 'block';
    r.domElement.style.width = '100%';
    r.domElement.style.height = '100%';
    r.domElement.style.touchAction = 'none';
    r.domElement.addEventListener('webglcontextlost', (e) => e.preventDefault());
    this.renderer = r;
    return r;
  }

  mount(container: HTMLElement): void {
    if (this.disposed) return;
    const r = this.ensureRenderer();
    this.container = container;
    container.appendChild(r.domElement);
    this.controls?.dispose();
    this.controls = new OrbitControls(r.domElement, {
      press: (x, y) => this.onPress(x, y),
      cancel: () => { this.pressTarget = null; this.outline.visible = false; },
      tap: (x, y) => this.onTapAt(x, y, false),
      longPress: (x, y) => this.onTapAt(x, y, true),
    });
    this.resizeObs?.disconnect();
    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(container);
    this.resize();
    this.frame(true);
    this.controls.snap();
    this.start();
  }

  private resize(): void {
    if (!this.renderer || !this.container) return;
    const w = Math.max(1, this.container.clientWidth), h = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.frameCamera(false);
  }

  private start(): void {
    if (this.raf || this.paused || this.disposed || !this.renderer) return;
    this.last = performance.now();
    this.fpsWindowStart = this.last;
    this.frames = 0;
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      this.tick(now);
    };
    this.raf = requestAnimationFrame(loop);
  }

  private stop(): void {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) this.stop(); else this.start();
  }

  dispose(): void {
    this.disposed = true;
    this.stop();
    this.resizeObs?.disconnect();
    this.controls?.dispose();
    this.clip?.resolve();
    this.terrain.dispose();
    this.avatar.dispose();
    this.actors.dispose();
    this.sky.dispose();
    this.particles.dispose();
    this.atlas.dispose();
    this.outline.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    this.outlineMat.dispose();
    this.shadeMat.dispose();
    if (this.renderer) {
      this.renderer.domElement.remove();
      this.renderer.dispose();
      this.renderer = null;
    }
    this.tapCbs = [];
  }

  canvas(): HTMLCanvasElement { return this.ensureRenderer().domElement; }

  // ───────────── frame ─────────────

  private tick(now: number): void {
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.time += dt;
    this.frame(false, dt, now);
    this.frames++;
    const span = now - this.fpsWindowStart;
    if (span >= 1000) {
      this.fps = Math.round((this.frames * 1000) / span);
      this.frames = 0;
      this.fpsWindowStart = now;
      this.runningMs += span;
      this.adaptQuality();
    }
  }

  private frame(first: boolean, dt = 0, now = performance.now()): void {
    const c = this.controls;
    if (this.clip && c) {
      const k = Math.min(1, (now - this.clip.start) / this.clip.dur);
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      c.yaw = this.clip.yaw0 + e * Math.PI * 2;
      c.snap();
      if (k >= 1) { const r = this.clip.resolve; this.clip = null; c.enabled = true; r(); }
    }
    if (c) c.update(first ? 1 : dt, this.camera);
    if (this.nightStart >= 0) {
      const k = Math.min(1, (now - this.nightStart) / NIGHT_MS);
      const s = k * k * (3 - 2 * k);
      this.applyNight(this.nightFrom + ((this.night ? 1 : 0) - this.nightFrom) * s);
      if (k >= 1) this.nightStart = -1;
    }
    this.terrain.update(2);
    this.terrain.animate(dt);
    this.avatar.update(dt, this.time);
    this.lookAt.set(this.camera.position.x, this.avatar.pos.y, this.camera.position.z);
    this.actors.update(dt, this.time, this.lookAt);
    this.particles.update(dt);
    this.sky.update(dt, this.camera);
    this.updatePressIndicator();
    this.renderer?.render(this.scene, this.camera);
  }

  private adaptQuality(): void {
    if (!this.renderer || this.runningMs < 2500) return;
    if (this.fps >= 30 || this.quality === 0) return;
    if (this.quality === 2 && this.renderer.getPixelRatio() > 1) {
      this.renderer.setPixelRatio(1);
      this.quality = 1;
    } else {
      this.renderer.shadowMap.enabled = false;
      this.sun.castShadow = false;
      this.scene.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(m)) m.forEach((x) => (x.needsUpdate = true)); else if (m) m.needsUpdate = true;
      });
      this.quality = 0;
    }
    this.runningMs = 0; // re-measure before the next step
  }

  private applyNight(t: number): void {
    this.nightT = t;
    this.sky.setNight(t);
    this.hemi.color.copy(DAY_LIGHT.hemiSky).lerp(NIGHT_LIGHT.hemiSky, t);
    this.hemi.groundColor.copy(DAY_LIGHT.hemiGround).lerp(NIGHT_LIGHT.hemiGround, t);
    this.hemi.intensity = DAY_LIGHT.hemi + (NIGHT_LIGHT.hemi - DAY_LIGHT.hemi) * t;
    this.sun.color.copy(DAY_LIGHT.sun).lerp(NIGHT_LIGHT.sun, t);
    this.sun.intensity = DAY_LIGHT.sunI + (NIGHT_LIGHT.sunI - DAY_LIGHT.sunI) * t;
    (this.scene.fog as THREE.Fog).color.copy(this.sky.horizon);
    this.terrain.setNightGlow(t);
  }

  // ───────────── camera framing ─────────────

  private frameCamera(resetZoom: boolean): void {
    const g = this.terrain.grid;
    let minX = g.sx, maxX = 0, minZ = g.sz, maxZ = 0, any = false;
    for (let x = 0; x < g.sx; x++) for (let z = 0; z < g.sz; z++) {
      if (g.topY(x, z) < 0) continue;
      any = true;
      minX = Math.min(minX, x); maxX = Math.max(maxX, x + 1); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z + 1);
    }
    if (!any) { minX = 0; maxX = g.sx; minZ = 0; maxZ = g.sz; }
    const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
    const radius = Math.max(maxX - minX, maxZ - minZ) / 2 + 1.5;
    this.center.set(cx, 6, cz);
    this.actors.setCenter(new THREE.Vector3(cx, 8, cz));
    this.sky.setCenter(cx, 0, cz);
    // Shadow frustum follows the island.
    this.sun.target.position.set(cx, 4, cz);
    // From the upper left of the default camera view, so shadows fall visibly to the right.
    this.sun.position.set(cx - 10, 32, cz + 22);
    const vfov = this.camera.fov * DEG;
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * this.camera.aspect);
    const fit = radius / Math.sin(Math.min(vfov, hfov) / 2) * 1.02;
    const c = this.controls;
    if (!c) return;
    const first = c.minDist === 14 && c.maxDist === 70;
    c.target.copy(this.center);
    c.minDist = Math.max(8, fit * 0.4);
    c.maxDist = fit * 1.35;
    if (resetZoom || first) c.dist = fit;
    c.dist = Math.min(c.maxDist, Math.max(c.minDist, c.dist));
  }

  // ───────────── input ─────────────

  private screenRay(x: number, y: number): THREE.Ray | null {
    const el = this.renderer?.domElement;
    if (!el) return null;
    const w = el.clientWidth || 1, h = el.clientHeight || 1;
    this.ndc.set((x / w) * 2 - 1, -(y / h) * 2 + 1);
    this.ray.setFromCamera(this.ndc, this.camera);
    return this.ray.ray;
  }

  private voxelAt(ray: THREE.Ray) {
    const g = this.terrain.grid;
    return raycastVoxels(this.terrain.solid, [g.sx, g.sy, g.sz], ray.origin.x, ray.origin.y, ray.origin.z, ray.direction.x, ray.direction.y, ray.direction.z, 400);
  }

  private visibleFromCamera(x: number, y: number, z: number): boolean {
    this.controls?.update(0, this.camera);
    const o = this.camera.position;
    const dx = x - o.x, dy = y - o.y, dz = z - o.z;
    const g = this.terrain.grid;
    const hit = raycastVoxels(this.terrain.solid, [g.sx, g.sy, g.sz], o.x, o.y, o.z, dx, dy, dz, 1);
    return !hit || hit.t > 0.97;
  }

  private onPress(x: number, y: number): void {
    const ray = this.screenRay(x, y);
    const hit = ray ? this.voxelAt(ray) : null;
    const actor = ray ? this.actors.hit(ray) : null;
    this.pressTarget = hit && !(actor && actor.t < hit.t) ? { x: hit.x, y: hit.y, z: hit.z } : null;
  }

  private updatePressIndicator(): void {
    const p = this.pressTarget;
    const prog = this.controls?.pressProgress() ?? -1;
    if (!p || prog < 0.25) { this.outline.visible = false; return; }
    const k = (prog - 0.25) / 0.75;
    this.outline.visible = true;
    this.outline.position.set(p.x + 0.5, p.y + 0.5, p.z + 0.5);
    this.outline.scale.setScalar(1 + Math.sin(k * Math.PI * 6) * 0.015 * k);
    this.shadeMat.opacity = 0.12 + k * 0.4;
    this.outlineMat.color.setRGB(0.07 + k * 0.9, 0.07 + k * 0.9, 0.07 + k * 0.9);
  }

  private onTapAt(x: number, y: number, long: boolean): void {
    this.outline.visible = false;
    this.pressTarget = null;
    const ray = this.screenRay(x, y);
    if (!ray) return;
    const actor = this.actors.hit(ray);
    const hit = this.voxelAt(ray);
    const hitDist = hit ? hit.t * ray.direction.length() : Infinity;
    // Mobs and the boss win over blocks under the finger, even half-hidden behind leaves:
    // they are the targets at night. The villager only wins when it is in front.
    if (actor && (actor.actor.kind !== 'villager' || actor.t < hitDist + 2.5)) {
      const a = actor.actor;
      this.emit(a.kind === 'mob' ? { kind: 'mob', mobId: a.id } : a.kind === 'villager' ? { kind: 'villager' } : { kind: 'boss' });
      return;
    }
    if (!hit) return;
    if (long) {
      const block = this.terrain.get(hit.x, hit.y, hit.z);
      if (!block) return;
      try { navigator.vibrate?.(15); } catch { /* no haptics */ }
      this.emit({ kind: 'break', x: hit.x, y: hit.y, z: hit.z, block });
      return;
    }
    const px = hit.x + hit.nx, py = hit.y + hit.ny, pz = hit.z + hit.nz;
    const inside = hit.nx === 0 && hit.ny === 0 && hit.nz === 0;
    if (!inside && this.terrain.grid.inBounds(px, py, pz) && this.terrain.grid.get(px, py, pz) === 0) {
      this.emit({ kind: 'place', x: px, y: py, z: pz });
    } else {
      this.emit({ kind: 'ground', x: hit.x, z: hit.z });
    }
  }

  private emit(t: WorldTap): void {
    for (const cb of this.tapCbs) cb(t);
  }

  onTap(cb: (t: WorldTap) => void): void { this.tapCbs.push(cb); }

  // ───────────── world data ─────────────

  load(world: SaveState['world'], biomeIds: string[]): void {
    const grid = VoxelGrid.fromSave(world);
    this.biomes = biomeIds.slice();
    this.terrain.load(grid);
    this.avatar.place(world.avatar.x, world.avatar.z);
    this.frameCamera(true);
    this.controls?.snap();
  }

  save(): SaveState['world'] {
    return this.terrain.grid.toSave(this.avatar.cell());
  }

  getBlock(x: number, y: number, z: number): BlockId | null {
    return this.terrain.get(Math.floor(x), Math.floor(y), Math.floor(z));
  }

  setBlock(x: number, y: number, z: number, id: BlockId | null): void {
    this.terrain.set(Math.floor(x), Math.floor(y), Math.floor(z), id);
  }

  expandForBiome(biome: string): void {
    const order = BIOME_ORDER.indexOf(biome as BiomeId);
    if (order < 0) return;
    const next = expandWorld(this.save(), biome as BiomeId, EXPAND_SEED + order);
    if (!this.biomes.includes(biome)) this.biomes.push(biome);
    this.terrain.load(VoxelGrid.fromSave(next));
    this.frameCamera(true);
  }

  setNight(night: boolean, animate = true): void {
    if (night === this.night && this.nightStart < 0) return;
    this.night = night;
    if (!animate) { this.nightStart = -1; this.applyNight(night ? 1 : 0); return; }
    this.nightFrom = this.nightT;
    this.nightStart = performance.now();
  }

  setMobs(mobs: MobView[]): void {
    this.actors.setMobs(mobs, this.controls?.currentYaw() ?? Math.PI / 4);
  }

  defeatMob(mobId: string): Promise<void> {
    const a = this.actors.kill(mobId);
    if (!a) return Promise.resolve();
    const y = a.model.root.position.y;
    this.particles.poof(a.pos.x, y + a.model.height * 0.4, a.pos.z, 0xffe066);
    return new Promise((resolve) => setTimeout(() => { this.actors.forceRemove(mobId); resolve(); }, 650));
  }

  setVillager(visible: boolean): void { this.actors.setVillager(visible); }

  setBoss(kind: BossKind | null): void { this.actors.setBoss(kind, this.controls?.currentYaw() ?? Math.PI / 4); }

  setAvatarSkin(skin: SkinId): void {
    if (skin === this.avatar.currentSkin()) return;
    this.avatar.setSkin(skin);
  }

  walkAvatarTo(x: number, z: number): void { this.avatar.walkTo(x, z); }

  burst(x: number, y: number, z: number, block: BlockId): void {
    this.particles.burst(x, y, z, this.atlas.colors.get(block) ?? [0x888888]);
  }

  orbitClip(durationMs: number): Promise<void> {
    const c = this.controls;
    if (!c || this.paused || !this.renderer) return new Promise((r) => setTimeout(r, durationMs));
    this.clip?.resolve();
    return new Promise((resolve) => {
      c.enabled = false;
      c.pitch = 32 * DEG;
      c.dist = Math.min(c.maxDist, c.dist * 1.05);
      this.clip = { start: performance.now(), dur: Math.max(100, durationMs), yaw0: c.currentYaw(), resolve };
    });
  }

  debug() {
    const a = this.avatar.current();
    return { blocks: this.terrain.count(), mobs: this.actors.count(), night: this.night, fps: this.fps, avatar: { x: a.x, z: a.z } };
  }
}
