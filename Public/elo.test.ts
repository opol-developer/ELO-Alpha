import { expect, test } from 'vitest';
import { createSession, open, seal } from './elo';

test('round trip, sai key, file bị sửa', async () => {
  const s = await createSession('correct horse battery');
  const v = { docs: [{ name: 'a.txt', data: 'aGk=' }] };
  const f = seal(v, s);
  expect((await open(f, 'correct horse battery')).vault).toEqual(v);
  await expect(open(f, 'wrong horse battery!')).rejects.toThrow();
  for (const i of [6, f.length - 1]) {
    const bad = f.slice(); bad[i] ^= 1;
    await expect(open(bad, 'correct horse battery')).rejects.toThrow();
  }
}, 30000);
