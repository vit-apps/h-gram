// Static guard: no Latin letters in user-visible strings. Scans the string literals of src/i18n/*.ts,
// plus index.html (title, meta description) and public/manifest.webmanifest.
// Ignores import paths, object keys, template expressions and `type X = 'a' | 'b'` unions.
// Usage: node scripts/check-no-latin.mjs   (exit 1 on findings)
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const problems = [];
const latin = /[A-Za-z]/;

for (const f of readdirSync(join(root, 'src/i18n')).filter((n) => n.endsWith('.ts'))) {
  const text = readFileSync(join(root, 'src/i18n', f), 'utf8');
  const lines = text.split('\n');
  lines.forEach((line, i) => {
    const code = stripTemplateExpr(line.replace(/\/\/.*$/, ''));
    if (/^\s*(import|export type|type)\b/.test(code) || /^\s*\*|^\s*\/\*/.test(line)) return;
    for (const m of code.matchAll(/(['"`])((?:\\.|(?!\1).)*)\1(\s*:)?/g)) {
      if (m[3]) continue; // object key
      const s = m[2].replace(/\\./g, '');
      if (latin.test(s) && /[֐-׿]|\s/.test(s) === false && /^[A-Za-z0-9_\-./:]+$/.test(s)) continue; // identifier-like (ids, css classes)
      if (latin.test(s)) problems.push(`${f}:${i + 1}: ${s}`);
    }
  });
}

function stripTemplateExpr(src) {
  // drop ${ ... } (with nested braces) so quotes inside expressions are not mistaken for literals
  let out = '';
  for (let i = 0; i < src.length; i++) {
    if (src[i] === '$' && src[i + 1] === '{') {
      let depth = 0;
      let j = i + 1;
      for (; j < src.length; j++) {
        if (src[j] === '{') depth++;
        else if (src[j] === '}' && --depth === 0) break;
      }
      i = j;
    } else out += src[i];
  }
  return out;
}

const html = readFileSync(join(root, 'index.html'), 'utf8');
for (const re of [/<title>([^<]*)<\/title>/, /name="description" content="([^"]*)"/]) {
  const m = html.match(re);
  if (m && latin.test(m[1])) problems.push(`index.html: ${m[1]}`);
}
const manifest = JSON.parse(readFileSync(join(root, 'public/manifest.webmanifest'), 'utf8'));
for (const k of ['name', 'short_name', 'description']) {
  if (latin.test(String(manifest[k] ?? ''))) problems.push(`manifest.${k}: ${manifest[k]}`);
}

if (problems.length) {
  console.error('Latin letters in user-visible strings:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('check-no-latin: OK');
