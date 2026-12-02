import { canDecide } from '../bot/approver.js';
import type { Employee } from '../shared/model/employee.js';
import type { HrRequest } from '../shared/model/request.js';
import type { LocalDate } from '../shared/time.js';
import type { SiteDeps } from './deps.js';

/**
 * Đơn `Chờ duyệt` người này quyết được (`canDecide`): Admin cả đơn của Head, trừ đơn giao cho CEO và đơn của chính mình.
 * Kèm tên người nộp, rơi về mã nhân viên nếu không tìm thấy.
 */
export async function pendingForViewer(
  deps: SiteDeps,
  employee: Employee,
  today: LocalDate,
): Promise<{ request: HrRequest; requesterName: string }[]> {
  if (employee.role === 'Member') return [];
  const [requests, employees] = await Promise.all([
    deps.requests.listInRange(deps.config.goLiveDate, today),
    deps.employees.list(),
  ]);
  const nameOf = (id: string) => employees.find((e) => e.personnelId === id)?.fullName ?? id;
  return requests
    .filter((r) => r.status === 'Chờ duyệt' && canDecide(employee, r, employees))
    .map((request) => ({ request, requesterName: nameOf(request.personnelId) }));
}
