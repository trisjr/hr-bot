import type { LocalDate } from '../time.js';

export type Role = 'Member' | 'Head' | 'Admin' | 'CEO';

/** Một item của `HR_Employees`. */
export interface Employee {
  id: string;
  personnelId: string;
  fullName: string;
  /** UPN, dùng để nhận ra người đăng nhập site (so không phân biệt hoa thường). */
  email: string;
  /** Admin và CEO có thể không thuộc Unit nào. */
  unit: string | null;
  role: Role;
  clickUpUserId: string | null;
  attendanceRequired: boolean;
  logworkRequired: boolean;
  active: boolean;
  startDate: LocalDate;
  endDate: LocalDate | null;
  unitHistory: string | null;
}

/** Người có logwork để đọc. Đổi nguồn logwork thì chỉ sửa điều kiện ở đây. */
export function logworkApplies(employee: Employee): boolean {
  return employee.logworkRequired && employee.clickUpUserId !== null;
}
