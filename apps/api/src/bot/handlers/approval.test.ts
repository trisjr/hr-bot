import { describe, expect, test } from 'vitest';
import type { AttendanceRecord } from '../../shared/model/attendance.js';
import type { NewHrRequest } from '../../shared/model/request.js';
import type { GraceCheckInput, LogworkStatusInput } from '../../shared/ports/attendance-rules.js';
import type { AttendanceRepo } from '../../shared/ports/repos.js';
import { parseLocalDate, type LocalDate } from '../../shared/time.js';
import type { ActionData } from '../action-data.js';
import { D, makeTestDeps, messageOf, newRequest, OWNER_EMAIL, recordOf, seedRecord, vn, type TestDeps } from '../testing/fixtures.js';
import { expectView } from '../testing/views.js';
import { handleDecision } from './approval.js';

type Decide = Extract<ActionData, { verb: 'decide' }>;
const NOW = vn('2026-12-08', '09:00');
const at = (t: string) => vn('2026-12-07', t);

async function setup(patch: Partial<NewHrRequest> = {}, now = NOW) {
  const t = makeTestDeps(now);
  const request = await t.repos.requests.create(
    newRequest({ type: 'MISSING_PUNCH', personnelId: 'TNM001', shift: 'Chiều', approver: 'TNM010', reason: 'Quên bấm', ...patch }),
  );
  return { t, requestId: request.requestId };
}

function decide(t: TestDeps, actorId: string, requestId: string, patch: Partial<Decide> = {}) {
  return handleDecision(t.deps, t.employee(actorId), {
    verb: 'decide',
    requestId,
    decision: 'approve',
    note: '',
    from: 'approval',
    version: 0,
    ...patch,
  });
}

/** Bấm quyết đơn từ màn duyệt và lấy view duyệt trả về. */
async function decideView(t: TestDeps, actorId: string, requestId: string, patch: Partial<Decide> = {}) {
  return expectView(await decide(t, actorId, requestId, patch), 'approval').view;
}

const allLogs = (t: TestDeps) => t.repos.logs.listInRange(parseLocalDate('2026-12-01'), parseLocalDate('2026-12-31'));
/** Log đổi mốc; bỏ dòng log trạng thái mà mỗi lượt quyết đơn ghi thêm. */
const logs = async (t: TestDeps) => (await allLogs(t)).filter((l) => l.field !== 'Status');

/** Lần `mutate` đầu tiên ném lỗi, các lần sau chạy bình thường. */
class FailOnceAttendanceRepo implements AttendanceRepo {
  private failed = false;
  constructor(private readonly inner: AttendanceRepo) {}
  get(id: string) {
    return this.inner.get(id);
  }
  listInRange(from: LocalDate, to: LocalDate) {
    return this.inner.listInRange(from, to);
  }
  mutate(id: string, fn: (c: AttendanceRecord | null) => AttendanceRecord) {
    if (!this.failed) {
      this.failed = true;
      return Promise.reject(new Error('SharePoint 503'));
    }
    return this.inner.mutate(id, fn);
  }
}

