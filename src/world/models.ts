/** VoxelModel (box parts with pixel faces) → three.js group with idle animation. */
import * as THREE from 'three';
import type { BoxPart, Pattern, VoxelModel } from '../art/types';
import { drawPattern, makeCanvas, pixelTexture } from './textures';
import { patternSize } from './pixels';

interface Swinger { pivot: THREE.Object3D; amp: number; phase: number; isArm: boolean }

export interface ModelInstance {
  /** Positioned by the caller (feet center). */
  root: THREE.Group;
  /** Child that bobs / squashes. */
  body: THREE.Group;
  material: THREE.MeshLambertMaterial;
  height: number;
  radius: number;
  swingers: Swinger[];
  dispose(): void;
}

// BoxGeometry face order: +x, -x, +y, -y, +z, -z.
function facePattern(part: BoxPart, face: number): Pattern {
  const f = part.faces;
  if (face === 2) return f.top ?? f.all;
  if (face === 4) return f.front ?? f.all;
  if (face === 5) return f.back ?? f.all;
  return f.all;
}

export function buildModel(model: VoxelModel, opts: { opacity?: number } = {}): ModelInstance {
  const scale = model.scale ?? 1 / 16;
  // Pack every unique face pattern into one small atlas → one material per model.
  const unique: Pattern[] = [];
  const idx = new Map<Pattern, number>();
  for (const part of model.parts) for (let f = 0; f < 6; f++) {
    const p = facePattern(part, f);
    if (!idx.has(p)) { idx.set(p, unique.length); unique.push(p); }
  }
  let cell = 1;
  for (const p of unique) { const [w, h] = patternSize(p); cell = Math.max(cell, w, h); }
  const per = Math.max(1, Math.ceil(Math.sqrt(unique.length)));
  const W = per * cell, H = Math.ceil(unique.length / per) * cell;
  const canvas = makeCanvas(W, Math.max(1, H));
  const ctx = canvas.getContext('2d')!;
  const rects: [number, number, number, number][] = unique.map((p, i) => {
    const [w, h] = patternSize(p);
    const x = (i % per) * cell, y = Math.floor(i / per) * cell;
    drawPattern(ctx, p, x, y);
    return [x, y, w, h];
  });
  const texture = pixelTexture(canvas);
  const glowMap = pixelTexture(buildGlowCanvas(canvas, model, idx, rects));
  const transparent = (opts.opacity ?? 1) < 1;
  // Emissive is off by day (intensity 0); the night treatment raises it (see setModelGlow).
  const material = new THREE.MeshLambertMaterial({
    map: texture, alphaTest: 0.5, transparent, opacity: opts.opacity ?? 1,
    emissive: 0xffffff, emissiveMap: glowMap, emissiveIntensity: 0,
  });

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const swingers: Swinger[] = [];
  const geoms: THREE.BufferGeometry[] = [];
  let height = 0, radius = 0;

  for (const part of model.parts) {
    const [sx, sy, sz] = part.size;
    const [px, py, pz] = part.pos;
    const g = new THREE.BoxGeometry(sx * scale, sy * scale, sz * scale);
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let f = 0; f < 6; f++) {
      const [rx, ry, rw, rh] = rects[idx.get(facePattern(part, f))!]!;
      for (let k = 0; k < 4; k++) {
        const vi = f * 4 + k;
        const u = uv.getX(vi), v = uv.getY(vi);
        uv.setXY(vi, (rx + u * rw) / W, 1 - (ry + (1 - v) * rh) / H);
      }
    }
    uv.needsUpdate = true;
    geoms.push(g);
    const mesh = new THREE.Mesh(g, material);
    mesh.castShadow = true;
    if (part.swing) {
      const pivot = new THREE.Group();
      pivot.position.set(px * scale, (py + sy / 2) * scale, pz * scale);
      mesh.position.set(0, (-sy / 2) * scale, 0);
      pivot.add(mesh);
      body.add(pivot);
      const n = part.name.toLowerCase();
      const right = /(^|-)r(ight)?$|-r-|right/.test(n);
      const isArm = n.includes('arm') || n.includes('wing');
      // Mirrored pairs may already carry a negative swing for the right side; only
      // offset the phase ourselves when both sides use the same sign.
      const phase = (isArm ? Math.PI : 0) + (right && part.swing > 0 ? Math.PI : 0);
      swingers.push({ pivot, amp: (part.swing * Math.PI) / 180, phase, isArm });
    } else {
      mesh.position.set(px * scale, py * scale, pz * scale);
      body.add(mesh);
    }
    height = Math.max(height, (py + sy / 2) * scale);
    radius = Math.max(radius, (Math.abs(px) + sx / 2) * scale, (Math.abs(pz) + sz / 2) * scale);
  }

  return {
    root, body, material, height, radius, swingers,
    dispose() { for (const g of geoms) g.dispose(); material.dispose(); texture.dispose(); glowMap.dispose(); },
  };
}

/** Night glow strength 0..1 (0 = plain day look). */
export function setModelGlow(m: ModelInstance, k: number): void {
  m.material.emissiveIntensity = k;
}

/**
 * Emissive map for the night treatment: the whole skin at low brightness (a soft
 * self-lit tint, so dark mobs separate from dark grass) plus near-white pixels on
 * front faces at full brightness, so eyes glow.
 */
function buildGlowCanvas(src: HTMLCanvasElement, model: VoxelModel, idx: Map<Pattern, number>, rects: [number, number, number, number][]): HTMLCanvasElement {
  const W = src.width, H = src.height;
  const out = makeCanvas(W, H);
  const sctx = src.getContext('2d')!;
  const octx = out.getContext('2d')!;
  const s = sctx.getImageData(0, 0, W, H);
  const d = octx.createImageData(W, H);
  const BODY = 0.32;
  for (let i = 0; i < s.data.length; i += 4) {
    d.data[i] = s.data[i]! * BODY; d.data[i + 1] = s.data[i + 1]! * BODY; d.data[i + 2] = s.data[i + 2]! * BODY; d.data[i + 3] = 255;
  }
  const fronts = new Set<number>();
  for (const part of model.parts) fronts.add(idx.get(facePattern(part, 4))!);
  for (const r of fronts) {
    const [rx, ry, rw, rh] = rects[r]!;
    for (let y = ry; y < ry + rh; y++) for (let x = rx; x < rx + rw; x++) {
      const i = (y * W + x) * 4;
      const R = s.data[i]!, G = s.data[i + 1]!, B = s.data[i + 2]!, A = s.data[i + 3]!;
      if (A > 128 && R > 235 && G > 235 && B > 235) {
        // Eyes: warm, bright.
        d.data[i] = 255; d.data[i + 1] = 246; d.data[i + 2] = 190;
      }
    }
  }
  octx.putImageData(d, 0, 0);
  return out;
}

/**
 * Idle bob + limb swing. `walk` 0..1 blends idle into a walk cycle.
 * `t` seconds. No allocation.
 */
export function animateModel(m: ModelInstance, t: number, walk: number, seed = 0): void {
  const speed = 2 + walk * 7;
  const ph = t * speed + seed;
  m.body.position.y = Math.abs(Math.sin(ph)) * (0.03 + walk * 0.06);
  for (const s of m.swingers) {
    const amp = s.amp * (0.25 + walk * 0.75);
    s.pivot.rotation.x = Math.sin(ph + s.phase) * amp;
  }
}
