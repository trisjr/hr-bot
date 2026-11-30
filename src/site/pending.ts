import type { Employee } from '../shared/model/employee.js';
import type { HrRequest } from '../shared/model/request.js';
import type { LocalDate } from '../shared/time.js';
import type { SiteDeps } from './deps.js';

/** Đơn `Chờ duyệt` người này được xem: Admin xem mọi đơn, Head và CEO chỉ đơn giao cho mình, Member không xem đơn nào. */
export async function pendingForViewer(deps: SiteDeps, employee: Employee, today: LocalDate): Promise<HrRequest[]> {
  if (employee.role === 'Member') return [];
  const requests = await deps.requests.listInRange(deps.config.goLiveDate, today);
  return requests.filter(
    (r) => r.status === 'Chờ duyệt' && (employee.role === 'Admin' || r.approver === employee.personnelId),
  );
}
