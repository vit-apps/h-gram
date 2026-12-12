import { defineConfig } from 'vite';
import path from 'node:path';
const root = '/Users/i048709/dev/test/client-only/h-gram';
const stubs = path.join(root, 'src/ui/screens/parents/dev-stubs');
const map = [
  [/\/app\/db-handle$/, 'db-handle.ts'],
  [/\/data\/audio-store$/, 'audio-store.ts'],
  [/\/data\/backup$/, 'backup.ts'],
  [/\/platform\/ocr$/, 'ocr.ts'],
];
export default defineConfig({
  root,
  server: { host: '127.0.0.1', port: 5231, strictPort: true },
  plugins: [{
    name: 'parents-dev-stubs', enforce: 'pre',
    resolveId(source, importer) {
      if (!importer || !source.startsWith('.') || !importer.includes('/src/ui/screens/parents/')) return null;
      if (importer.includes('/dev-stubs/')) return null;
      for (const [re, file] of map) if (re.test(source)) return path.join(stubs, file);
      return null;
    },
  }],
});