describe('duyệt MISSING_PUNCH', () => {
  test('duyệt MISSING_PUNCH thiếu 1 mốc: 1 dòng', async () => {
    const { t, requestId } = await setup();
    await seedRecord(t, 'TNM001', { inAfternoon: at('13:30') });
    const v = await decideView(t, 'TNM020', requestId);
    const r = await recordOf(t, 'TNM001');
    expect(r?.outAfternoon).toEqual(at('17:30'));
    expect(r?.sourceAudit).toContain('Giải trình duyệt');
    const rows = await logs(t);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      field: 'OutAfternoon',
      oldValue: null,
      newValue: at('17:30').toISOString(),
      source: 'Giải trình duyệt',
      actor: 'TNM020',
      subject: 'TNM001',
      reason: 'Quên bấm',
    });
    expect(await t.repos.requests.get(requestId)).toMatchObject({ status: 'Đã duyệt', decidedBy: 'TNM020', decidedAt: NOW });
    expect(v.state).toEqual({ kind: 'decided', status: 'Đã duyệt', decidedByName: 'Hoàng Admin 1', decidedAt: NOW, retry: false, canReopen: false });
  });

  test('duyệt MISSING_PUNCH thiếu 2 mốc: 2 dòng', async () => {
    const { t, requestId } = await setup({ shift: 'Sáng' });
    await decide(t, 'TNM020', requestId);
    const r = await recordOf(t, 'TNM001');
    expect(r).toMatchObject({ inMorning: at('08:00'), outMorning: at('12:00') });
    expect((await logs(t)).map((l) => l.field).sort()).toEqual(['InMorning', 'OutMorning']);
  });

  test('từ chối MISSING_PUNCH: không đổi mốc, chỉ log trạng thái, gọi computeDay', async () => {
    const { t, requestId } = await setup();
    await seedRecord(t, 'TNM001', { inAfternoon: at('13:30') });
    await decide(t, 'TNM020', requestId, { decision: 'reject', note: 'không hợp lệ' });
    expect((await recordOf(t, 'TNM001'))?.outAfternoon).toBeNull();
    expect(await logs(t)).toEqual([]);
    expect(await allLogs(t)).toMatchObject([
      { source: 'Admin xử lý', recordId: requestId, field: 'Status', oldValue: 'Chờ duyệt', newValue: 'Từ chối', reason: 'không hợp lệ' },
    ]);
    expect(t.rules.callsOf('computeDay')).toHaveLength(1);
    const req = await t.repos.requests.get(requestId);
    expect(req).toMatchObject({ status: 'Từ chối', decidedBy: 'TNM020' });
    expect(req?.note).toContain('không hợp lệ');
  });

  test('từ chối khi chưa có bản ghi: không tạo bản ghi', async () => {
    const { t, requestId } = await setup();
    await decide(t, 'TNM020', requestId, { decision: 'reject' });
    expect(await recordOf(t, 'TNM001')).toBeNull();
  });

  test('duyệt MISSING_PUNCH mà ghi bản ghi lỗi: đơn Đã duyệt, cảnh báo Admin; bấm lại thì điền mốc, 1 dòng log', async () => {
    const { t, requestId } = await setup();
    await seedRecord(t, 'TNM001', { inAfternoon: at('13:30') });
    t.deps.attendance = new FailOnceAttendanceRepo(t.repos.attendance);
    const first = await decideView(t, 'TNM020', requestId);
    expect((await t.repos.requests.get(requestId))?.status).toBe('Đã duyệt');
    expect(t.cards.sent.map((s) => [s.target, s.intent.kind])).toEqual([
      [{ kind: 'person', personnelId: 'TNM020' }, 'ADMIN_ALERT'],
      [{ kind: 'person', personnelId: 'TNM021' }, 'ADMIN_ALERT'],
      [{ kind: 'email', email: OWNER_EMAIL }, 'ADMIN_ALERT'],
    ]);
    expect(first.state).toMatchObject({ kind: 'decided', retry: true });

    const second = await decideView(t, 'TNM020', requestId);
    expect((await recordOf(t, 'TNM001'))?.outAfternoon).toEqual(at('17:30'));
    expect(await logs(t)).toHaveLength(1);
    expect(second.state).toMatchObject({ kind: 'decided', retry: false });

    await decide(t, 'TNM020', requestId);
    expect(await logs(t)).toHaveLength(1);
  });

  test('đơn cũ giao cho Head: Admin quyết, DecidedBy là Admin, Approver giữ TNM010', async () => {
    const { t, requestId } = await setup();
    await decide(t, 'TNM021', requestId);
    expect(await t.repos.requests.get(requestId)).toMatchObject({ approver: 'TNM010', decidedBy: 'TNM021', status: 'Đã duyệt' });
    expect((await logs(t))[0]?.actor).toBe('TNM021');
  });

  test('Member bấm duyệt: forbidden, không ghi', async () => {
    const { t, requestId } = await setup();
    expect(messageOf(await decide(t, 'TNM002', requestId))).toContain('do not have permission');
    expect((await t.repos.requests.get(requestId))?.status).toBe('Chờ duyệt');
    expect(await recordOf(t, 'TNM001')).toBeNull();
  });

  test('người nộp tự duyệt: forbidden', async () => {
    const { t, requestId } = await setup({ personnelId: 'TNM020', approver: 'TNM030' });
    expect(messageOf(await decide(t, 'TNM020', requestId))).toContain('do not have permission');
    expect((await t.repos.requests.get(requestId))?.status).toBe('Chờ duyệt');
  });

  test('đơn đã quyết: Admin kia bấm thì nhận "Already decided by …", đơn giữ nguyên', async () => {
    const { t, requestId } = await setup();
    await decide(t, 'TNM020', requestId, { decision: 'reject' });
    expect(messageOf(await decide(t, 'TNM021', requestId, { version: 1 }))).toBe('Already decided by Hoàng Admin 1 at 09:00 (Rejected).');
    expect(await t.repos.requests.get(requestId)).toMatchObject({ status: 'Từ chối', decidedBy: 'TNM020', version: 1 });
  });

  test('2 Admin bấm Duyệt cùng lúc: đơn quyết 1 lần, mốc điền 1 lần, log không trùng; người sau nhận "Already decided"', async () => {
    const { t, requestId } = await setup();
    await seedRecord(t, 'TNM001', { inAfternoon: at('13:30') });
    const results = await Promise.all([decide(t, 'TNM020', requestId), decide(t, 'TNM021', requestId)]);
    const req = await t.repos.requests.get(requestId);
    expect(['TNM020', 'TNM021']).toContain(req?.decidedBy);
    expect(await logs(t)).toHaveLength(1);
    expect((await allLogs(t)).filter((l) => l.field === 'Status')).toHaveLength(1);
    const name = req?.decidedBy === 'TNM020' ? 'Hoàng Admin 1' : 'Bùi Admin 2';
    const views = results.filter((r) => r.kind === 'view').map((r) => expectView(r, 'approval').view);
    expect(views).toHaveLength(1);
    expect(views[0]!.state).toMatchObject({ kind: 'decided', status: 'Đã duyệt', decidedByName: name });
    expect(results.filter((r) => r.kind === 'message').map(messageOf)).toEqual([`Already decided by ${name} at 09:00 (Accepted).`]);
  });

  test('duyệt từ thẻ báo cáo: trả message, đơn đã duyệt', async () => {
    const { t, requestId } = await setup();
    const result = await decide(t, 'TNM020', requestId, { from: 'report' });
    expect(result.kind).toBe('message');
    expect(result.kind === 'message' && result.text).toContain('Accepted');
    expect((await t.repos.requests.get(requestId))?.status).toBe('Đã duyệt');
  });

  test('duyệt MISSING_PUNCH ca Out sớm hơn In: ghi đè cả 2 mốc về giờ chuẩn, 2 dòng log, bấm lại không lặp', async () => {
    const { t, requestId } = await setup();
    await seedRecord(t, 'TNM001', { inAfternoon: at('14:30'), outAfternoon: at('14:00') });
    await decide(t, 'TNM020', requestId);
    const r = await recordOf(t, 'TNM001');
    expect(r).toMatchObject({ inAfternoon: at('13:30'), outAfternoon: at('17:30') });
    expect(r?.sourceAudit).toContain('Giải trình duyệt');
    const rows = (await logs(t)).sort((a, b) => a.field.localeCompare(b.field));
    expect(rows).toMatchObject([
      { field: 'InAfternoon', oldValue: at('14:30').toISOString(), newValue: at('13:30').toISOString(), source: 'Giải trình duyệt' },
      { field: 'OutAfternoon', oldValue: at('14:00').toISOString(), newValue: at('17:30').toISOString(), source: 'Giải trình duyệt' },
    ]);

    await decide(t, 'TNM020', requestId);
    expect(await logs(t)).toHaveLength(2);
  });

  test('duyệt MISSING_PUNCH ca Out sớm hơn In bị lỗi ghi: bấm lại sửa được cả 2 mốc, đúng 2 dòng log', async () => {
    const { t, requestId } = await setup();
    await seedRecord(t, 'TNM001', { inAfternoon: at('14:30'), outAfternoon: at('14:00') });
    t.deps.attendance = new FailOnceAttendanceRepo(t.repos.attendance);
    const first = await decideView(t, 'TNM020', requestId);
    expect(first.state).toMatchObject({ kind: 'decided', retry: true });

    const second = await decideView(t, 'TNM020', requestId);
    expect(second.state).toMatchObject({ kind: 'decided', retry: false });
    expect(await recordOf(t, 'TNM001')).toMatchObject({ inAfternoon: at('13:30'), outAfternoon: at('17:30') });
    expect(await logs(t)).toHaveLength(2);
  });
});

