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
import { upsertSql, type Database, type Queryable } from './db.js';

interface Row {
  request_id: string;
  type: string;
  personnel_id: string;
  work_date: string;
  shift: string | null;
  reason: string;
  note: string | null;
  pre_notified: boolean;
  status: string;
  approver: string | null;
  decided_by: string | null;
  decided_at: Date | null;
  submit_deadline: Date | null;
  ot_start: Date | null;
  ot_end: Date | null;
  created_at: Date;
}

const UPSERT = upsertSql('requests', 'request_id', [
  'request_id', 'type', 'personnel_id', 'work_date', 'shift', 'reason', 'note', 'pre_notified', 'status',
  'approver', 'decided_by', 'decided_at', 'submit_deadline', 'ot_start', 'ot_end', 'created_at',
]);

function toRequest(r: Row): HrRequest {
  return {
    requestId: r.request_id,
    type: r.type as RequestType,
    personnelId: r.personnel_id,
    workDate: r.work_date as LocalDate,
    shift: r.shift as ShiftName | null,
    reason: r.reason,
    note: r.note,
    preNotified: r.pre_notified,
    status: r.status as RequestStatus,
    approver: r.approver,
    decidedBy: r.decided_by,
    decidedAt: r.decided_at,
    submitDeadline: r.submit_deadline,
    otStart: r.ot_start,
    otEnd: r.ot_end,
    createdAt: r.created_at,
  };
}

async function read(q: Queryable, requestId: string, lock = ''): Promise<HrRequest | null> {
  const { rows } = await q.query<Row>(`SELECT * FROM requests WHERE request_id = $1${lock}`, [requestId]);
  return rows[0] ? toRequest(rows[0]) : null;
}

async function write(q: Queryable, r: HrRequest): Promise<void> {
  await q.query(UPSERT, [
    r.requestId,
    r.type,
    r.personnelId,
    r.workDate,
    r.shift,
    r.reason,
    r.note,
    r.preNotified,
    r.status,
    r.approver,
    r.decidedBy,
    r.decidedAt,
    r.submitDeadline,
    r.otStart,
    r.otEnd,
    r.createdAt,
  ]);
}

export class PgRequestRepo implements RequestRepo {
  private readonly queue = new KeyedQueue();

  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
  ) {}

  create(req: NewHrRequest): Promise<HrRequest> {
    const requestId = requestIdOf(req.type, req.workDate, req.personnelId, req.shift);
    return this.queue.run(requestId, () =>
      this.db.transaction(async (tx) => {
        const existing = await read(tx, requestId, ' FOR UPDATE');
        if (!existing) {
          await write(tx, { ...req, requestId, createdAt: this.clock.now() });
        } else if (existing.type === 'OT' && existing.status === 'Từ chối') {
          await write(tx, {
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
        return (await read(tx, requestId))!;
      }),
    );
  }

  get(requestId: string): Promise<HrRequest | null> {
    return read(this.db, requestId);
  }

  async listInRange(from: LocalDate, to: LocalDate): Promise<HrRequest[]> {
    const { rows } = await this.db.query<Row>(
      'SELECT * FROM requests WHERE work_date BETWEEN $1 AND $2 ORDER BY work_date, request_id COLLATE "C"',
      [from, to],
    );
    return rows.map(toRequest);
  }

  mutate(requestId: string, fn: (current: HrRequest) => HrRequest): Promise<HrRequest> {
    return this.queue.run(requestId, () =>
      this.db.transaction(async (tx) => {
        const current = await read(tx, requestId, ' FOR UPDATE');
        if (!current) throw new Error(`Không có đơn ${requestId}`);
        const next = fn(current);
        if (next.requestId !== requestId) {
          throw new Error(`mutate(${requestId}) trả về đơn ${next.requestId}`);
        }
        await write(tx, next);
        return (await read(tx, requestId))!;
      }),
    );
  }
}
