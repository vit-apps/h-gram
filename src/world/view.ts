/**
 * The floating island WorldView (three.js). Owns renderer, scene, camera,
 * terrain, actors, sky, particles and touch controls. Pure logic lives in
 * gen / grid / dda / mesher / gesture; this file is the WebGL edge.
 */
import * as THREE from 'three';
import type { ArtLibrary } from '../art/types';
import type { BossKind, CitadelView, MathBossKind, MobView, TableMonumentView, WorldView } from '../app/contracts';
import type { BiomeId, BlockId, IslandId, MathBiomeId, SaveState, SkinId } from '../core/types';
import { Avatar } from './avatar';
import { OrbitControls } from './controls';
import { raycastVoxels } from './dda';
import { DropsView, type DropLike } from './drops';
import { EventMarker, type EventMarkerKind, type MarkerEnv } from './event-marker';
import { biomeCenter, expandWorld, generateIsland } from './gen';
import { VoxelGrid } from './grid';
import { Actors } from './mobs';
import { MAX_ORES, OresView, oreCandidateCells, type OreLike } from './ores';
import { Particles } from './particles';
import { findPath, type PathGrid, type PathTarget } from './path';
import { DEFAULT_REACH, ReachRing, inReachCell, placeCellFor, type Reach } from './reach';
import { MATH_BIOME_ORDER, isMathBiome } from './math-gen';
import { Sky, islandLook, type IslandLook } from './sky';
import { Terrain } from './terrain';
import { buildBlockAtlas, tileUV, type BlockAtlas } from './textures';
import { CROWN_H, FRAME_H, TableFrame, frameStats, pickFrameSite, type Site } from './table-frame';
import { CitadelTower, pickTowerSite } from './citadel-tower';
import type { WalkResult, WalkTarget, WorldDebug, WorldTapNext, WorldViewNext } from './world-api';

const BIOME_ORDER: BiomeId[] = ['meadow', 'forest', 'desert', 'mountains', 'caves', 'fire'];
const EXPAND_SEED = 0x51ed;
/** Expansion seeds of the math island (its own base, so the two islands never look alike). */
const MATH_EXPAND_SEED = 0x3a71;
/** Where each math boss lives: a lobe boss stands at its own lobe's rim when visible (the quarry's at the front). */
const MATH_BOSS_BIOME: Record<MathBossKind, MathBiomeId> = {
  'digit-golem': 'quarry', 'borrow-crow': 'canyon', 'thunder-engine': 'valley', 'tower-warden': 'towers', 'well-spirit': 'wells',
  'mist-serpent': 'falls', 'raging-bull': 'farm', 'web-weaver': 'temple', 'trickster-merchant': 'village',
};
const NIGHT_MS = 1500;
const DEG = Math.PI / 180;

const DAY_LIGHT = { hemiSky: new THREE.Color('#dff1ff'), hemiGround: new THREE.Color('#8a7a5a'), hemi: 1.9, sun: new THREE.Color('#fff1d6'), sunI: 2.4 };
// Cosy-dark, not black: enough moonlight that the island and its edges still read.
const NIGHT_LIGHT = { hemiSky: new THREE.Color('#8ea4f0'), hemiGround: new THREE.Color('#4e4884'), hemi: 1.9, sun: new THREE.Color('#b8c8ff'), sunI: 1.45 };
/** Share of the island's night shift that also tints the moonlight (the sky takes all of it). */
const MOON_TINT = 0.5;

/** An island from its biome ids when load() is called without one: any math biome → math. */
export function inferIsland(biomeIds: readonly string[]): IslandId {
  return biomeIds.some(isMathBiome) ? 'math' : 'word';
}
/** World HUD bands (CSS px) owned by the UI: top status bar, bottom mode buttons + hotbar. */
const HUD_TOP = 96, HUD_BOTTOM = 156;
/** Blocks should be at least this many CSS px wide at the default zoom (finger-friendly). */
const MIN_BLOCK_PX = 15;
/** Default camera yaw (controls.ts): the event chest prefers the rim the child sees first. */
const FRONT_YAW = Math.PI / 4;
const UP = new THREE.Vector3(0, 1, 0);
/** Event beacon: seconds between sparks, and spark colour per event kind. */
const SPARK_EVERY = 0.2;
const SPARK_COLOR: Record<EventMarkerKind, number> = { map: 0xffd54a, chest: 0x7fe8ff, trader: 0x6dff8a };
/** A tap within this many blocks behind a block hit still opens the chest (half-hidden by grass/leaves). */
const MARKER_TAP_SLACK = 1.5;
/** A drop's hit box wins over the block behind it within this slack (blocks). */
const DROP_TAP_SLACK = 1;
/** Heights (fraction of a mob's height) tried by mobScreen, best first. */
const MOB_PROBE = [0.5, 0.3, 0.75, 0.1, 0.95];
/** ADR-0043: a walk taking longer than this resolves as 'nearest'. */
const WALK_TIMEOUT_S = 6;
/** onAvatarMove rate while walking. */
const MOVE_EVERY_S = 0.1;
/** Night approach: contact is re-reported at most this often while touching (the caller owns the cooldown). */
const CONTACT_REPEAT_S = 1;
/** Camera follow (ADR-0043): deadzone, lerp rate, pause after a manual drag. */
const FOLLOW_DEADZONE = 2.5, FOLLOW_RATE = 1.5, FOLLOW_PAUSE_MS = 1500;
/** A tap within this many blocks behind a block hit still picks the frame / tower (grass in front). */
const STRUCTURE_TAP_SLACK = 0.6;
/** The wall (a complete table) lifts the island's moonlight by this much at full night. */
const WALL_NIGHT_LIGHT = 0.35;

