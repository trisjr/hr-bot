import { describe, expect, test } from 'vitest';
import { emptyRecord } from '../bot/punches.js';
import { FIXTURE_EMPLOYEES, vn } from '../bot/testing/fixtures.js';
import { createHarness } from '../jobs/testing/harness.js';
import type { AttendanceRecord } from '../shared/model/attendance.js';
import { parseLocalDate } from '../shared/time.js';
import { todayPage } from './today.js';

const DAY = '2026-12-07';
const TUE = '2026-12-08';

function setup(at: string, date = DAY) {
  const h = createHarness({ now: vn(date, at), employees: FIXTURE_EMPLOYEES });
  const employee = h.people.find((p) => p.personnelId === 'TNM001')!;
  const seed = (patch: Partial<AttendanceRecord>) => {
    const base = emptyRecord(employee, parseLocalDate(DAY));
    return h.repos.attendance.mutate(base.recordId, () => ({ ...base, ...patch }));
  };
  const todo = async () => (await todayPage(h.siteDeps, employee, h.clock.now())).todo;
  return { h, seed, todo };
}

describe('todayPage: việc cần làm', () => {
  test('hôm qua ca sáng Chờ giải trình: có mục; qua hạn thì mất', async () => {
    const { h, seed, todo } = setup('09:00', TUE);
    await seed({ shift1Status: 'Chờ giải trình', inAfternoon: vn(DAY, '13:30'), outAfternoon: vn(DAY, '17:30') });
    const open = await todo();
    expect(open).toHaveLength(1);
    expect(open[0]!.href).toBe(`/giai-trinh/${DAY}/MISSING_PUNCH/S%C3%A1ng`);
    expect(open[0]!.text).toMatch(/^Submit explanation for missing morning shift punch on 07\/12, due 10:00 08\/12$/);
    h.clock.set(vn(TUE, '10:01'));
    expect(await todo()).toEqual([]);
  });

  test('LogworkStatus Không hôm nay: chỉ có mục từ 18:00', async () => {
    const { h, seed, todo } = setup('17:50');
    await seed({ logworkStatus: 'Không' });
    expect(await todo()).toEqual([]);
    h.clock.set(vn(DAY, '18:01'));
    const items = await todo();
    expect(items).toHaveLength(1);
    expect(items[0]!.href).toBe(`/giai-trinh/${DAY}/NO_LOGWORK`);
    expect(items[0]!.text).toMatch(/^Submit explanation for missing logwork on 07\/12, due 10:00 08\/12$/);
  });
});
