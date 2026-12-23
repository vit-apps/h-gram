import { test } from './fixtures';
import { MATH, mathRef } from './math-helpers';
import { pickP2 } from './p2-helpers';
test('chk', async () => {
  const hit = pickP2({ label: 'x', items: ['m-sub.5'], steps: ['solo'], where: (s) => s.game === 'column' });
  const s: any = hit.spec;
  const sum = s.operands[0] + s.operands[1];
  const digits = String(sum).split('').reverse().map(Number);
  console.log(JSON.stringify(hit.ref), s.operands, s.cols.length, s.leadingOptional, JSON.stringify(MATH.check(s, { game: 'column', digits })));
});
