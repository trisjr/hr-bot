import type { DatabaseSync } from 'node:sqlite';
import type { Employee, Role } from '../../shared/model/employee.js';
import type { Holiday, Leave, LeaveHalf, LeaveType } from '../../shared/model/leave.js';
import type { HrDataWriter } from '../../shared/ports/hr-writer.js';
import type { EmployeeRepo, HolidayRepo, LeaveRepo } from '../../shared/ports/repos.js';
import type { LocalDate } from '../../shared/time.js';
import { bool } from './codec.js';
import { transaction } from './db.js';

interface EmployeeRow {
  id: number;
  personnel_id: string;
  full_name: string;
  email: string;
  unit: string | null;
  role: string;
  click_up_user_id: string | null;
  attendance_required: number;
  logwork_required: number;
  active: number;
  start_date: string;
  end_date: string | null;
  unit_history: string | null;
}

interface LeaveRow {
  id: number;
  personnel_id: string;
  date: string;
  type: string;
  half: string;
}

interface HolidayRow {
  id: number;
  date: string;
  name: string;
}

function toEmployee(r: EmployeeRow): Employee {
  return {
    id: String(r.id),
    personnelId: r.personnel_id,
    fullName: r.full_name,
    email: r.email,
    unit: r.unit,
    role: r.role as Role,
    clickUpUserId: r.click_up_user_id,
    attendanceRequired: r.attendance_required === 1,
    logworkRequired: r.logwork_required === 1,
    active: r.active === 1,
    startDate: r.start_date as LocalDate,
    endDate: r.end_date as LocalDate | null,
    unitHistory: r.unit_history,
  };
}

function toLeave(r: LeaveRow): Leave {
  return {
    id: String(r.id),
    personnelId: r.personnel_id,
    date: r.date as LocalDate,
    type: r.type as LeaveType,
    half: r.half as LeaveHalf,
  };
}

function toHoliday(r: HolidayRow): Holiday {
  return { id: String(r.id), date: r.date as LocalDate, name: r.name };
}

export class SqliteEmployeeRepo implements EmployeeRepo {
  constructor(private readonly db: DatabaseSync) {}

  /** Trả cả người không `Active`. */
  list(): Promise<Employee[]> {
    const rows = this.db.prepare('SELECT * FROM employees ORDER BY id').all() as unknown as EmployeeRow[];
    return Promise.resolve(rows.map(toEmployee));
  }
}

export class SqliteLeaveRepo implements LeaveRepo {
  constructor(private readonly db: DatabaseSync) {}

  listInRange(from: LocalDate, to: LocalDate): Promise<Leave[]> {
    const rows = this.db
      .prepare('SELECT * FROM leaves WHERE date BETWEEN ? AND ? ORDER BY id')
      .all(from, to) as unknown as LeaveRow[];
    return Promise.resolve(rows.map(toLeave));
  }
}

export class SqliteHolidayRepo implements HolidayRepo {
  constructor(private readonly db: DatabaseSync) {}

  listInRange(from: LocalDate, to: LocalDate): Promise<Holiday[]> {
    const rows = this.db
      .prepare('SELECT * FROM holidays WHERE date BETWEEN ? AND ? ORDER BY id')
      .all(from, to) as unknown as HolidayRow[];
    return Promise.resolve(rows.map(toHoliday));
  }
}

export class SqliteHrDataWriter implements HrDataWriter {
  constructor(private readonly db: DatabaseSync) {}

  upsertEmployee(e: Omit<Employee, 'id'>): Promise<Employee> {
    return Promise.resolve().then(() =>
      transaction(this.db, () => {
        const owner = this.db
          .prepare('SELECT personnel_id FROM employees WHERE lower(email) = lower(?) AND personnel_id <> ?')
          .get(e.email, e.personnelId) as { personnel_id: string } | undefined;
        if (owner) throw new Error(`Email đã thuộc về ${owner.personnel_id}`);
        this.db
          .prepare(
            `INSERT INTO employees (personnel_id, full_name, email, unit, role, click_up_user_id,
               attendance_required, logwork_required, active, start_date, end_date, unit_history)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT (personnel_id) DO UPDATE SET
               full_name = excluded.full_name, email = excluded.email, unit = excluded.unit,
               role = excluded.role, click_up_user_id = excluded.click_up_user_id,
               attendance_required = excluded.attendance_required,
               logwork_required = excluded.logwork_required, active = excluded.active,
               start_date = excluded.start_date, end_date = excluded.end_date,
               unit_history = excluded.unit_history`,
          )
          .run(
            e.personnelId,
            e.fullName,
            e.email,
            e.unit,
            e.role,
            e.clickUpUserId,
            bool(e.attendanceRequired),
            bool(e.logworkRequired),
            bool(e.active),
            e.startDate,
            e.endDate,
            e.unitHistory,
          );
        const row = this.db
          .prepare('SELECT * FROM employees WHERE personnel_id = ?')
          .get(e.personnelId) as unknown as EmployeeRow;
        return toEmployee(row);
      }),
    );
  }

  addLeave(l: Omit<Leave, 'id'>): Promise<Leave> {
    return Promise.resolve().then(() => {
      this.db
        .prepare('INSERT INTO leaves (personnel_id, date, type, half) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING')
        .run(l.personnelId, l.date, l.type, l.half);
      const row = this.db
        .prepare('SELECT * FROM leaves WHERE personnel_id = ? AND date = ? AND type = ? AND half = ?')
        .get(l.personnelId, l.date, l.type, l.half) as unknown as LeaveRow;
      return toLeave(row);
    });
  }

  addHoliday(h: Omit<Holiday, 'id'>): Promise<Holiday> {
    return Promise.resolve().then(() => {
      this.db
        .prepare('INSERT INTO holidays (date, name) VALUES (?, ?) ON CONFLICT (date) DO UPDATE SET name = excluded.name')
        .run(h.date, h.name);
      const row = this.db.prepare('SELECT * FROM holidays WHERE date = ?').get(h.date) as unknown as HolidayRow;
      return toHoliday(row);
    });
  }

  removeLeave(k: Omit<Leave, 'id'>): Promise<boolean> {
    return Promise.resolve().then(() => {
      const { changes } = this.db
        .prepare('DELETE FROM leaves WHERE personnel_id = ? AND date = ? AND type = ? AND half = ?')
        .run(k.personnelId, k.date, k.type, k.half);
      return Number(changes) > 0;
    });
  }

  removeHoliday(date: LocalDate): Promise<boolean> {
    return Promise.resolve().then(() => {
      const { changes } = this.db.prepare('DELETE FROM holidays WHERE date = ?').run(date);
      return Number(changes) > 0;
    });
  }
}