describe('duyệt NO_LOGWORK', () => {
  test('duyệt NO_LOGWORK: LogworkStatus lấy từ logworkStatusOf, requests truyền vào có đơn Đã duyệt', async () => {
    const { t, requestId } = await setup({ type: 'NO_LOGWORK', shift: null });
    await seedRecord(t, 'TNM001', { logworkStatus: 'Không' });
    t.rules.logworkStatus = 'Đã giải trình';
    await decide(t, 'TNM020', requestId);
    expect((await recordOf(t, 'TNM001'))?.logworkStatus).toBe('Đã giải trình');
    const input = t.rules.callsOf('logworkStatusOf')[0] as LogworkStatusInput;
    expect(input.daily).toBeNull();
    expect(input.requests.find((r) => r.requestId === requestId)?.status).toBe('Đã duyệt');
  });

  test('từ chối NO_LOGWORK: không đổi LogworkStatus', async () => {
    const { t, requestId } = await setup({ type: 'NO_LOGWORK', shift: null });
    await seedRecord(t, 'TNM001', { logworkStatus: 'Không' });
    t.rules.logworkStatus = 'Lỗi đọc';
    await decide(t, 'TNM020', requestId, { decision: 'reject' });
    expect((await recordOf(t, 'TNM001'))?.logworkStatus).toBe('Không');
    expect(t.rules.callsOf('logworkStatusOf')).toEqual([]);
  });
});

