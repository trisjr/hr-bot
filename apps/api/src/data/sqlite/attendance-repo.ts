import type { DatabaseSync } from 'node:sqlite';
import { KeyedQueue } from '../../shared/keyed-queue.js';
import type {
  AttendanceFlag,
  AttendanceRecord,
  LogworkStatus,
  ShiftStatus,
  SourceAudit,
} from '../../shared/model/attendance.js';
import type { AttendanceRepo } from '../../shared/ports/repos.js';
import type { LocalDate } from '../../shared/time.js';
import { bool, decodeJson, encodeJson, fromIso, iso } from './codec.js';
import { transaction } from './db.js';

interface Row {
  record_id: string;
  work_date: string;
  personnel_id: string;
  full_name: string;
  unit: string | null;
  in_morning: string | null;
  out_morning: string | null;
  in_afternoon: string | null;
  out_afternoon: string | null;
  shift1_status: string | null;
  shift2_status: string | null;
  daily_code: string | null;
  late_minutes: number;
  early_minutes: number;
  shortfall_minutes: number;
  ot_minutes: number;
  is_compensated: number;
  logwork_status: string | null;
  click_up_tasks: string | null;
  source_audit: string;
  flags: string;
}

function toRecord(r: Row): AttendanceRecord {
  return {
    recordId: r.record_id,
    workDate: r.work_date as LocalDate,
    personnelId: r.personnel_id,
    fullName: r.full_name,
    unit: r.unit,
    inMorning: fromIso(r.in_morning),
    outMorning: fromIso(r.out_morning),
    inAfternoon: fromIso(r.in_afternoon),
    outAfternoon: fromIso(r.out_afternoon),
    shift1Status: r.shift1_status as ShiftStatus | null,
    shift2Status: r.shift2_status as ShiftStatus | null,
    dailyCode: r.daily_code,
    lateMinutes: r.late_minutes,
    earlyMinutes: r.early_minutes,
    shortfallMinutes: r.shortfall_minutes,
    otMinutes: r.ot_minutes,
    isCompensated: r.is_compensated === 1,
    logworkStatus: r.logwork_status as LogworkStatus | null,
    clickUpTasks: r.click_up_tasks,
    sourceAudit: decodeJson<SourceAudit[]>(r.source_audit),
    flags: decodeJson<AttendanceFlag[]>(r.flags),
  };
}

export class SqliteAttendanceRepo implements AttendanceRepo {
  private readonly queue = new KeyedQueue();

  constructor(private readonly db: DatabaseSync) {}

  get(recordId: string): Promise<AttendanceRecord | null> {
    return Promise.resolve(this.read(recordId));
  }

  listInRange(from: LocalDate, to: LocalDate): Promise<AttendanceRecord[]> {
    const rows = this.db
      .prepare('SELECT * FROM attendance_records WHERE work_date BETWEEN ? AND ? ORDER BY work_date, record_id')
      .all(from, to) as unknown as Row[];
    return Promise.resolve(rows.map(toRecord));
  }

  mutate(
    recordId: string,
    fn: (current: AttendanceRecord | null) => AttendanceRecord,
  ): Promise<AttendanceRecord> {
    return this.queue.run(recordId, () =>
      Promise.resolve().then(() =>
        transaction(this.db, () => {
          const next = fn(this.read(recordId));
          if (next.recordId !== recordId) {
            throw new Error(`mutate(${recordId}) trả về bản ghi ${next.recordId}`);
          }
          this.write(next);
          return this.read(recordId)!;
        }),
      ),
    );
  }

  private read(recordId: string): AttendanceRecord | null {
    const row = this.db.prepare('SELECT * FROM attendance_records WHERE record_id = ?').get(recordId) as
      | Row
      | undefined;
    return row ? toRecord(row) : null;
  }

  private write(r: AttendanceRecord): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO attendance_records (record_id, work_date, personnel_id, full_name, unit,
           in_morning, out_morning, in_afternoon, out_afternoon, shift1_status, shift2_status, daily_code,
           late_minutes, early_minutes, shortfall_minutes, ot_minutes, is_compensated, logwork_status,
           click_up_tasks, source_audit, flags)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        r.recordId,
        r.workDate,
        r.personnelId,
        r.fullName,
        r.unit,
        iso(r.inMorning),
        iso(r.outMorning),
        iso(r.inAfternoon),
        iso(r.outAfternoon),
        r.shift1Status,
        r.shift2Status,
        r.dailyCode,
        r.lateMinutes,
        r.earlyMinutes,
        r.shortfallMinutes,
        r.otMinutes,
        bool(r.isCompensated),
        r.logworkStatus,
        r.clickUpTasks,
        encodeJson(r.sourceAudit),
        encodeJson(r.flags),
      );
  }
}
