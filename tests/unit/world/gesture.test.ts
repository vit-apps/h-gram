import { describe, expect, it } from 'vitest';
import { Gestures, type GestureEvent } from '../../../src/world/gesture';

function run(steps: (g: Gestures, out: GestureEvent[]) => void): GestureEvent[] {
  const g = new Gestures();
  const out: GestureEvent[] = [];
  steps(g, out);
  return out;
}
const push = (out: GestureEvent[]) => (evs: readonly GestureEvent[]) => { out.push(...evs.map((e) => ({ ...e }))); };

describe('Gestures', () => {
  it('a short still press is a tap', () => {
    const evs = run((g, out) => {
      const p = push(out);
      p(g.down(1, 100, 100, 0));
      p(g.move(1, 103, 102, 80));
      p(g.tick(100));
      p(g.up(1, 103, 102, 180));
    });
    expect(evs.map((e) => e.type)).toEqual(['press', 'tap']);
    expect(evs[1]).toMatchObject({ type: 'tap', x: 103, y: 102 });
  });

  it('a slow child tap (about 500 ms) is still a tap', () => {
    const evs = run((g, out) => {
      const p = push(out);
      p(g.down(1, 10, 10, 0));
      p(g.up(1, 10, 10, 500));
    });
    expect(evs.map((e) => e.type)).toEqual(['press', 'tap']);
  });

  it('a held still press (>= 600 ms) is not a tap', () => {
    const evs = run((g, out) => {
      const p = push(out);
      p(g.down(1, 10, 10, 0));
      p(g.up(1, 10, 10, 800));
    });
    expect(evs.map((e) => e.type)).toEqual(['press', 'release']);
  });

  it('tap thresholds: 599 ms and 8 px is a tap, 600 ms is not, 9 px is not', () => {
    const tapAt = (ms: number, px: number) => run((g, out) => {
      const p = push(out);
      p(g.down(1, 0, 0, 0));
      p(g.move(1, px, 0, ms / 2));
      p(g.up(1, px, 0, ms));
    }).some((e) => e.type === 'tap');
    expect(tapAt(599, 8)).toBe(true);
    expect(tapAt(600, 0)).toBe(false);
    expect(tapAt(100, 9)).toBe(false);
  });

  it('a held press never emits a long-press (tap is the only action gesture)', () => {
    const evs = run((g, out) => {
      const p = push(out);
      p(g.down(1, 50, 60, 0));
      for (let t = 50; t <= 2000; t += 50) p(g.tick(t));
      p(g.up(1, 50, 60, 2000));
    });
    const types = evs.map((e) => e.type as string);
    expect(types).toEqual(['press', 'release']);
    expect(types).not.toContain('longpress');
    expect(types).not.toContain('tap');
  });

  it('two quick taps are two taps (no double-tap gesture)', () => {
    const evs = run((g, out) => {
      const p = push(out);
      p(g.down(1, 5, 5, 0)); p(g.up(1, 5, 5, 60));
      p(g.down(2, 5, 5, 120)); p(g.up(2, 5, 5, 180));
    });
    expect(evs.filter((e) => e.type === 'tap').length).toBe(2);
  });

  it('dragging more than 8 px orbits and cancels tap/long-press', () => {
    const evs = run((g, out) => {
      const p = push(out);
      p(g.down(1, 0, 0, 0));
      p(g.move(1, 20, 5, 50));
      p(g.move(1, 30, 5, 60));
      p(g.tick(500));
      p(g.up(1, 30, 5, 100));
    });
    const types = evs.map((e) => e.type);
    expect(types[0]).toBe('press');
    expect(types).toContain('cancel');
    expect(types).not.toContain('tap');
    const orbit = evs.filter((e) => e.type === 'orbit');
    const dx = orbit.reduce((s, e) => s + (e.type === 'orbit' ? e.dx : 0), 0);
    expect(dx).toBe(30);
  });

  it('two fingers pinch-zoom and never tap', () => {
    const evs = run((g, out) => {
      const p = push(out);
      p(g.down(1, 100, 100, 0));
      p(g.down(2, 200, 100, 10));
      p(g.move(2, 300, 100, 50));
      p(g.up(2, 300, 100, 80));
      p(g.up(1, 100, 100, 90));
    });
    const pinch = evs.filter((e) => e.type === 'pinch');
    expect(pinch.length).toBe(1);
    expect(pinch[0]).toMatchObject({ scale: 2 });
    expect(evs.map((e) => e.type)).not.toContain('tap');
  });

  it('a pinch that ends with one finger lifted does not tap with the other', () => {
    const evs = run((g, out) => {
      const p = push(out);
      p(g.down(1, 100, 100, 0));
      p(g.down(2, 200, 100, 10));
      p(g.up(2, 200, 100, 40));
      p(g.up(1, 100, 100, 60));
    });
    expect(evs.map((e) => e.type)).not.toContain('tap');
  });

  it('module exports no long-press constant', async () => {
    const mod = await import('../../../src/world/gesture');
    expect('LONG_PRESS_MS' in mod).toBe(false);
  });
});
