import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const manifest = JSON.parse(readFileSync(join(__dirname, '../../../public/manifest.webmanifest'), 'utf8'));

describe('manifest.webmanifest', () => {
  it('is Hebrew, RTL, fullscreen portrait, relative to its own directory', () => {
    expect(manifest.name).toBe('בונים מילים');
    expect(manifest.short_name).toBe('בונים מילים');
    expect(manifest.lang).toBe('he');
    expect(manifest.dir).toBe('rtl');
    expect(manifest.display).toBe('fullscreen');
    expect(manifest.orientation).toBe('portrait');
    expect(manifest.start_url).toBe('./');
    expect(manifest.scope).toBe('./');
  });
  it('has no Latin letters in any user-visible text', () => {
    for (const k of ['name', 'short_name', 'description']) expect(manifest[k]).toMatch(/[֐-׿]/);
    for (const k of ['name', 'short_name', 'description']) expect(manifest[k]).not.toMatch(/[A-Za-z]/);
  });
  it('lists the three icons with relative paths and a maskable one', () => {
    const byPurpose = (p: string) => manifest.icons.filter((i: any) => i.purpose === p);
    expect(manifest.icons.map((i: any) => i.src).sort()).toEqual(['icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png']);
    expect(byPurpose('maskable')).toHaveLength(1);
    expect(byPurpose('maskable')[0].src).toBe('icons/maskable-512.png');
    expect(manifest.icons.every((i: any) => !i.src.startsWith('/'))).toBe(true);
  });
});
