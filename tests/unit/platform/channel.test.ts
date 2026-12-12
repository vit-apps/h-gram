import { describe, it, expect } from 'vitest';
import { detectChannel } from '../../../src/platform/channel';

const loc = (hostname: string, pathname: string) => ({ hostname, pathname }) as Location;

describe('detectChannel', () => {
  it.each([
    ['vit-apps.github.io', '/h-gram/preview/', 'preview'],
    ['vit-apps.github.io', '/h-gram/preview/index.html', 'preview'],
    ['vit-apps.github.io', '/h-gram/preview', 'preview'],
    ['vit-apps.github.io', '/h-gram/', 'live'],
    ['vit-apps.github.io', '/h-gram/index.html', 'live'],
    ['vit-apps.github.io', '/h-gram/guide/', 'live'],
    ['example.com', '/', 'live'],
    ['localhost', '/', 'dev'],
    ['localhost', '/index.html', 'dev'],
    ['127.0.0.1', '/', 'dev'],
    ['[::1]', '/', 'dev'],
    ['LOCALHOST', '/', 'dev'],
    // a preview path wins even on localhost (testing a built docs/preview folder)
    ['127.0.0.1', '/preview/', 'preview'],
    ['vit-apps.github.io', '/h-gram/previews/', 'live'],
    ['vit-apps.github.io', '/h-gram/my-preview/', 'live'],
  ])('%s %s -> %s', (host, path, expected) => {
    expect(detectChannel(loc(host, path))).toBe(expected);
  });
});
