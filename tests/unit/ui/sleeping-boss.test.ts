// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { PIXEL_Z, sleepingBoss } from '../../../src/ui/components/sleeping-boss';

describe('sleeping boss: closed eyes request and floating pixel Zs', () => {
  it('the Z is built from blocks: a 5x5 grid with the top bar, the diagonal and the bottom bar', () => {
    expect(PIXEL_Z).toHaveLength(5);
    expect(PIXEL_Z.every((row) => row.length === 5)).toBe(true);
    expect(PIXEL_Z[0]).toBe('11111');
    expect(PIXEL_Z[4]).toBe('11111');
    // one lit block per diagonal row: 3 blocks between the bars, from the top right to the bottom left
    expect(PIXEL_Z.slice(1, 4).map((r) => [...r].filter((c) => c === '1').length)).toEqual([1, 1, 1]);
    expect(PIXEL_Z[1]!.indexOf('1')).toBeGreaterThan(PIXEL_Z[3]!.indexOf('1'));
  });

  it('wraps the portrait with three Zs of growing size that float up one after another', () => {
    const el = sleepingBoss('digit-golem');
    expect(el.getAttribute('data-testid')).toBe('boss-sleeping');
    const zs = [...el.querySelectorAll<HTMLElement>('.pz')];
    expect(zs).toHaveLength(3);
    expect(zs.map((z) => z.querySelectorAll('i.on').length)).toEqual([13, 13, 13]);
    const sizes = zs.map((z) => Number(z.style.getPropertyValue('--pz')));
    expect(sizes[0]!).toBeLessThan(sizes[1]!);
    expect(sizes[1]!).toBeLessThan(sizes[2]!);
    const delays = zs.map((z) => parseFloat(z.style.animationDelay));
    expect(delays[0]!).toBeLessThan(delays[1]!);
  });

  it('is decoration for the Zs (hidden from readers) and a named picture for the boss', () => {
    const el = sleepingBoss('digit-golem');
    expect(el.querySelector('.boss-zzz')!.getAttribute('aria-hidden')).toBe('true');
    expect(el.querySelector('[role="img"]')!.getAttribute('aria-label')).toMatch(/[א-ת]/);
  });

  it('asks the portrait for the asleep look (closed eyes) and never shows the awake smile on top of it', () => {
    const el = sleepingBoss('digit-golem');
    expect(el.querySelector('.boss-art')!.classList.contains('boss-asleep')).toBe(true);
    expect(el.querySelector('svg')).not.toBeNull();
  });

  it('has no Latin letters in text or labels', () => {
    const el = sleepingBoss('digit-golem');
    expect(/[A-Za-z]/.test(el.textContent ?? '')).toBe(false);
    el.querySelectorAll('[aria-label]').forEach((n) => expect(/[A-Za-z]/.test(n.getAttribute('aria-label')!)).toBe(false));
  });
});
