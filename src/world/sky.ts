/** Gradient sky dome, pixel sun/moon, stars and drifting blocky clouds, in each island's palette. */
import * as THREE from 'three';
import type { IslandPalette } from '../art/types';

interface Gradient { top: THREE.Color; mid: THREE.Color; bottom: THREE.Color }

const DUSK = new THREE.Color('#ff9a5c');
/**
 * The tuned night gradient. An island's `nightTint` shifts all three stops by the same
 * amount so that its mid becomes the tint ('#25356e' = this gradient unchanged).
 */
export const NIGHT_SKY: Readonly<Gradient> = { top: new THREE.Color('#0a1035'), mid: new THREE.Color('#25356e'), bottom: new THREE.Color('#1c2150') };
/** Ground (bounce) light by day before the rim tint. */
export const BASE_GROUND = new THREE.Color('#8a7a5a');
/** How far the bounce light leans toward the island's rim block color. */
const RIM_TINT = 0.35;

/** Everything the view needs to paint one island's sky and light. Built once per island load. */
export interface IslandLook {
  day: Gradient;
  night: Gradient;
  cloud: THREE.Color;
  /** Hemisphere ground color by day (bounce light tinted by the rim). */
  groundDay: THREE.Color;
  /** RGB offset applied to the night (nightTint − the tuned night mid); the view tints moonlight with it. */
  nightShift: THREE.Color;
}

const clamp01 = (c: THREE.Color) => c.setRGB(Math.min(1, Math.max(0, c.r)), Math.min(1, Math.max(0, c.g)), Math.min(1, Math.max(0, c.b)));

/**
 * Pure: an island palette → its look. Day gradient = skyTop / fog (horizon, also the fog) /
 * skyBottom; night = the tuned night shifted to nightTint; `rimColor` (0xRRGGBB, average of
 * the rim block's texture) tints the day bounce light.
 */
export function islandLook(p: IslandPalette, rimColor?: number): IslandLook {
  const tint = new THREE.Color(p.nightTint);
  const shift = new THREE.Color(tint.r - NIGHT_SKY.mid.r, tint.g - NIGHT_SKY.mid.g, tint.b - NIGHT_SKY.mid.b);
  const shifted = (c: THREE.Color) => clamp01(new THREE.Color(c.r + shift.r, c.g + shift.g, c.b + shift.b));
  return {
    day: { top: new THREE.Color(p.skyTop), mid: new THREE.Color(p.fog), bottom: new THREE.Color(p.skyBottom) },
    night: { top: shifted(NIGHT_SKY.top), mid: tint.clone(), bottom: shifted(NIGHT_SKY.bottom) },
    cloud: new THREE.Color(p.cloud),
    groundDay: rimColor === undefined ? BASE_GROUND.clone() : BASE_GROUND.clone().lerp(new THREE.Color(rimColor), RIM_TINT),
    nightShift: shift,
  };
}

const DEFAULT_LOOK = islandLook({ skyTop: '#4aa3f0', skyBottom: '#e9f6ff', fog: '#a9dcff', cloud: '#ffffff', nightTint: '#25356e', rim: 'dirt' });

export class Sky {
  readonly group = new THREE.Group();
  /** Things that follow the camera (dome, stars, sun/moon). */
  readonly dome: THREE.Group = new THREE.Group();
  private uniforms = { top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, bottom: { value: new THREE.Color() } };
  private sun: THREE.Sprite;
  private moon: THREE.Sprite;
  private stars: THREE.Points;
  private clouds: THREE.InstancedMesh;
  private cloudMat: THREE.MeshLambertMaterial;
  private orbit = new THREE.Group();
  private nightT = 0;
  private vw = 360;
  private vh = 640;
  private top = 96;
  private offX = 0;
  private offY = 0;
  /** Current fog / horizon color (read by the view). */
  readonly horizon = new THREE.Color();
  private look: IslandLook = DEFAULT_LOOK;

