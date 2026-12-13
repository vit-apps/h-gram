/**
 * Pure touch gesture recognizer (ADR-0043): tap (<600 ms, <=8 px) is the only
 * action gesture; one-finger drag orbits, two-finger pinch zooms. There is no
 * long-press and never a double-tap. Feed it pointer events; it returns events
 * in a reused array (copy them if you keep them).
 */
export type GestureEvent =
  | { type: 'press'; x: number; y: number }
  | { type: 'release' }
  | { type: 'cancel' }
  | { type: 'tap'; x: number; y: number }
  | { type: 'orbit'; dx: number; dy: number }
  | { type: 'pinch'; scale: number };

/** Generous so a young child's slow tap (300-500 ms) still counts; a longer still hold does nothing. */
export const TAP_MS = 600;
export const MOVE_PX = 8;

interface Pointer { x: number; y: number }

export class Gestures {
  private pointers = new Map<number, Pointer>();
  private out: GestureEvent[] = [];
  /** Single-finger press candidate for a tap. */
  private press: { id: number; x0: number; y0: number; t0: number; moved: boolean } | null = null;
  private pinchDist = 0;
  /** Set once a multi-touch happened; cleared when all fingers lift. */
  private multi = false;

  down(id: number, x: number, y: number, t: number): readonly GestureEvent[] {
    this.out.length = 0;
    this.pointers.set(id, { x, y });
    if (this.pointers.size === 1 && !this.multi) {
      this.press = { id, x0: x, y0: y, t0: t, moved: false };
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
      if (Math.hypot(x - pr.x0, y - pr.y0) > MOVE_PX) {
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
      if (!pr.moved) {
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

  /** Kept for the controls' frame loop; no time-based gestures exist any more. */
  tick(_t: number): readonly GestureEvent[] {
    this.out.length = 0;
    return this.out;
  }

  private cancelPress(): void {
    if (this.press && !this.press.moved) this.out.push({ type: 'cancel' });
    this.press = null;
  }

  private distance(): number {
    const it = this.pointers.values();
    const a = it.next().value, b = it.next().value;
    if (!a || !b) return 0;
    return Math.hypot(a.x - b.x, a.y - b.y);
  }
}
