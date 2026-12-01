import { describe, expect, test } from 'vitest';
import { recordIdOf } from '../../src/shared/model/attendance.js';
import { parseLocalDate } from '../../src/shared/time.js';
import { findFreshWorkDate, formatReport, runSameRecord, runStress, STRESS_IDS } from './stress.js';
import { FAKE_WORK_DATE, sqliteStressWorld } from './testing.js';

describe('stress: chạy trên SQLite', () => {
  test('25 người bấm cùng lúc và 25 lượt vào 1 bản ghi: đủ 25 bản ghi, không lượt nào lỗi', async () => {
    const { instances } = await sqliteStressWorld();
    const r = await runStress(instances, FAKE_WORK_DATE);
    expect(formatReport(r)).toContain('ĐẠT');
    expect(r.crowd).toMatchObject({ ok: true, rejected: [], notices: [], problems: [] });
    expect(r.sameRecord).toMatchObject({ ok: true, rejected: [], notices: [], problems: [] });
    expect(r.ok).toBe(true);
    expect(await instances[0]!.attendance.listInRange(FAKE_WORK_DATE, FAKE_WORK_DATE)).toHaveLength(25);
  });

  test('runSameRecord trên một instance: đủ mốc và log', async () => {
    const { instances } = await sqliteStressWorld();
    const r = await runSameRecord(instances, FAKE_WORK_DATE);
    expect(r).toMatchObject({ ok: true, rejected: [], notices: [], problems: [] });
  });

  test('báo cáo liệt kê dữ liệu đã tạo: 25 bản ghi, 1 đơn giải trình, log của 1 bản ghi', async () => {
    const { instances } = await sqliteStressWorld();
    const r = await runStress(instances, FAKE_WORK_DATE);
    expect(r.created.recordIds).toEqual(STRESS_IDS.map((p) => recordIdOf(FAKE_WORK_DATE, p)).sort());
    expect(r.created.requestIds).toEqual(['REQ-20261208-STRESS-01-MISSING_PUNCH-Sáng']);
    expect(r.created.logRecordIds).toEqual([recordIdOf(FAKE_WORK_DATE, 'STRESS-01')]);
    expect(formatReport(r)).toContain('ATT-20261208-STRESS-25');
  });

  test('chạy lại trên cùng ngày: báo đã có bản ghi, không coi là đạt', async () => {
    const { instances } = await sqliteStressWorld();
    await runStress(instances, FAKE_WORK_DATE);
    const again = await runStress(instances, FAKE_WORK_DATE);
    expect(again.ok).toBe(false);
    expect(again.crowd.problems[0]).toContain('Đã có 25 bản ghi STRESS trước khi chạy');
  });

  test('findFreshWorkDate: bỏ cuối tuần, ngày lễ và ngày đã có bản ghi STRESS', async () => {
    const { instances, writer } = await sqliteStressWorld();
    const deps = instances[0]!;
    await runStress(instances, FAKE_WORK_DATE); // Thứ 3 08/12 đã có bản ghi
    await writer.addHoliday({ date: parseLocalDate('2026-12-09'), name: 'Lễ giả' });
    expect(await findFreshWorkDate(deps, parseLocalDate('2026-12-05'))).toBe('2026-12-07'); // bỏ Thứ 7, CN
    expect(await findFreshWorkDate(deps, FAKE_WORK_DATE)).toBe('2026-12-10'); // bỏ 08 (đã chạy), 09 (lễ)
  });
});