describe('duyệt LATE_GRACE', () => {
  const grace = { type: 'LATE_GRACE' as const, shift: 'Sáng' as const, approver: 'TNM020' };

  test('duyệt LATE_GRACE: isGraceEligible nhận lateMinutes 1 và excludeRequestId là đơn đang duyệt', async () => {
    const { t, requestId } = await setup(grace);
    await decide(t, 'TNM020', requestId);
    const input = t.rules.callsOf('isGraceEligible')[0] as GraceCheckInput;
    expect(input).toMatchObject({ workDate: D, lateMinutes: 1, hasReason: true, excludeRequestId: requestId });
    expect(input.weekRequests.map((r) => r.requestId)).toContain(requestId);
    expect((await t.repos.requests.get(requestId))?.status).toBe('Đã duyệt');
  });

  test('duyệt LATE_GRACE khi tuần đã dùng: chặn, đơn vẫn Chờ duyệt', async () => {
    const { t, requestId } = await setup(grace);
    t.rules.graceEligible = () => false;
    const v = await decideView(t, 'TNM020', requestId);
    expect((await t.repos.requests.get(requestId))?.status).toBe('Chờ duyệt');
    expect(v.state).toEqual({ kind: 'pending', approveBlocked: 'WEEK_USED', heldBy: null });
  });

  test('Accept từ bản cũ khi tuần đã dùng: báo đã có người xử lý, không báo hết ân hạn', async () => {
    const { t, requestId } = await setup(grace);
    await decide(t, 'TNM020', requestId, { decision: 'pending' });
    t.rules.graceEligible = () => false;
    const text = messageOf(await decide(t, 'TNM021', requestId, { version: 0 }));
    expect(text).toMatch(/^Already decided by Hoàng Admin 1 at \d\d:\d\d \(Pending\)\.$/);
  });

  test('từ chối LATE_GRACE trong tình huống đó vẫn được', async () => {
    const { t, requestId } = await setup(grace);
    t.rules.graceEligible = () => false;
    await decide(t, 'TNM020', requestId, { decision: 'reject' });
    expect((await t.repos.requests.get(requestId))?.status).toBe('Từ chối');
  });
});
