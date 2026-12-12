/** Touch/mouse orbit camera around the island + tap / long-press callbacks. */
import * as THREE from 'three';
import { Gestures, type GestureEvent } from './gesture';

const DEG = Math.PI / 180;
export const PITCH_MIN = 20 * DEG, PITCH_MAX = 70 * DEG;

export interface ControlHandlers {
  press(x: number, y: number): void;
  cancel(): void;
  tap(x: number, y: number): void;
  longPress(x: number, y: number): void;
}

export class OrbitControls {
  readonly target = new THREE.Vector3(16, 7, 16);
  yaw = Math.PI / 4; pitch = 38 * DEG; dist = 40;
  private cur = { yaw: this.yaw, pitch: this.pitch, dist: this.dist };
  private curTarget = new THREE.Vector3().copy(this.target);
  minDist = 14; maxDist = 70;
  enabled = true;
  private g = new Gestures();
  private abort = new AbortController();

  constructor(private el: HTMLElement, private h: ControlHandlers) {
    const opts = { signal: this.abort.signal } as AddEventListenerOptions;
    el.style.touchAction = 'none';
    const local = (e: PointerEvent) => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] as const; };
    el.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      el.setPointerCapture?.(e.pointerId);
      const [x, y] = local(e);
      this.handle(this.g.down(e.pointerId, x, y, performance.now()));
    }, opts);
    el.addEventListener('pointermove', (e) => {
      const [x, y] = local(e);
      this.handle(this.g.move(e.pointerId, x, y, performance.now()));
    }, opts);
    const up = (e: PointerEvent) => {
      const [x, y] = local(e);
      this.handle(this.g.up(e.pointerId, x, y, performance.now()));
    };
    el.addEventListener('pointerup', up, opts);
    el.addEventListener('pointercancel', (e) => this.handle(this.g.cancelPointer(e.pointerId)), opts);
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.dist = clamp(this.dist * Math.exp(e.deltaY * 0.001), this.minDist, this.maxDist);
    }, { ...opts, passive: false });
    el.addEventListener('contextmenu', (e) => e.preventDefault(), opts);
  }

  private handle(evs: readonly GestureEvent[]): void {
    for (const e of evs) {
      switch (e.type) {
        case 'press': this.h.press(e.x, e.y); break;
        case 'cancel': case 'release': this.h.cancel(); break;
        case 'tap': if (this.enabled) this.h.tap(e.x, e.y); break;
        case 'longpress': if (this.enabled) this.h.longPress(e.x, e.y); break;
        case 'orbit':
          if (!this.enabled) break;
          this.yaw -= e.dx * 0.009;
          this.pitch = clamp(this.pitch + e.dy * 0.006, PITCH_MIN, PITCH_MAX);
          break;
        case 'pinch':
          if (!this.enabled) break;
          this.dist = clamp(this.dist / e.scale, this.minDist, this.maxDist);
          break;
      }
    }
  }

  /** Current long-press progress (0..1) or -1. */
  pressProgress(): number { return this.g.pressProgress(performance.now()); }

  /** Snap the smoothed state to the targets. */
  snap(): void {
    this.cur.yaw = this.yaw; this.cur.pitch = this.pitch; this.cur.dist = this.dist;
    this.curTarget.copy(this.target);
  }

  currentYaw(): number { return this.cur.yaw; }

  update(dt: number, camera: THREE.PerspectiveCamera): void {
    this.handle(this.g.tick(performance.now()));
    const k = Math.min(1, dt * 10);
    this.cur.yaw += (this.yaw - this.cur.yaw) * k;
    this.cur.pitch += (this.pitch - this.cur.pitch) * k;
    this.cur.dist += (this.dist - this.cur.dist) * k;
    this.curTarget.lerp(this.target, Math.min(1, dt * 4));
    const { yaw, pitch, dist } = this.cur;
    camera.position.set(
      this.curTarget.x + Math.sin(yaw) * Math.cos(pitch) * dist,
      this.curTarget.y + Math.sin(pitch) * dist,
      this.curTarget.z + Math.cos(yaw) * Math.cos(pitch) * dist,
    );
    camera.lookAt(this.curTarget);
  }

  dispose(): void { this.abort.abort(); }
}

function clamp(v: number, a: number, b: number): number { return v < a ? a : v > b ? b : v; }