/** Returns the island view behind the shared WorldView contract. */
export function createWorldView(art: ArtLibrary): WorldView {
  return new IslandView(art);
}

/** Same view (dev harness, tests). */
export function createIslandView(art: ArtLibrary): WorldViewNext {
  return new IslandView(art);
}

/** Test/debug window into the view's look and actors (null for any other WorldView). */
export interface WorldViewInspect {
  /** Current colors as 0xRRGGBB (sky top/bottom at the current blend, fog, clouds, island night mid, bounce light). */
  look(): { skyTop: number; skyBottom: number; fog: number; cloud: number; nightMid: number; ground: number };
  mobs(): { id: string; fast: boolean; badge: string | null; fuse: boolean; glow: boolean; badgeSprite: boolean }[];
  mobBodies(): { id: string; y: number }[];
  badgeSprites(): number;
  /** Fuse spark particles emitted so far. */
  sparks(): number;
  boss(): { x: number; y: number; z: number } | null;
  /** Advance one frame by dt seconds without a renderer. */
  step(dt: number): void;
}

export function inspectWorldView(v: WorldView): WorldViewInspect | null {
  return v instanceof IslandView ? v.inspect() : null;
}

interface Walk { resolve: (r: WalkResult) => void; status: 'arrived' | 'nearest'; elapsed: number }

class IslandView implements WorldViewNext {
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
  private tapCbs: ((t: WorldTapNext) => void)[] = [];
  private highlighted = false;
  private reach: Reach = { ...DEFAULT_REACH };
  private reachRing = new ReachRing();
  private dropsView: DropsView;
  private oresView: OresView;
  private ores: OreLike[] = [];
  private walk: Walk | null = null;
  private moveCbs: ((p: { x: number; y: number; z: number }) => void)[] = [];
  private moveT = 0;
  private wasMoving = false;
  private contactCbs: ((mobId: string) => void)[] = [];
  private approachOpts: { speed: number; fastSpeed: number; contactDist: number } | null = null;
  private contactT = 0;
  private follow = false;
  private pathGrid: PathGrid;
  private planApproach = (x: number, y: number, z: number, stopWithin: number) => {
    const p = this.avatar.pos;
    const r = findPath(this.pathGrid, { x, y, z }, { x: p.x, z: p.z, point: true }, stopWithin);
    return r.path;
  };
  private sparkFn = (x: number, y: number, z: number, color: number) => this.particles.spark(x, y, z, color);
  private projV = new THREE.Vector3();
  private planeHit = new THREE.Vector3();
  private biomes: string[] = ['meadow'];
  private island: IslandId = 'word';
  private look: IslandLook;
  private dayGround = new THREE.Color();
  private nightSky = new THREE.Color();
  private nightGround = new THREE.Color();
  private marker = new EventMarker();
  private tableFrame: TableFrame;
  private tower: CitadelTower;
  /** Column → [y0, y1) occupied by the frame or the tower (walking and ore spots avoid them). */
  private structCols = new Map<number, [number, number]>();
  private markerMesh: THREE.Mesh;
  private markerMat: THREE.MeshLambertMaterial;
  private sparkT = 0;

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
  private tmpPlane = new THREE.Plane();
  private ndc = new THREE.Vector2();
  private lookAt = new THREE.Vector3();
  private center = new THREE.Vector3(16, 6, 16);
  private fitCam = new THREE.PerspectiveCamera();
  private fitDist = 0;

