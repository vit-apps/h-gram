// @vitest-environment happy-dom
/**
 * Screen registration (A1): every ScreenId, including the math island's and 'parent-math', has a factory.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { ScreenId } from '../../../src/app/contracts';

/** A compile-time complete list: adding a ScreenId without listing it here fails typecheck. */
const EVERY: Record<ScreenId, true> = {
  splash: true, onboarding: true, world: true, mining: true, crafting: true, inventory: true, night: true, boss: true,
  recovery: true, quest: true, achievements: true, skins: true, share: true, map: true, event: true,
  'parent-gate': true, 'parent-home': true, 'parent-lists': true, 'parent-list-edit': true, 'parent-progress': true,
  'parent-settings': true, 'parent-guide': true,
  'math-mining': true, 'math-boss': true, 'math-ride': true, 'math-order': true, 'parent-math': true,
  'math-table': true, 'math-jump': true, citadel: true, 'citadel-station': true,
};

describe('SCREENS', () => {
  // The first dynamic import pulls in every src/ui screen; on a cold full run (120 files starting at once) it can
  // exceed the 5 s default. Warm it once with a generous hook timeout, and give the first test headroom too.
  beforeAll(async () => { await import('../../../src/ui/screens/index'); }, 60_000);

  it('registers a factory for every ScreenId and warns about none', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { SCREENS, ALL_SCREEN_IDS } = await import('../../../src/ui/screens/index');
    for (const id of Object.keys(EVERY) as ScreenId[]) expect(typeof SCREENS[id], id).toBe('function');
    expect([...ALL_SCREEN_IDS].sort()).toEqual(Object.keys(EVERY).sort());
    expect(warn).not.toHaveBeenCalledWith('screens missing:', expect.anything());
    warn.mockRestore();
  }, 30_000);

  it('maps the math ids to the math screens', async () => {
    const { SCREENS } = await import('../../../src/ui/screens/index');
    const { mathMiningScreen } = await import('../../../src/ui/screens/math-mining');
    const { mathBossScreen } = await import('../../../src/ui/screens/math-boss');
    const { mathRideScreen } = await import('../../../src/ui/screens/math-ride');
    const { mathOrderScreen } = await import('../../../src/ui/screens/math-order');
    const { parentMathScreen } = await import('../../../src/ui/screens/parents/math');
    expect(SCREENS['math-mining']).toBe(mathMiningScreen);
    expect(SCREENS['math-boss']).toBe(mathBossScreen);
    expect(SCREENS['math-ride']).toBe(mathRideScreen);
    expect(SCREENS['math-order']).toBe(mathOrderScreen);
    expect(SCREENS['parent-math']).toBe(parentMathScreen);
  });

  it('every factory makes a screen object (fullscreen flag, mount, unmount) without mounting', async () => {
    const { SCREENS } = await import('../../../src/ui/screens/index');
    for (const id of Object.keys(EVERY) as ScreenId[]) {
      const s = SCREENS[id]();
      expect(typeof s.mount, id).toBe('function');
      expect(typeof s.unmount, id).toBe('function');
      expect(typeof s.fullscreen, id).toBe('boolean');
    }
  });
});
