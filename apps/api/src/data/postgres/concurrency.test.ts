import { expect, test } from 'vitest';
import { recordIdOf } from '../../shared/model/attendance.js';
import { parseLocalDate } from '../../shared/time.js';
import { record } from '../testing/repo-contract.js';
import { openTestDatabase } from '../testing/pglite.js';
import { PgAttendanceRepo } from './attendance-repo.js';

const date = parseLocalDate('2026-12-07');
const id = recordIdOf(date, 'TNM001');
const repo = async () => new PgAttendanceRepo(await openTestDatabase());

test('50 lượt mutate song song cùng bản ghi không mất lượt nào', async () => {
  const attendance = await repo();
  await Promise.all(
    Array.from({ length: 50 }, () =>
      attendance.mutate(id, (c) => ({ ...(c ?? record(date, 'TNM001')), lateMinutes: (c?.lateMinutes ?? 0) + 1 })),
    ),
  );
  expect((await attendance.get(id))!.lateMinutes).toBe(50);
});

test('fn ném lỗi thì bản ghi giữ nguyên và promise reject đúng lỗi đó', async () => {
  const attendance = await repo();
  await attendance.mutate(id, () => record(date, 'TNM001', { lateMinutes: 5 }));
  const boom = new Error('boom');
  await expect(
    attendance.mutate(id, (c) => {
      void c;
      throw boom;
    }),
  ).rejects.toBe(boom);
  expect((await attendance.get(id))!.lateMinutes).toBe(5);
});

test('fn trả về bản ghi có RecordID khác thì reject', async () => {
  const attendance = await repo();
  await expect(attendance.mutate(id, () => record(date, 'TNM002'))).rejects.toThrow();
  expect(await attendance.get(id)).toBeNull();
  expect(await attendance.get(recordIdOf(date, 'TNM002'))).toBeNull();
});
