// Ba list do HR nhập tay. Item sai thì bỏ dòng đó và gọi `warn` (C23), không ném lỗi cả list.
// Không cache gì (G2).
import { z } from 'zod';
import type { Employee } from '../shared/model/employee.js';
import type { Holiday, Leave } from '../shared/model/leave.js';
import type { EmployeeRepo, HolidayRepo, LeaveRepo } from '../shared/ports/repos.js';
import type { LocalDate } from '../shared/time.js';
import { modelFromFields, type ListStore, type StoredItem } from './list-store.js';
import { LEAVE_HALVES, LEAVE_TYPES, ROLES } from './schema.js';

export type Warn = (message: string) => void;

const text = z.string().min(1);
const localDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .transform((s) => s as LocalDate);

const employeeSchema = z.object({
  id: text,
  personnelId: text,
  fullName: text,
  email: text,
  unit: z.string().nullable(),
  role: z.enum(ROLES),
  clickUpUserId: z.string().nullable(),
  attendanceRequired: z.boolean(),
  logworkRequired: z.boolean(),
  active: z.boolean(),
  startDate: localDate,
  endDate: localDate.nullable(),
  unitHistory: z.string().nullable(),
});

const leaveSchema = z.object({
  id: text,
  personnelId: text,
  date: localDate,
  type: z.enum(LEAVE_TYPES),
  half: z.enum(LEAVE_HALVES),
});

const holidaySchema = z.object({ id: text, date: localDate, name: text });

function validRows<T>(store: ListStore, items: StoredItem[], schema: z.ZodType<T>, warn: Warn): T[] {
  const out: T[] = [];
  for (const item of items) {
    const parsed = schema.safeParse({ ...modelFromFields(store.spec, item.fields), id: item.itemId });
    if (parsed.success) {
      out.push(parsed.data);
    } else {
      const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
      warn(`${store.spec.name} item ${item.itemId} bị bỏ qua: ${issues}`);
    }
  }
  return out;
}

export class SharePointEmployeeRepo implements EmployeeRepo {
  constructor(
    private readonly store: ListStore,
    private readonly warn: Warn,
  ) {}

  /** List nhỏ (khoảng 25 người): liệt kê không lọc, theo trang. Trả cả người không `Active`. */
  async list(): Promise<Employee[]> {
    return validRows(this.store, await this.store.listAll(), employeeSchema, this.warn);
  }
}

export class SharePointLeaveRepo implements LeaveRepo {
  constructor(
    private readonly store: ListStore,
    private readonly warn: Warn,
  ) {}

  async listInRange(from: LocalDate, to: LocalDate): Promise<Leave[]> {
    return validRows(this.store, await this.store.queryDateRange('Date', from, to), leaveSchema, this.warn);
  }
}

export class SharePointHolidayRepo implements HolidayRepo {
  constructor(
    private readonly store: ListStore,
    private readonly warn: Warn,
  ) {}

  async listInRange(from: LocalDate, to: LocalDate): Promise<Holiday[]> {
    return validRows(this.store, await this.store.queryDateRange('Date', from, to), holidaySchema, this.warn);
  }
}