  constructor(private art: ArtLibrary) {
    this.atlas = buildBlockAtlas(art);
    this.look = this.lookFor('word');
    this.terrain = new Terrain(this.atlas);
    this.avatar = new Avatar(art, this.terrain);
    this.actors = new Actors(art, this.terrain);
    this.avatar.setSkin('classic');
    this.actors.visible = (x, y, z) => this.visibleFromCamera(x, y, z);
    this.actors.spark = this.sparkFn;
    this.dropsView = new DropsView(this.atlas);
    this.oresView = new OresView(this.atlas);
    this.reachRing.setRadius(this.reach.radius);
    const terrain = this.terrain;
    this.pathGrid = {
      get sx() { return terrain.grid.sx; },
      get sy() { return terrain.grid.sy; },
      get sz() { return terrain.grid.sz; },
      solid: (x, y, z) => terrain.standable(x, y, z) || this.structSolid(x, y, z),
    };
    const fx = {
      spark: (x: number, y: number, z: number, color: number) => this.particles.spark(x, y, z, color),
      burst: (x: number, y: number, z: number, colors: number[]) => this.particles.burst(x, y, z, colors),
    };
    this.tableFrame = new TableFrame(fx);
    this.tower = new CitadelTower(this.atlas, this.terrain.materials, fx.spark);

    this.scene.add(this.sky.group, this.terrain.group, this.avatar.group, this.actors.group, this.particles.mesh,
      this.dropsView.mesh, this.oresView.group, this.reachRing.mesh, this.tableFrame.group, this.tower.group);
    this.scene.fog = new THREE.Fog(0xa9dcff, 90, 260);
    this.scene.add(this.hemi, this.sun, this.sun.target);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    const sc = this.sun.shadow.camera;
    sc.left = -24; sc.right = 24; sc.top = 24; sc.bottom = -24; sc.near = 1; sc.far = 120;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;

    // Highlight (the block the action ring acts on): crisp light outline + a faint lightening shell.
    this.outlineMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthTest: true });
    this.shadeMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.14, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    this.outline = new THREE.Group();
    this.outline.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.01, 1.01, 1.01)), this.outlineMat));
    this.outline.add(new THREE.Mesh(new THREE.BoxGeometry(1.004, 1.004, 1.004), this.shadeMat));
    this.outline.visible = false;
    this.scene.add(this.outline);

    // Event chest: one small textured box from the block atlas, pulsing emissive glow.
    this.markerMat = new THREE.MeshLambertMaterial({ map: this.atlas.texture, emissive: 0xfff0c0, emissiveMap: this.atlas.texture, emissiveIntensity: 0.3 });
    this.markerMesh = new THREE.Mesh(chestGeometry(this.atlas), this.markerMat);
    this.markerMesh.castShadow = true;
    this.markerMesh.visible = false;
    this.scene.add(this.markerMesh);

    this.setIslandLook('word');
    this.load(generateIsland(1), ['meadow'], 'word');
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
      press: () => {},
      cancel: () => {},
      tap: (x, y) => this.onTapAt(x, y),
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
    this.endWalk('cancelled');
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
    this.markerMesh.geometry.dispose();
    this.markerMat.dispose();
    this.dropsView.dispose();
    this.oresView.dispose();
    this.reachRing.dispose();
    this.tableFrame.dispose();
    this.tower.dispose();
    if (this.renderer) {
      this.renderer.domElement.remove();
      this.renderer.dispose();
      this.renderer = null;
    }
    this.tapCbs = [];
    this.moveCbs = [];
    this.contactCbs = [];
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
    if (c && this.follow && !this.clip) this.followAvatar(dt, now);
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
    this.updateWalk(dt);
    if (this.approachOpts && dt > 0) this.updateApproach(dt);
    this.lookAt.set(this.camera.position.x, this.avatar.pos.y, this.camera.position.z);
    this.actors.update(dt, this.time, this.lookAt);
    this.animateMarker(dt);
    this.dropsView.update(dt, this.camera);
    this.oresView.update(dt, this.time, this.nightT, this.sparkFn);
    const ap = this.avatar.pos;
    this.reachRing.update(dt, ap.x, ap.y, ap.z, this.time, this.nightT);
    this.tableFrame.update(dt, this.time, this.nightT);
    this.tower.update(dt);
    this.particles.update(dt);
    this.sky.update(dt, this.camera);
    if (this.highlighted) this.outline.scale.setScalar(1 + Math.sin(this.time * 6) * 0.012);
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
    this.hemi.color.copy(DAY_LIGHT.hemiSky).lerp(this.nightSky, t);
    this.hemi.groundColor.copy(this.dayGround).lerp(this.nightGround, t);
    this.hemi.intensity = DAY_LIGHT.hemi + (NIGHT_LIGHT.hemi - DAY_LIGHT.hemi) * t + (this.wallShown() ? WALL_NIGHT_LIGHT * t : 0);
    this.sun.color.copy(DAY_LIGHT.sun).lerp(NIGHT_LIGHT.sun, t);
    this.sun.intensity = DAY_LIGHT.sunI + (NIGHT_LIGHT.sunI - DAY_LIGHT.sunI) * t;
    (this.scene.fog as THREE.Fog).color.copy(this.sky.horizon);
    this.terrain.setNightGlow(t);
    this.actors.setNight(t);
  }

  // ───────────── island look ─────────────

  private lookFor(island: IslandId): IslandLook {
    const p = this.art.islandPalette(island);
    const cs = this.atlas.colors.get(p.rim);
    return islandLook(p, cs?.length ? averageColor(cs) : undefined);
  }

  /** Palette, sky, fog, clouds and light tint of an island (keeps the day/night blend). */
  private setIslandLook(island: IslandId): void {
    this.island = island;
    const l = this.look = this.lookFor(island);
    this.dayGround.copy(l.groundDay);
    const k = MOON_TINT, d = l.nightShift;
    const tinted = (out: THREE.Color, base: THREE.Color) => out.setRGB(
      Math.min(1, Math.max(0, base.r + d.r * k)), Math.min(1, Math.max(0, base.g + d.g * k)), Math.min(1, Math.max(0, base.b + d.b * k)));
    tinted(this.nightSky, NIGHT_LIGHT.hemiSky);
    tinted(this.nightGround, NIGHT_LIGHT.hemiGround);
    this.sky.setLook(l);
    this.applyNight(this.nightT);
  }

  inspect(): WorldViewInspect {
    return {
      look: () => {
        const c = this.sky.colors();
        return { skyTop: c.top, skyBottom: c.bottom, fog: (this.scene.fog as THREE.Fog).color.getHex(), cloud: c.cloud, nightMid: this.look.night.mid.getHex(), ground: this.hemi.groundColor.getHex() };
      },
      mobs: () => [...this.actors.mobs.values()].filter((a) => a.dying < 0).map((a) => ({
        id: a.id, fast: a.fast, badge: a.badge, fuse: !!a.fuse, glow: !!a.shell, badgeSprite: !!a.badgeSprite,
      })),
      mobBodies: () => [...this.actors.mobs.values()].filter((a) => a.dying < 0).map((a) => ({ id: a.id, y: a.model.root.position.y })),
      badgeSprites: () => this.actors.group.children.filter((o) => o instanceof THREE.Sprite).length,
      sparks: () => this.actors.sparks,
      boss: () => { const b = this.actors.boss; return b ? { x: b.pos.x, y: b.pos.y, z: b.pos.z } : null; },
      step: (dt) => { this.time += dt; this.frame(false, dt, performance.now()); },
    };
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
    this.center.set(cx, 6, cz);
    this.actors.setCenter(new THREE.Vector3(cx, 8, cz));
    this.sky.setCenter(cx, 0, cz);
    // Shadow frustum follows the island.
    this.sun.target.position.set(cx, 4, cz);
    // From the upper left of the default camera view, so shadows fall visibly to the right.
    this.sun.position.set(cx - 10, 32, cz + 22);
    const c = this.controls;
    const el = this.container;
    if (!c || !el) return;
    const w = Math.max(1, el.clientWidth), h = Math.max(1, el.clientHeight);
    const top = Math.min(HUD_TOP, h * 0.16), bottom = Math.min(HUD_BOTTOM, h * 0.25);
    const first = c.minDist === 14 && c.maxDist === 70;
    c.target.copy(this.center);
    const fit = this.fitIsland(c.yaw, c.pitch, w, h, top, bottom);
    const prevFit = this.fitDist;
    this.fitDist = fit.dist;
    // Pinch limits: close enough for detail, far enough to see the whole archipelago.
    c.minDist = Math.max(6, fit.dist * 0.35);
    c.maxDist = Math.max(fit.wholeDist * 1.3, fit.dist * 1.2);
    if (resetZoom || first || prevFit <= 0) c.dist = fit.dist;
    else c.dist *= fit.dist / prevFit; // keep the child's zoom level across resizes
    c.dist = Math.min(c.maxDist, Math.max(c.minDist, c.dist));
    this.camera.setViewOffset(w, h, fit.offX, fit.offY, w, h);
    this.camera.updateProjectionMatrix();
    this.sky.setViewport(w, h, top, fit.offX, fit.offY);
  }

  /**
   * Fits the island's projected silhouette into the free band between the HUD bars,
   * for the given orbit angles. Returns the camera distance, the distance at which the
   * whole island fits, and a view offset (px) that centres the island in the band.
   */
  private fitIsland(yaw: number, pitch: number, w: number, h: number, top: number, bottom: number) {
    const g = this.terrain.grid;
    // Silhouette points: top corners of every column, bottom corners of rim columns.
    const pts: number[] = [];
    for (let x = 0; x < g.sx; x++) for (let z = 0; z < g.sz; z++) {
      const ty = g.topY(x, z);
      if (ty < 0) continue;
      pts.push(x, ty + 1, z, x + 1, ty + 1, z, x, ty + 1, z + 1, x + 1, ty + 1, z + 1);
      const rim = g.topY(x - 1, z) < 0 || g.topY(x + 1, z) < 0 || g.topY(x, z - 1) < 0 || g.topY(x, z + 1) < 0;
      if (!rim) continue;
      let by = 0;
      while (by < ty && g.get(x, by, z) === 0) by++;
      pts.push(x, by, z, x + 1, by, z, x, by, z + 1, x + 1, by, z + 1);
    }
    if (!pts.length) pts.push(this.center.x, this.center.y, this.center.z);
    const cam = this.fitCam;
    cam.fov = this.camera.fov; cam.aspect = w / h; cam.near = this.camera.near; cam.far = this.camera.far;
    cam.clearViewOffset();
    cam.updateProjectionMatrix();
    const vp = new THREE.Matrix4(), v = new THREE.Vector3();
    const t = this.center;
    const box = { x0: 0, x1: 0, y0: 0, y1: 0 };
    const project = (dist: number): boolean => {
      cam.position.set(t.x + Math.sin(yaw) * Math.cos(pitch) * dist, t.y + Math.sin(pitch) * dist, t.z + Math.cos(yaw) * Math.cos(pitch) * dist);
      cam.lookAt(t);
      cam.updateMatrixWorld();
      vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      box.x0 = box.y0 = Infinity; box.x1 = box.y1 = -Infinity;
      const e = vp.elements;
      for (let i = 0; i < pts.length; i += 3) {
        v.set(pts[i]!, pts[i + 1]!, pts[i + 2]!);
        const wc = e[3]! * v.x + e[7]! * v.y + e[11]! * v.z + e[15]!;
        if (wc <= 0.1) return false; // behind the camera
        v.applyMatrix4(vp);
        const px = (v.x + 1) * 0.5 * w, py = (1 - v.y) * 0.5 * h;
        if (px < box.x0) box.x0 = px; if (px > box.x1) box.x1 = px;
        if (py < box.y0) box.y0 = py; if (py > box.y1) box.y1 = py;
      }
      return true;
    };
    const availW = w - 16, availH = h - top - bottom - 12;
    const solve = (maxW: number, maxH: number): number => {
      let lo = 2, hi = 2000;
      for (let k = 0; k < 32; k++) {
        const mid = (lo + hi) / 2;
        if (project(mid) && box.x1 - box.x0 <= maxW && box.y1 - box.y0 <= maxH) hi = mid; else lo = mid;
      }
      return hi;
    };
    const wholeDist = solve(availW, availH);
    // Tall phones: the island is width-limited and leaves empty sky, so let its rim run
    // a little past the sides (up to 14%) to use the band's height.
    const tall = Math.min(1, Math.max(0, (availH / availW - 1.2) / 0.6));
    let dist = tall > 0 ? solve(availW * (1 + 0.14 * tall), availH) : wholeDist;
    // Finger-friendly default: if blocks are still too small, zoom in further
    // (orbit and pinch reveal the rest).
    const halfH = Math.tan((cam.fov * DEG) / 2);
    const blockPx = (d: number) => h / (2 * d * halfH);
    if (blockPx(dist) < MIN_BLOCK_PX) dist = Math.max(solve(availW * 1.25, availH * 1.12), h / (2 * MIN_BLOCK_PX * halfH));
    project(dist);
    // Slightly below the band's middle: transient banners sit under the top HUD.
    const bandCy = top + (h - top - bottom) * 0.54;
    const offX = (box.x0 + box.x1) / 2 - w / 2;
    const offY = (box.y0 + box.y1) / 2 - bandCy;
    return { dist, wholeDist, offX, offY };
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

  private onTapAt(x: number, y: number): void {
    // A new tap always cancels the current walk (ADR-0043).
    if (this.walk) { this.avatar.stop(); this.endWalk('cancelled'); }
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
    const o = ray.origin, d = ray.direction;
    // The table frame and the citadel tower: in front of the blocks behind them.
    const ft = this.tableFrame.hit(o, d), tt = this.tower.hit(o, d);
    const sd = Math.min(ft ?? Infinity, tt ?? Infinity) * d.length();
    if (sd < hitDist + STRUCTURE_TAP_SLACK) {
      this.emit(ft !== null && (tt === null || ft <= tt) ? { kind: 'table' } : { kind: 'citadel' });
      return;
    }
    // Event chest: below mobs, above drops and blocks.
    const mt = this.marker.hit(o.x, o.y, o.z, d.x, d.y, d.z);
    if (mt !== null && mt * d.length() < hitDist + MARKER_TAP_SLACK) {
      this.emit({ kind: 'event' });
      return;
    }
    // Drops: an enlarged hit box that wins over the block they lie on.
    const dh = this.dropsView.hit(ray);
    const plantHit = !!hit && !this.terrain.standable(hit.x, hit.y, hit.z);
    if (dh && (dh.t < hitDist + DROP_TAP_SLACK || plantHit)) {
      this.emit({ kind: 'drop', dropId: dh.id });
      return;
    }
    if (hit) {
      const block = this.terrain.get(hit.x, hit.y, hit.z);
      if (block) {
        const feet = this.avatar.feetCell();
        this.emit({
          kind: 'block', x: hit.x, y: hit.y, z: hit.z, block,
          place: placeCellFor(this.terrain.grid, hit, feet),
          inReach: inReachCell(feet, hit, this.reach),
        });
        return;
      }
    }
    // Empty (sky past the rim): walk toward where the ray crosses the figure's feet level.
    const g = this.terrain.grid;
    const plane = this.tmpPlane.set(UP, -this.avatar.pos.y);
    if (!ray.intersectPlane(plane, this.planeHit)) return;
    const gx = Math.floor(this.planeHit.x), gz = Math.floor(this.planeHit.z);
    if (gx < 0 || gz < 0 || gx >= g.sx || gz >= g.sz) return;
    this.emit({ kind: 'ground', x: gx, z: gz });
  }

  private emit(t: WorldTapNext): void {
    for (const cb of this.tapCbs) cb(t);
  }

  onTap(cb: (t: WorldTapNext) => void): void { this.tapCbs.push(cb); }

  // ───────────── reach, highlight, projection ─────────────

  setReach(r: Reach): void {
    this.reach = { radius: r.radius, up: r.up, down: r.down };
    this.reachRing.setRadius(r.radius);
  }

  showReach(on: boolean): void { this.reachRing.show(on); }

  highlight(cell: { x: number; y: number; z: number } | null): void {
    this.highlighted = !!cell;
    this.outline.visible = !!cell;
    if (cell) { this.outline.position.set(cell.x + 0.5, cell.y + 0.5, cell.z + 0.5); this.outline.scale.setScalar(1); }
  }

  project(x: number, y: number, z: number): { x: number; y: number } | null {
    const el = this.renderer?.domElement;
    if (!el || !this.container) return null;
    this.controls?.update(0, this.camera);
    this.camera.updateMatrixWorld();
    const v = this.projV.set(x, y, z).project(this.camera);
    if (!Number.isFinite(v.x) || v.z < -1 || v.z > 1) return null;
    const w = el.clientWidth || 1, h = el.clientHeight || 1;
    return { x: (v.x + 1) * 0.5 * w, y: (1 - v.y) * 0.5 * h };
  }

  /**
   * Canvas-local CSS px of a spot on the index-th live mob (setMobs order) that a tap there
   * picks that mob, or null (no such mob, dying, off screen or not mounted). Test/debug hook.
   */
  mobScreen(index: number): { x: number; y: number } | null {
    let i = 0;
    for (const a of this.actors.mobs.values()) {
      if (a.dying >= 0) continue;
      if (i++ !== index) continue;
      const h = a.model.height * a.scale;
      for (const f of MOB_PROBE) {
        const p = this.project(a.pos.x, a.model.root.position.y + h * f, a.pos.z);
        if (!p) continue;
        const ray = this.screenRay(p.x, p.y);
        if (ray && this.actors.hit(ray)?.actor === a) return p;
      }
      return null;
    }
    return null;
  }

  // ───────────── walking ─────────────

  walkTo(target: WalkTarget, stopWithin = 0): Promise<WalkResult> {
    if (this.walk) this.endWalk('cancelled');
    const t = this.resolveTarget(target);
    if (!t) return Promise.resolve('nearest');
    const r = findPath(this.pathGrid, this.avatar.feetCell(), t, Math.max(0, stopWithin));
    if (r.path.length === 0) {
      if (this.avatar.isMoving()) this.avatar.stop();
      return Promise.resolve(r.status);
    }
    this.avatar.walkPath(r.path);
    return new Promise((resolve) => { this.walk = { resolve, status: r.status, elapsed: 0 }; });
  }

  walkAvatarTo(x: number, z: number): void { void this.walkTo({ x, z }); }

  private resolveTarget(t: WalkTarget): PathTarget | null {
    if ('mobId' in t) {
      const a = this.actors.mobs.get(t.mobId);
      return a && a.dying < 0 ? { x: a.pos.x, z: a.pos.z, point: true } : null;
    }
    if ('actor' in t) {
      if (t.actor === 'event') { const c = this.marker.cell(); return c ? { x: c.x, z: c.z } : null; }
      if (t.actor === 'table' || t.actor === 'citadel') {
        const s = t.actor === 'table' ? this.tableFrame : this.tower;
        return s.group.visible ? s.standCell() : null;
      }
      const a = t.actor === 'villager' ? this.actors.villager : this.actors.boss;
      return a ? { x: a.pos.x, z: a.pos.z, point: true } : null;
    }
    if ('dropId' in t) {
      const p = this.dropsView.position(t.dropId);
      return p ? { x: Math.floor(p.x), z: Math.floor(p.z) } : null;
    }
    return { x: Math.floor(t.x), z: Math.floor(t.z) };
  }

  private endWalk(r: WalkResult): void {
    const w = this.walk;
    if (!w) return;
    this.walk = null;
    w.resolve(r);
  }

  private updateWalk(dt: number): void {
    const moving = this.avatar.isMoving();
    if (this.walk) {
      this.walk.elapsed += dt;
      if (!moving) this.endWalk(this.walk.status);
      else if (this.walk.elapsed > WALK_TIMEOUT_S) { this.avatar.stop(); this.endWalk('nearest'); }
    }
    if (this.moveCbs.length) {
      this.moveT += dt;
      // ~10 Hz while moving, plus one final report when the figure stops.
      if ((moving && this.moveT >= MOVE_EVERY_S) || (!moving && this.wasMoving)) {
        this.moveT = 0;
        const p = this.avatarPos();
        for (const cb of this.moveCbs) cb(p);
      }
    }
    this.wasMoving = moving;
  }

  avatarPos(): { x: number; y: number; z: number } {
    const p = this.avatar.pos;
    return { x: p.x, y: p.y, z: p.z };
  }

  onAvatarMove(cb: (p: { x: number; y: number; z: number }) => void): void { this.moveCbs.push(cb); }

  setCameraFollow(on: boolean): void { this.follow = on; }

  /** Soft follow: the orbit target drifts toward the figure outside a deadzone; yaw and zoom stay the child's. */
  private followAvatar(dt: number, now: number): void {
    const c = this.controls!;
    if (now - c.lastDragAt < FOLLOW_PAUSE_MS || dt <= 0) return;
    const p = this.avatar.pos;
    const dx = p.x - c.target.x, dz = p.z - c.target.z;
    const d = Math.hypot(dx, dz);
    if (d <= FOLLOW_DEADZONE) return;
    const move = (d - FOLLOW_DEADZONE) * Math.min(1, FOLLOW_RATE * dt);
    c.target.x += (dx / d) * move;
    c.target.z += (dz / d) * move;
  }

  // ───────────── drops & ores ─────────────

  setDrops(drops: DropLike[]): void { this.dropsView.set(drops); }

  collectFx(dropId: number): void {
    const p = this.dropsView.position(dropId);
    if (p) for (let k = 0; k < 3; k++) this.particles.spark(p.x, p.y + 0.4, p.z, 0xfff6c0);
    this.dropsView.collect(dropId);
  }

  /**
   * Ore spots are real voxels: a new spot is placed into its (air) cell, a spot that
   * left the list has its ore voxel removed. Only spots whose voxel is that ore glow.
   */
  setOres(ores: OreLike[]): void {
    const next = ores.slice(0, MAX_ORES);
    for (const o of this.ores) {
      if (next.some((n) => n.id === o.id)) continue;
      if (this.terrain.get(o.x, o.y, o.z) === o.block) this.setBlock(o.x, o.y, o.z, null);
    }
    for (const o of next) if (this.terrain.get(o.x, o.y, o.z) === null) this.setBlock(o.x, o.y, o.z, o.block);
    this.ores = next.map((o) => ({ ...o }));
    this.oresView.set(this.ores.filter((o) => this.terrain.get(o.x, o.y, o.z) === o.block));
  }

  oreCandidates(): { x: number; y: number; z: number }[] {
    const ex: { x: number; z: number }[] = [this.avatar.current(), this.avatar.cell()];
    for (const a of this.actors.mobs.values()) ex.push({ x: Math.floor(a.pos.x), z: Math.floor(a.pos.z) });
    for (const a of [this.actors.villager, this.actors.boss]) if (a) ex.push({ x: Math.floor(a.pos.x), z: Math.floor(a.pos.z) });
    const m = this.marker.cell();
    if (m) ex.push({ x: m.x, z: m.z });
    for (const o of this.ores) ex.push({ x: o.x, z: o.z });
    for (const k of this.structCols.keys()) ex.push({ x: k % 256, z: Math.floor(k / 256) });
    return oreCandidateCells(this.terrain.grid, ex, { grid: this.pathGrid, from: this.avatar.feetCell(), reach: this.reach });
  }

  // ───────────── night approach ─────────────

  setMobApproach(opts: { speed: number; fastSpeed?: number; contactDist: number } | null): void {
    this.approachOpts = opts ? { speed: opts.speed, fastSpeed: opts.fastSpeed ?? opts.speed, contactDist: opts.contactDist } : null;
    this.contactT = 0;
    if (!opts) this.actors.stopApproach();
  }

  onMobContact(cb: (mobId: string) => void): void { this.contactCbs.push(cb); }

  private updateApproach(dt: number): void {
    const o = this.approachOpts!;
    const d = this.actors.approach(dt, this.avatar.pos, o.speed, o.contactDist, this.planApproach, o.fastSpeed);
    this.contactT -= dt;
    const id = this.actors.approachId;
    if (d < 0 || !id || d > o.contactDist || this.contactT > 0) return;
    this.contactT = CONTACT_REPEAT_S;
    for (const cb of this.contactCbs) cb(id);
  }

  // ───────────── world data ─────────────

  load(world: SaveState['world'], biomeIds: string[], island?: IslandId): void {
    this.endWalk('cancelled');
    const isl = island ?? inferIsland(biomeIds);
    if (isl !== this.island) this.setIslandLook(isl);
    const grid = VoxelGrid.fromSave(world);
    this.biomes = biomeIds.slice();
    this.terrain.load(grid);
    this.avatar.place(world.avatar.x, world.avatar.z);
    this.frameCamera(true);
    this.controls?.snap();
    this.placeStructures();
    this.marker.relayout(this.markerEnv());
  }

  save(): SaveState['world'] {
    return this.terrain.grid.toSave(this.avatar.cell());
  }

  getBlock(x: number, y: number, z: number): BlockId | null {
    return this.terrain.get(Math.floor(x), Math.floor(y), Math.floor(z));
  }

  setBlock(x: number, y: number, z: number, id: BlockId | null): void {
    const bx = Math.floor(x), by = Math.floor(y), bz = Math.floor(z);
    this.terrain.set(bx, by, bz, id);
    this.marker.blockChanged(bx, by, bz, this.markerEnv());
  }

  expandForBiome(biome: string): void {
    // Only the loaded island's own biomes grow it (a stray word unlock never paints the math island).
    const math = this.island === 'math';
    const order = math ? MATH_BIOME_ORDER.indexOf(biome as MathBiomeId) : BIOME_ORDER.indexOf(biome as BiomeId);
    if (order < 0) return;
    const next = expandWorld(this.save(), biome as BiomeId | MathBiomeId, (math ? MATH_EXPAND_SEED : EXPAND_SEED) + order);
    if (!this.biomes.includes(biome)) this.biomes.push(biome);
    this.terrain.load(VoxelGrid.fromSave(next));
    this.frameCamera(true);
    this.placeStructures();
    this.marker.relayout(this.markerEnv());
  }

  setNight(night: boolean, animate = true): void {
    if (night === this.night && this.nightStart < 0) return;
    this.night = night;
    this.marker.setNight(night);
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

  setVillager(visible: boolean): void { this.actors.setVillager(visible); this.relayoutMarkerIfCrowded(); }

  setBoss(kind: BossKind | null): void {
    this.actors.setBoss(kind, this.controls?.currentYaw() ?? Math.PI / 4, kind ? this.bossLobeYaw(kind) : null);
    this.relayoutMarkerIfCrowded();
  }

  /** A math lobe boss's direction from the island center (edgeSpot yaw), when its lobe is grown. */
  private bossLobeYaw(kind: BossKind): number | null {
    if (this.island !== 'math' || !(kind in MATH_BOSS_BIOME)) return null;
    const biome = MATH_BOSS_BIOME[kind as MathBossKind];
    if (biome === 'quarry' || !this.biomes.includes(biome)) return null;
    const c = biomeCenter(biome);
    return Math.atan2(c.x - this.center.x, c.z - this.center.z);
  }

  // ───────────── phase 2: the table frame and the citadel tower ─────────────

  private tableView: TableMonumentView | null = null;
  private citadelView: CitadelView | null = null;

  /** The multiplication-table frame (math island only; null hides it). Taps report { kind: 'table' }. */
  setTableMonument(view: TableMonumentView | null): void {
    this.tableView = view;
    const wasPlaced = !!this.tableFrame.site;
    this.tableFrame.set(this.island === 'math' ? view : null);
    if (!wasPlaced || !view) this.placeStructures();
    this.applyNight(this.nightT);
  }

  /** The citadel tower (word island only; null hides it). Taps report { kind: 'citadel' }. */
  setCitadel(view: CitadelView | null): void {
    this.citadelView = view;
    const wasPlaced = !!this.tower.site;
    this.tower.set(this.island === 'word' ? view : null);
    if (!wasPlaced || !view) this.placeStructures();
  }

  /** The wall shows (a complete table on the math island). */
  private wallShown(): boolean {
    return this.island === 'math' && !!this.tableView?.complete && !!this.tableFrame?.site;
  }

  /**
   * Finds the frame's and the tower's spots on the loaded island (on load, an island switch
   * and every expansion) and marks their columns for walking. Each lives on its own island.
   */
  private placeStructures(): void {
    if (!this.tableFrame || !this.tower) return; // during construction
    const g = this.terrain.grid;
    const a = this.avatar.cell();
    const math = this.island === 'math';
    const sg = { sx: g.sx, sy: g.sy, sz: g.sz, get: (x: number, y: number, z: number) => g.get(x, y, z), topY: (x: number, z: number) => g.topY(x, z) };
    const tView = math ? this.tableView : null;
    const cView = math ? null : this.citadelView;
    let fs: Site | null = null, ts: Site | null = null;
    if (tView) {
      // Behind the spawn as the default camera sees it, facing the camera: the gate of the quarry.
      const c = biomeCenter('quarry');
      fs = pickFrameSite(sg, c, a);
    }
    if (cView) ts = pickTowerSite(sg, a, biomeCenter('meadow'));
    this.tableFrame.place(fs);
    this.tableFrame.set(tView);
    this.tower.place(ts);
    this.tower.set(cView);
    this.structCols.clear();
    const mark = (cols: { x: number; z: number }[], y0: number, h: number) => {
      for (const p of cols) this.structCols.set(p.x + p.z * 256, [y0, y0 + Math.ceil(h)]);
    };
    if (fs) mark(this.tableFrame.columns(), fs.y - fs.drop, fs.drop + FRAME_H + CROWN_H);
    if (ts) mark(this.tower.columns(), ts.y - ts.drop, ts.drop + this.tower.blocksHigh());
  }

  /** The frame or the tower fills this cell (walls for paths and the night approach). */
  private structSolid(x: number, y: number, z: number): boolean {
    if (this.structCols.size === 0) return false;
    const r = this.structCols.get(x + z * 256);
    return !!r && y >= r[0] && y < r[1];
  }

  // ───────────── event marker ─────────────

  /** Shows the special-event chest on a free rim cell (null hides it). Hidden at night. */
  setEventMarker(kind: EventMarkerKind | null): void {
    this.marker.setKind(kind, this.markerEnv());
    this.sparkT = 0;
  }

  private markerEnv(): MarkerEnv {
    const avoid: { x: number; z: number }[] = [];
    if (this.actors.villager) avoid.push(this.actors.villager.pos);
    if (this.actors.boss) avoid.push(this.actors.boss.pos);
    for (const k of this.structCols.keys()) avoid.push({ x: (k % 256) + 0.5, z: Math.floor(k / 256) + 0.5 });
    return { grid: this.terrain.grid, avatar: this.avatar.cell(), avoid, frontYaw: FRONT_YAW, center: this.center };
  }

  /** The villager or boss just appeared: step the chest aside if it now stands on it. */
  private relayoutMarkerIfCrowded(): void {
    const c = this.marker.cell();
    if (!c) return;
    const near = (p: THREE.Vector3 | undefined) => !!p && Math.hypot(c.x + 0.5 - p.x, c.z + 0.5 - p.z) <= 1.5;
    if (near(this.actors.villager?.pos) || near(this.actors.boss?.pos)) this.marker.relayout(this.markerEnv());
  }

  private animateMarker(dt: number): void {
    const vis = this.marker.visible();
    const m = this.markerMesh;
    m.visible = vis;
    if (!vis) return;
    const c = this.marker.cell()!;
    const t = this.time;
    m.position.set(c.x + 0.5, c.y + 0.45 + Math.max(0, Math.sin(t * 3)) * 0.06, c.z + 0.5);
    m.rotation.y = Math.sin(t * 0.8) * 0.18;
    this.markerMat.emissiveIntensity = (0.22 + 0.28 * (0.5 + 0.5 * Math.sin(t * 4))) * (1 - this.nightT);
    this.sparkT -= dt;
    if (this.sparkT <= 0) {
      this.sparkT += SPARK_EVERY;
      if (this.sparkT < 0) this.sparkT = SPARK_EVERY;
      this.particles.spark(c.x + 0.5, c.y + 0.95, c.z + 0.5, SPARK_COLOR[this.marker.current()!]);
    }
  }

  setAvatarSkin(skin: SkinId): void {
    if (skin === this.avatar.currentSkin()) return;
    this.avatar.setSkin(skin);
  }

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

  private mobList(): { id: string; x: number; y: number; z: number }[] {
    const out: { id: string; x: number; y: number; z: number }[] = [];
    for (const a of this.actors.mobs.values()) {
      if (a.dying < 0) out.push({ id: a.id, x: Math.round(a.pos.x * 100) / 100, y: Math.round(a.pos.y * 100) / 100, z: Math.round(a.pos.z * 100) / 100 });
    }
    return out;
  }

  debug(): WorldDebug {
    const a = this.avatar.current();
    return {
      blocks: this.terrain.count(), mobs: this.actors.count(), night: this.night, fps: this.fps,
      avatar: { x: a.x, y: Math.round(this.avatar.pos.y * 100) / 100, z: a.z },
      walking: this.avatar.isMoving(), drops: this.dropsView.count(), ores: this.oresView.count(),
      approaching: !!this.approachOpts && this.actors.approachId !== null,
      event: this.marker.debugInfo(),
      mobList: this.mobList(),
      island: this.island, fastMobs: this.actors.fastCount(),
      table: this.tableView && frameStats(this.tableView),
      citadel: this.citadelView && { floors: this.citadelView.floors, crowns: this.citadelView.crowns.length },
    };
  }
}

/** Mean of 0xRRGGBB colors (the rim block's texture → one bounce-light tint). */
function averageColor(cs: readonly number[]): number {
  let r = 0, g = 0, b = 0;
  for (const c of cs) { r += (c >> 16) & 255; g += (c >> 8) & 255; b += c & 255; }
  const n = cs.length;
  return (Math.round(r / n) << 16) | (Math.round(g / n) << 8) | Math.round(b / n);
}

/** A 0.9-block chest box with the chest's top / side / bottom atlas tiles. */
function chestGeometry(atlas: BlockAtlas): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(0.9, 0.9, 0.9);
  const [top, side, bottom] = atlas.tiles.get('chest') ?? [0, 0, 0];
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  // BoxGeometry faces: +x, -x, +y, -y, +z, -z; 4 vertices each.
  const slots = [side, side, top, bottom, side, side];
  for (let f = 0; f < 6; f++) {
    const [u0, v0, u1, v1] = tileUV(slots[f]!, atlas.cols, atlas.rows);
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
    }
  }
  uv.needsUpdate = true;
  return g;
}
