import { describe, expect, test } from 'vitest';
import { KeyedQueue } from './keyed-queue.js';

const tick = () => new Promise<void>((r) => setImmediate(r));

describe('KeyedQueue', () => {
  test('25 task cùng khóa chạy tuần tự, không mất lượt nào', async () => {
    const q = new KeyedQueue();
    let counter = 0;
    await Promise.all(
      Array.from({ length: 25 }, () =>
        q.run('A', async () => {
          const read = counter;
          await tick();
          counter = read + 1;
        }),
      ),
    );
    expect(counter).toBe(25);
    await tick();
    expect(q.activeKeys).toBe(0);
  });

  test('khác khóa thì chạy song song', async () => {
    const q = new KeyedQueue();
    let releaseA!: () => void;
    const order: string[] = [];
    const a = q.run('A', async () => {
      await new Promise<void>((r) => (releaseA = r));
      order.push('A');
    });
    await q.run('B', () => {
      order.push('B');
      return Promise.resolve();
    });
    releaseA();
    await a;
    expect(order).toEqual(['B', 'A']);
  });

  test('task lỗi không chặn task sau cùng khóa', async () => {
    const q = new KeyedQueue();
    const failed = q.run('A', () => Promise.reject(new Error('boom')));
    const next = q.run('A', () => Promise.resolve('ok'));
    await expect(failed).rejects.toThrow('boom');
    await expect(next).resolves.toBe('ok');
  });
});
