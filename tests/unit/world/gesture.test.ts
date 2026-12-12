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

  it('a slow still press (250–450 ms) is neither tap nor long-press', () => {
    const evs = run((g, out) => {
      const p = push(out);
      p(g.down(1, 10, 10, 0));
      p(g.tick(300));
      p(g.up(1, 10, 10, 320));
    });
    expect(evs.map((e) => e.type)).toEqual(['press', 'release']);
  });

  it('holding 450 ms still fires a long-press once, and release does not tap', () => {
    const evs = run((g, out) => {
      const p = push(out);
      p(g.down(1, 50, 60, 0));
      p(g.tick(200));
      p(g.tick(460));
      p(g.tick(600));
      p(g.up(1, 50, 60, 700));
    });
    expect(evs.map((e) => e.type)).toEqual(['press', 'longpress']);
    expect(evs[1]).toMatchObject({ x: 50, y: 60 });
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
    expect(types).not.toContain('longpress');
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
});
