import { describe, expect, test } from 'vitest';
import { recordIdOf } from '../../src/shared/model/attendance.js';
import { parseLocalDate } from '../../src/shared/time.js';
import { findFreshWorkDate, formatReport, runSameRecord, runStress, STRESS_IDS } from './stress.js';
import { FAKE_WORK_DATE, fakeStressWorld, statusCount } from './testing.js';

describe('stress: chạy trên SharePoint giả', () => {
  test.each([1, 2, 3])('2 instance cùng ghi một site (seed %i): không mất lượt, có xung đột 412 hoặc trùng Title thật sự', async (seed) => {
    const { site, instances } = await fakeStressWorld({ seed, instances: 2 });
    const r = await runStress(instances, FAKE_WORK_DATE);
    expect(formatReport(r)).toContain('ĐẠT');
    expect(r.crowd).toMatchObject({ ok: true, rejected: [], notices: [], problems: [] });
    expect(r.sameRecord).toMatchObject({ ok: true, rejected: [], notices: [], problems: [] });
    expect(r.ok).toBe(true);
    // Test chỉ có giá trị khi hai instance thật sự tranh nhau ghi.
    const duplicates = site.fake.requests.filter((q) => q.method === 'POST' && (q.status === 400 || q.status === 409)).length;
    expect(statusCount(site, 412) + duplicates).toBeGreaterThan(0);
  });

  test('báo cáo liệt kê dữ liệu đã tạo: 25 bản ghi, 1 đơn giải trình, log của 1 bản ghi', async () => {
    const { instances } = await fakeStressWorld({ seed: 4 });
    const r = await runStress(instances, FAKE_WORK_DATE);
    expect(r.created.recordIds).toEqual(STRESS_IDS.map((p) => recordIdOf(FAKE_WORK_DATE, p)).sort());
    expect(r.created.requestIds).toEqual(['REQ-20261208-STRESS-01-MISSING_PUNCH-Sáng']);
    expect(r.created.logRecordIds).toEqual([recordIdOf(FAKE_WORK_DATE, 'STRESS-01')]);
    expect(formatReport(r)).toContain('ATT-20261208-STRESS-25');
  });

  test('bỏ If-Match khi PATCH thì kịch bản 25 lượt vào 1 bản ghi báo mất lượt (chứng minh thước đo bắt được lỗi thật)', async () => {
    const dropIfMatch =
      (f: typeof globalThis.fetch): typeof globalThis.fetch =>
      (input, init) => {
        if (init?.method === 'PATCH') {
          const headers = { ...(init.headers as Record<string, string>) };
          delete headers['If-Match'];
          return f(input, { ...init, headers });
        }
        return f(input, init);
      };
    const { instances } = await fakeStressWorld({ seed: 1, instances: 2, wrapFetch: dropIfMatch });
    const r = await runSameRecord(instances, FAKE_WORK_DATE);
    expect(r.ok).toBe(false);
    expect(r.problems.join('\n')).toMatch(/Log chấm hộ|In chiều cuối|Out sáng|Out chiều/);
  });

  test('chạy lại trên cùng ngày: báo đã có bản ghi, không coi là đạt', async () => {
    const { instances } = await fakeStressWorld({ seed: 5 });
    await runStress(instances, FAKE_WORK_DATE);
    const again = await runStress(instances, FAKE_WORK_DATE);
    expect(again.ok).toBe(false);
    expect(again.crowd.problems[0]).toContain('Đã có 25 bản ghi STRESS trước khi chạy');
  });

  test('findFreshWorkDate: bỏ cuối tuần, ngày lễ và ngày đã có bản ghi STRESS', async () => {
    const { site, instances } = await fakeStressWorld({ seed: 6 });
    const deps = instances[0]!;
    await runStress(instances, FAKE_WORK_DATE); // Thứ 3 08/12 đã có bản ghi
    site.fake.seedItems('HR_Holidays', [{ Date: site.fake.hrEnterDate(parseLocalDate('2026-12-09')), Name: 'Lễ giả' }]);
    expect(await findFreshWorkDate(deps, parseLocalDate('2026-12-05'))).toBe('2026-12-07'); // bỏ Thứ 7, CN
    expect(await findFreshWorkDate(deps, FAKE_WORK_DATE)).toBe('2026-12-10'); // bỏ 08 (đã chạy), 09 (lễ)
  });
});
