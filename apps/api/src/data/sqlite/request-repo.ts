import type { DatabaseSync } from 'node:sqlite';
import { KeyedQueue } from '../../shared/keyed-queue.js';
import type { ShiftName } from '../../shared/model/attendance.js';
import {
  requestIdOf,
  type HrRequest,
  type NewHrRequest,
  type RequestStatus,
  type RequestType,
} from '../../shared/model/request.js';
import type { Clock } from '../../shared/ports/clock.js';
import type { RequestRepo } from '../../shared/ports/repos.js';
import type { LocalDate } from '../../shared/time.js';
import { bool, fromIso, iso } from './codec.js';
import { transaction } from './db.js';

interface Row {
  request_id: string;
  type: string;
  personnel_id: string;
  work_date: string;
  shift: string | null;
  reason: string;
  note: string | null;
  pre_notified: number;
  status: string;
  approver: string | null;
  decided_by: string | null;
  decided_at: string | null;
  submit_deadline: string | null;
  ot_start: string | null;
  ot_end: string | null;
  created_at: string;
}

function toRequest(r: Row): HrRequest {
  return {
    requestId: r.request_id,
    type: r.type as RequestType,
    personnelId: r.personnel_id,
    workDate: r.work_date as LocalDate,
    shift: r.shift as ShiftName | null,
    reason: r.reason,
    note: r.note,
    preNotified: r.pre_notified === 1,
    status: r.status as RequestStatus,
    approver: r.approver,
    decidedBy: r.decided_by,
    decidedAt: fromIso(r.decided_at),
    submitDeadline: fromIso(r.submit_deadline),
    otStart: fromIso(r.ot_start),
    otEnd: fromIso(r.ot_end),
    createdAt: fromIso(r.created_at)!,
  };
}

export class SqliteRequestRepo implements RequestRepo {
  private readonly queue = new KeyedQueue();

  constructor(
    private readonly db: DatabaseSync,
    private readonly clock: Clock,
  ) {}

  create(req: NewHrRequest): Promise<HrRequest> {
    const requestId = requestIdOf(req.type, req.workDate, req.personnelId, req.shift);
    return this.queue.run(requestId, () =>
      Promise.resolve().then(() =>
        transaction(this.db, () => {
          const existing = this.read(requestId);
          if (!existing) {
            this.write({ ...req, requestId, createdAt: this.clock.now() });
          } else if (existing.type === 'OT' && existing.status === 'Từ chối') {
            this.write({
              ...req,
              requestId,
              createdAt: existing.createdAt,
              status: 'Chờ duyệt',
              decidedBy: null,
              decidedAt: null,
            });
          } else {
            return existing;
          }
          return this.read(requestId)!;
        }),
      ),
    );
  }

  get(requestId: string): Promise<HrRequest | null> {
    return Promise.resolve(this.read(requestId));
  }

  listInRange(from: LocalDate, to: LocalDate): Promise<HrRequest[]> {
    const rows = this.db
      .prepare('SELECT * FROM requests WHERE work_date BETWEEN ? AND ? ORDER BY work_date, request_id')
      .all(from, to) as unknown as Row[];
    return Promise.resolve(rows.map(toRequest));
  }

  mutate(requestId: string, fn: (current: HrRequest) => HrRequest): Promise<HrRequest> {
    return this.queue.run(requestId, () =>
      Promise.resolve().then(() =>
        transaction(this.db, () => {
          const current = this.read(requestId);
          if (!current) throw new Error(`Không có đơn ${requestId}`);
          const next = fn(current);
          if (next.requestId !== requestId) {
            throw new Error(`mutate(${requestId}) trả về đơn ${next.requestId}`);
          }
          this.write(next);
          return this.read(requestId)!;
        }),
      ),
    );
  }

  private read(requestId: string): HrRequest | null {
    const row = this.db.prepare('SELECT * FROM requests WHERE request_id = ?').get(requestId) as Row | undefined;
    return row ? toRequest(row) : null;
  }

  private write(r: HrRequest): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO requests (request_id, type, personnel_id, work_date, shift, reason, note,
           pre_notified, status, approver, decided_by, decided_at, submit_deadline, ot_start, ot_end, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        r.requestId,
        r.type,
        r.personnelId,
        r.workDate,
        r.shift,
        r.reason,
        r.note,
        bool(r.preNotified),
        r.status,
        r.approver,
        r.decidedBy,
        iso(r.decidedAt),
        iso(r.submitDeadline),
        iso(r.otStart),
        iso(r.otEnd),
        iso(r.createdAt),
      );
  }
}
