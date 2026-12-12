/**
 * Pure touch gesture recognizer: tap (<250 ms, <8 px), long-press (450 ms),
 * one-finger orbit, two-finger pinch. Feed it pointer events and a per-frame
 * tick; it returns events in a reused array (copy them if you keep them).
 */
export type GestureEvent =
  | { type: 'press'; x: number; y: number }
  | { type: 'release' }
  | { type: 'cancel' }
  | { type: 'tap'; x: number; y: number }
  | { type: 'longpress'; x: number; y: number }
  | { type: 'orbit'; dx: number; dy: number }
  | { type: 'pinch'; scale: number };

export const TAP_MS = 250;
export const LONG_PRESS_MS = 450;
export const MOVE_PX = 8;

interface Pointer { x: number; y: number }

export class Gestures {
  private pointers = new Map<number, Pointer>();
  private out: GestureEvent[] = [];
  /** Single-finger press candidate for tap / long-press. */
  private press: { id: number; x0: number; y0: number; t0: number; moved: boolean; fired: boolean } | null = null;
  private pinchDist = 0;
  /** Set once a multi-touch happened; cleared when all fingers lift. */
  private multi = false;

  down(id: number, x: number, y: number, t: number): readonly GestureEvent[] {
    this.out.length = 0;
    this.pointers.set(id, { x, y });
    if (this.pointers.size === 1 && !this.multi) {
      this.press = { id, x0: x, y0: y, t0: t, moved: false, fired: false };
      this.out.push({ type: 'press', x, y });
    } else if (this.pointers.size >= 2) {
      this.multi = true;
      this.cancelPress();
      this.pinchDist = this.distance();
    }
    return this.out;
  }

  move(id: number, x: number, y: number, _t: number): readonly GestureEvent[] {
    this.out.length = 0;
    const p = this.pointers.get(id);
    if (!p) return this.out;
    const lx = p.x, ly = p.y;
    p.x = x; p.y = y;
    if (this.pointers.size >= 2) {
      const d = this.distance();
      if (this.pinchDist > 0 && d > 0) this.out.push({ type: 'pinch', scale: d / this.pinchDist });
      this.pinchDist = d;
      return this.out;
    }
    const pr = this.press;
    if (pr && !pr.moved) {
      if (Math.hypot(x - pr.x0, y - pr.y0) > MOVE_PX && !pr.fired) {
        pr.moved = true;
        this.out.push({ type: 'cancel' });
        this.out.push({ type: 'orbit', dx: x - pr.x0, dy: y - pr.y0 });
      }
      return this.out;
    }
    if (!this.multi || this.pointers.size === 1) this.out.push({ type: 'orbit', dx: x - lx, dy: y - ly });
    return this.out;
  }

  up(id: number, x: number, y: number, t: number): readonly GestureEvent[] {
    this.out.length = 0;
    if (!this.pointers.delete(id)) return this.out;
    const pr = this.press;
    if (pr && pr.id === id) {
      if (!pr.moved && !pr.fired) {
        if (t - pr.t0 < TAP_MS) this.out.push({ type: 'tap', x, y });
        else this.out.push({ type: 'release' });
      }
      this.press = null;
    }
    if (this.pointers.size < 2) this.pinchDist = 0;
    if (this.pointers.size === 0) this.multi = false;
    return this.out;
  }

  cancelPointer(id: number): readonly GestureEvent[] {
    this.out.length = 0;
    this.pointers.delete(id);
    if (this.press?.id === id) this.cancelPress();
    if (this.pointers.size === 0) this.multi = false;
    return this.out;
  }

  tick(t: number): readonly GestureEvent[] {
    this.out.length = 0;
    const pr = this.press;
    if (pr && !pr.moved && !pr.fired && t - pr.t0 >= LONG_PRESS_MS) {
      pr.fired = true;
      const p = this.pointers.get(pr.id);
      this.out.push({ type: 'longpress', x: p?.x ?? pr.x0, y: p?.y ?? pr.y0 });
    }
    return this.out;
  }

  /** Is a still single-finger press in progress (for a press indicator)? Returns 0..1 progress to long-press. */
  pressProgress(t: number): number {
    const pr = this.press;
    if (!pr || pr.moved || pr.fired) return -1;
    return Math.min(1, (t - pr.t0) / LONG_PRESS_MS);
  }

  private cancelPress(): void {
    if (this.press && !this.press.moved && !this.press.fired) this.out.push({ type: 'cancel' });
    this.press = null;
  }

  private distance(): number {
    const it = this.pointers.values();
    const a = it.next().value, b = it.next().value;
    if (!a || !b) return 0;
    return Math.hypot(a.x - b.x, a.y - b.y);
  }
}