  constructor() {
    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(400, 24, 16),
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        side: THREE.BackSide, depthWrite: false, fog: false,
        vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 bottom; varying vec3 vP;
          void main(){ float h = vP.y; vec3 c = h > 0.0 ? mix(mid, top, pow(clamp(h,0.0,1.0), 0.6)) : mix(mid, bottom, pow(clamp(-h,0.0,1.0), 0.5));
          gl_FragColor = vec4(c, 1.0); }`,
      }),
    );
    sphere.renderOrder = -10;
    sphere.frustumCulled = false;
    this.dome.add(sphere);

    // Stars
    const starPos: number[] = [];
    let s = 12345;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    // Stars all around: the camera mostly looks down past the island, so most visible sky is below the horizon.
    for (let i = 0; i < 2600; i++) {
      const u = rnd() * Math.PI * 2, v = rnd() * 2 - 1;
      const r = 350, y = v * r, rr = Math.sqrt(r * r - y * y);
      starPos.push(Math.cos(u) * rr, y, Math.sin(u) * rr);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 3, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
    this.stars.frustumCulled = false;
    this.dome.add(this.stars);

    this.sun = new THREE.Sprite(new THREE.SpriteMaterial({ map: discTexture('sun'), fog: false, depthWrite: false }));
    this.moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: discTexture('moon'), fog: false, depthWrite: false }));
    this.sun.renderOrder = -9;
    this.moon.renderOrder = -9;
    this.orbit.add(this.sun, this.moon);
    this.dome.add(this.orbit);
    this.group.add(this.dome);

    // Clouds: blocky slabs, one instanced draw.
    const boxes: THREE.Matrix4[] = [];
    let c = 777;
    const r2 = () => ((c = (c * 48271) % 2147483647) / 2147483647);
    const m = new THREE.Matrix4();
    for (let k = 0; k < 18; k++) {
      const a = (k / 18) * Math.PI * 2 + r2() * 0.4;
      // Half the clouds drift below the island (altitude!), half above the horizon.
      const below = k % 2 === 0;
      const dist = below ? 4 + r2() * 18 : 40 + r2() * 26;
      const cy = below ? -22 - r2() * 16 : 14 + r2() * 12;
      const cx = Math.cos(a) * dist, cz = Math.sin(a) * dist;
      const n = 3 + Math.floor(r2() * 4);
      for (let i = 0; i < n; i++) {
        const w = 3 + Math.floor(r2() * 5), d = 2 + Math.floor(r2() * 4);
        m.compose(new THREE.Vector3(cx + (r2() - 0.5) * 10, cy + (i % 2) * 1.2, cz + (r2() - 0.5) * 8), new THREE.Quaternion(), new THREE.Vector3(w, 1.5, d));
        boxes.push(m.clone());
      }
    }
    this.cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.55 });
    this.clouds = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), this.cloudMat, boxes.length);
    boxes.forEach((b, i) => this.clouds.setMatrixAt(i, b));
    this.clouds.instanceMatrix.needsUpdate = true;
    this.group.add(this.clouds);
    this.setNight(0);
  }

  /** Clouds circle around the island center (cx, cz). */
  setCenter(x: number, y: number, z: number): void { this.clouds.position.set(x, y, z); }

  /**
   * Viewport size in CSS px, the height of the top HUD band to keep clear, and the
   * camera's view offset (px) so the discs stay put on screen when the view is shifted.
   */
  setViewport(w: number, h: number, topInset: number, offX = 0, offY = 0): void {
    this.vw = w; this.vh = h; this.top = topInset; this.offX = offX; this.offY = offY;
  }

  update(dt: number, camera: THREE.PerspectiveCamera): void {
    this.dome.position.copy(camera.position);
    // Sun and moon live in the upper corner of the view (the camera always looks down
    // at the diorama, so a world-fixed sun would rarely be on screen).
    this.orbit.quaternion.copy(camera.quaternion);
    this.placeDiscs(camera);
    this.clouds.rotation.y += dt * 0.012;
  }

  /**
   * Places sun and moon in screen pixels, just below the top HUD: sun on the left,
   * moon on the right (clear of the centered banners). They travel vertically and
   * cross-fade with the night blend.
   */
  private placeDiscs(camera: THREE.PerspectiveCamera): void {
    const D = 300;
    const halfH = D * Math.tan((camera.fov * Math.PI) / 360);
    const pxToWorld = (2 * halfH) / this.vh;
    const at = (s: THREE.Sprite, px: number, py: number, size: number) => {
      s.position.set((px + this.offX - this.vw / 2) * pxToWorld, (this.vh / 2 - py - this.offY) * pxToWorld, -D);
      s.scale.setScalar(size * pxToWorld);
    };
    const t = this.nightT;
    const sunPx = Math.min(56, this.vw * 0.14), moonPx = Math.min(46, this.vw * 0.12);
    const y0 = this.top + 14;
    at(this.sun, 14 + sunPx / 2, y0 + sunPx / 2 + t * this.vh * 0.35, sunPx);
    at(this.moon, this.vw - 14 - moonPx / 2, y0 + moonPx / 2 + (1 - t) * this.vh * 0.35, moonPx);
  }

  /** Paint with another island's look (keeps the current day/night blend). */
  setLook(look: IslandLook): void {
    this.look = look;
    this.setNight(this.nightT);
  }

  /** Current colors, for tests and debug (no allocation beyond the returned object). */
  colors(): { top: number; bottom: number; horizon: number; cloud: number } {
    return { top: this.uniforms.top.value.getHex(), bottom: this.uniforms.bottom.value.getHex(), horizon: this.horizon.getHex(), cloud: this.cloudMat.color.getHex() };
  }

  /** t: 0 = day, 1 = night. */
  setNight(t: number): void {
    const { day, night, cloud } = this.look;
    this.uniforms.top.value.copy(day.top).lerp(night.top, t);
    this.uniforms.mid.value.copy(day.mid).lerp(night.mid, t).lerp(DUSK, 4 * t * (1 - t) * 0.55);
    this.uniforms.bottom.value.copy(day.bottom).lerp(night.bottom, t).lerp(DUSK, 4 * t * (1 - t) * 0.3);
    this.horizon.copy(this.uniforms.mid.value);
    // Sun sets and fades, moon rises and fades in (positions: placeDiscs).
    this.nightT = t;
    const sm = this.sun.material as THREE.SpriteMaterial, mm = this.moon.material as THREE.SpriteMaterial;
    sm.transparent = mm.transparent = true;
    sm.opacity = Math.max(0, 1 - t * 1.6);
    mm.opacity = Math.max(0, t * 1.6 - 0.6);
    this.sun.visible = sm.opacity > 0.01;
    this.moon.visible = mm.opacity > 0.01;
    (this.stars.material as THREE.PointsMaterial).opacity = Math.max(0, t * 1.2 - 0.2);
    this.cloudMat.emissiveIntensity = 0.55 * (1 - t);
    this.cloudMat.color.setRGB(cloud.r * (1 - t * 0.88), cloud.g * (1 - t * 0.86), cloud.b * (1 - t * 0.74));
    this.cloudMat.emissive.copy(cloud);
  }

  dispose(): void {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mat = m.material as THREE.Material | undefined;
      if (mat) { (mat as THREE.SpriteMaterial).map?.dispose(); mat.dispose(); }
    });
  }
}

function discTexture(kind: 'sun' | 'moon'): THREE.Texture {
  const N = 16;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const ctx = c.getContext('2d')!;
  if (kind === 'sun') {
    ctx.fillStyle = '#fff2a8'; ctx.fillRect(2, 2, 12, 12);
    ctx.fillStyle = '#ffe066'; ctx.fillRect(3, 3, 10, 10);
    ctx.fillStyle = '#fffbe0'; ctx.fillRect(5, 5, 6, 6);
    ctx.fillStyle = 'rgba(255,250,225,0.55)'; ctx.fillRect(0, 4, 16, 8); ctx.fillRect(4, 0, 8, 16);
    ctx.fillStyle = '#ffe066'; ctx.fillRect(3, 3, 10, 10);
    ctx.fillStyle = '#fffbe0'; ctx.fillRect(5, 5, 6, 6);
  } else {
    ctx.fillStyle = '#e8ecf8'; ctx.fillRect(3, 3, 10, 10);
    ctx.fillStyle = '#c4cbe0'; ctx.fillRect(5, 5, 2, 2); ctx.fillRect(9, 8, 3, 3); ctx.fillRect(6, 10, 2, 1);
    ctx.fillStyle = 'rgba(200,215,255,0.3)'; ctx.fillRect(2, 2, 12, 12);
    ctx.fillStyle = '#e8ecf8'; ctx.fillRect(3, 3, 10, 10);
    ctx.fillStyle = '#c4cbe0'; ctx.fillRect(5, 5, 2, 2); ctx.fillRect(9, 8, 3, 3); ctx.fillRect(6, 10, 2, 1);
  }
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
