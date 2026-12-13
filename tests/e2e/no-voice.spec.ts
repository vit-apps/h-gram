import { test, expect, tid, stubSpeech, Game } from './fixtures';

/** Review Focus #3: no Hebrew TTS voice. NO Hebrew voice is stubbed: speechSynthesis has an empty voice list. */
const SPOKEN_TYPES = ['hear-tiles', 'hear-type', 'sound-alike', 'dictation', 'missing-word', 'broken-ai'];

test.describe('no Hebrew voice', () => {
  test('notice in onboarding and parents; hear exercises are replaced; nothing dead-ends', async ({ page }) => {
    await stubSpeech(page, false); // an empty voice list
    const game = new Game(page);
    await game.open({ onboarded: false });
    await expect(page.locator(tid('onboarding-novoice'))).toBeVisible();
    expect(await page.evaluate(() => (window as any).speechSynthesis.getVoices().length)).toBe(0);
    await game.setState((st) => { st.profile.onboarded = true; });
    await game.go('world');

    // parents' home explains how to install a Hebrew voice
    await game.go('parent-home');
    await expect(page.locator(tid('home-no-voice'))).toBeVisible();
    expect(await page.locator(tid('home-no-voice')).innerText()).toMatch(/[א-ת]/);
    await game.go('parent-settings');
    await expect(page.locator(tid('settings-no-voice'))).toBeVisible();

    // advanced items (levels that normally need the voice) are shown as visual exercises
    const { REGISTRY } = await import('./helpers');
    const items = REGISTRY.all().filter((i) => i.source === 'builtin' && i.biome === 'meadow');
    const now = Date.now();
    const progress: Record<string, unknown> = {};
    for (const it of items) {
      progress[it.id] = { level: it.kind === 'word' ? 5 : 3, box: 1, due: now - 1000, streak: 0, seen: 3, correct: 3, wrong: 0, lastSeen: now };
    }
    await page.evaluate((p) => (window as any).__hgram.setState({ progress: p }), progress);
    await game.go('world');

    const seen = new Set<string>();
    for (let round = 0; round < 3; round++) {
      await game.go('mining');
      for (let i = 0; i < 5; i++) {
        const spec = await game.waitExercise();
        seen.add(spec.type);
        expect(SPOKEN_TYPES, `type ${spec.type} should not appear without a voice`).not.toContain(spec.type);
        expect(spec.speak).toBe(false);
        await expect(page.locator(tid('exercise-hear'))).toBeHidden();
        // answer through real taps: the round must be completable
        await game.solveByTaps(false);
        await game.overlayGone();
      }
      await expect(page.locator(tid('mining-summary'))).toBeVisible();
    }
    expect(seen.size).toBeGreaterThan(0);
    expect(await game.spoken()).toEqual([]);
  });

  test('crafting still works without a voice (the hear-tiles recipe becomes visual)', async ({ page }) => {
    await stubSpeech(page, false);
    const game = new Game(page);
    await game.open();
    await game.go('crafting');
    await page.locator(tid('recipe-planks')).click();
    const spec = await game.waitExercise();
    expect(SPOKEN_TYPES).not.toContain(spec.type);
    await game.solveByTaps(false);
    await game.overlayGone();
    expect((await game.state()).inventory.planks).toBe(4);
  });
});
