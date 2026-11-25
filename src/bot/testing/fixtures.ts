// Chỉ test dùng.
import type { Employee, Role } from '../../shared/model/employee.js';
import { instantAt, parseLocalDate, parseLocalTime } from '../../shared/time.js';

/** Thời điểm theo giờ VN: `vn('2026-12-07', '08:05')`. */
export function vn(date: string, time: string): Date {
  return instantAt(parseLocalDate(date), parseLocalTime(time));
}

function person(personnelId: string, fullName: string, role: Role, unit: string | null, patch: Partial<Employee> = {}) {
  return {
    personnelId,
    fullName,
    email: `${personnelId.toLowerCase()}@tenomad.test`,
    unit,
    role,
    clickUpUserId: null,
    attendanceRequired: true,
    logworkRequired: role === 'Member' || role === 'Head',
    active: true,
    startDate: parseLocalDate('2026-01-01'),
    endDate: null,
    unitHistory: null,
    ...patch,
  } satisfies Omit<Employee, 'id'>;
}

export const FIXTURE_EMPLOYEES: Omit<Employee, 'id'>[] = [
  person('TNM001', 'Nguyễn Văn A', 'Member', 'Ocean', { clickUpUserId: 'cu1' }),
  person('TNM002', 'Trần Thị B', 'Member', null),
  person('TNM003', 'Lê Văn C', 'Member', 'Pixel'),
  person('TNM010', 'Phạm Head Ocean', 'Head', 'Ocean'),
  person('TNM011', 'Võ Head Pixel 1', 'Head', 'Pixel'),
  person('TNM012', 'Đỗ Head Pixel 2', 'Head', 'Pixel'),
  person('TNM020', 'Hoàng Admin 1', 'Admin', null),
  person('TNM021', 'Bùi Admin 2', 'Admin', null),
  person('TNM030', 'Ngô CEO', 'CEO', null, { attendanceRequired: false }),
];

/** `FIXTURE_EMPLOYEES` kèm `id`, dùng cho hàm thuần không đi qua repo. */
export function fixtureEmployees(): Employee[] {
  return FIXTURE_EMPLOYEES.map((e, i) => ({ ...e, id: `EMP-${i + 1}` }));
}
