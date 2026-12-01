import { expect, test, vi } from 'vitest';
import { parseLocalDate } from '../shared/time.js';
import { SharePointEmployeeRepo, SharePointHolidayRepo } from './reference-repos.js';
import { fakeSite } from './testing/fake-site.js';

const d = parseLocalDate;

const row = {
  PersonnelID: 'TNM001',
  FullName: 'Nguyễn Văn A',
  Email: 'a@tenomad.com',
  Unit: 'Ocean',
  Role: 'Member',
  AttendanceRequired: true,
  LogworkRequired: true,
  Active: true,
  StartDate: '2024-12-31T17:00:00Z',
};

test('bỏ dòng nhân viên sai và gọi warn', async () => {
  const site = await fakeSite();
  const [, missingId, hrRole] = site.fake.seedItems('HR_Employees', [
    row,
    { ...row, PersonnelID: null, Email: 'b@tenomad.com' },
    { ...row, PersonnelID: 'TNM003', Email: 'c@tenomad.com', Role: 'HR' },
  ]);
  const warn = vi.fn<(message: string) => void>();
  const list = await new SharePointEmployeeRepo(site.store('HR_Employees'), warn).list();
  expect(list.map((e) => e.personnelId)).toEqual(['TNM001']);
  expect(warn).toHaveBeenCalledTimes(2);
  expect(warn.mock.calls[0]![0]).toContain(`item ${missingId}`);
  expect(warn.mock.calls[0]![0]).toContain('personnelId');
  expect(warn.mock.calls[1]![0]).toContain(`item ${hrRole}`);
  expect(warn.mock.calls[1]![0]).toContain('role');
});

test('trả cả người không Active', async () => {
  const site = await fakeSite();
  site.fake.seedItems('HR_Employees', [row, { ...row, PersonnelID: 'TNM002', Email: 'b@x', Active: false }]);
  const list = await new SharePointEmployeeRepo(site.store('HR_Employees'), vi.fn()).list();
  expect(list.map((e) => [e.personnelId, e.active])).toEqual([
    ['TNM001', true],
    ['TNM002', false],
  ]);
});

test.each([420, 0])('ngày HR gõ trên giao diện đọc ra đúng ngày đã gõ (site lệch %i phút)', async (offset) => {
  const site = await fakeSite({ siteUtcOffsetMinutes: offset });
  site.fake.seedItems('HR_Holidays', [{ Date: site.fake.hrEnterDate(d('2026-12-07')), Name: 'Thử' }]);
  site.fake.seedItems('HR_Employees', [{ ...row, StartDate: site.fake.hrEnterDate(d('2026-12-07')) }]);
  const holidays = await new SharePointHolidayRepo(site.store('HR_Holidays'), vi.fn()).listInRange(
    d('2026-12-01'),
    d('2026-12-31'),
  );
  expect(holidays.map((h) => h.date)).toEqual(['2026-12-07']);
  const [emp] = await new SharePointEmployeeRepo(site.store('HR_Employees'), vi.fn()).list();
  expect(emp!.startDate).toBe('2026-12-07');
});

test('Unit và EndDate để trống đọc thành null', async () => {
  const site = await fakeSite();
  site.fake.seedItems('HR_Employees', [{ ...row, Unit: '', EndDate: null, ClickUpUserId: undefined }]);
  const [emp] = await new SharePointEmployeeRepo(site.store('HR_Employees'), vi.fn()).list();
  expect(emp).toMatchObject({ unit: null, endDate: null, clickUpUserId: null, unitHistory: null });
});
