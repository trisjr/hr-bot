import { expect, test } from 'vitest';
import type { AdjustmentLog } from '../../shared/model/adjustment-log.js';
import { recordIdOf } from '../../shared/model/attendance.js';
import { parseLocalDate as d } from '../../shared/time.js';
import { formatDateTime } from '../../shared/format.js';
import type { ReportInput } from '../input.js';
import { LABELS } from '../labels.js';
import {
  ctxAt,
  makeRecord,
  makeRequest,
  PEOPLE,
  punch,
  SHIFTS,
  world,
} from '../testing/fixtures.js';
import { MATRIX_CTX, MATRIX_DATE, matrixDataset, matrixRules } from '../testing/matrix.js';
import { SHIFT, scriptedDay, scriptedRules } from '../testing/scripted-rules.js';
import { adminDailyData, renderAdminDaily } from './admin.js';

const L = LABELS.adminDaily;
const id = (p: keyof typeof PEOPLE) => PEOPLE[p].personnelId;

function matrixInput(over: Partial<ReportInput> = {}): ReportInput {
  return {
    audience: { role: 'Admin' },
    dataset: matrixDataset(),
    ctx: MATRIX_CTX,
    rules: matrixRules(),
    shifts: SHIFTS,
    ...over,
  };
}

const names = (people: { fullName: string }[]) => people.map((p) => p.fullName);

test('adminDaily: dataset 7 người có đủ 10 nhóm và 2 mục thêm', () => {
  const doc = renderAdminDaily(adminDailyData(matrixInput(), MATRIX_DATE));
  const headings = doc.sections.map((s) => s.heading);
  for (const heading of Object.values(L.headings)) expect(headings).toContain(heading);
  expect(doc.title).toBe(L.title('08/12/2026'));
  expect(doc.sections.length).toBeGreaterThanOrEqual(12);
});

test('adminDaily: activeCount bằng số người AttendanceRequired = Có còn trong hạn', () => {
  const data = adminDailyData(matrixInput(), MATRIX_DATE);
  expect(data.activeCount).toBe(6);
});

test('adminDaily: check-in đếm theo người, người chưa có bản ghi là chưa check-in', () => {
  const full = adminDailyData(matrixInput(), MATRIX_DATE);
  expect(full.checkIn.done).toBe(5);
  expect(full.checkIn.notYet).toEqual([]);

  const dataset = matrixDataset();
  dataset.records = dataset.records.filter((r) => r.personnelId !== id('em'));
  const data = adminDailyData(matrixInput({ dataset }), MATRIX_DATE);
  expect(names(data.checkIn.notYet)).toEqual([PEOPLE.em.fullName]);
  expect(data.checkIn.done).toBe(4);
});

test('adminDaily: người nghỉ cả ngày không nằm trong mẫu số check-in', () => {
  const data = adminDailyData(matrixInput(), MATRIX_DATE);
  expect(names(data.checkIn.notYet)).not.toContain(PEOPLE.giang.fullName);
  expect(data.checkIn.done + data.checkIn.notYet.length).toBe(5);
});

test('adminDaily: check-out: người còn ca đang mở thiếu Out là chưa check-out', () => {
  const data = adminDailyData(matrixInput(), MATRIX_DATE);
  expect(names(data.checkOut.notYet)).toEqual([PEOPLE.dung.fullName]);
  // Nam, Bích, Yến đã check-out. Chương có ca sáng Ro thiếu Out nên không đếm là đã check-out.
  expect(data.checkOut.done).toBe(3);
  expect(data.openShifts).toBe(1);
});

test('adminDaily: đúng giờ 6 trên 8 lượt In', () => {
  const data = adminDailyData(matrixInput(), MATRIX_DATE);
  expect([data.onTime.numerator, data.onTime.denominator]).toEqual([6, 8]);
});

test('adminDaily: đi muộn kèm số phút, cờ báo trước và graced', () => {
  const dataset = matrixDataset();
  dataset.requests.push(
    makeRequest({
      personnelId: id('chi'),
      type: 'LATE_NOTICE',
      shift: 'Sáng',
      status: 'Đã ghi nhận',
      workDate: MATRIX_DATE,
    }),
  );
  const data = adminDailyData(matrixInput({ dataset }), MATRIX_DATE);
  expect(data.late).toEqual([
    { personnelId: id('chi'), fullName: PEOPLE.chi.fullName, shift: 'Sáng', lateMinutes: 20, preNotified: true, graced: false },
    { personnelId: id('em'), fullName: PEOPLE.em.fullName, shift: 'Chiều', lateMinutes: 20, preNotified: false, graced: false },
  ]);
});

test('adminDaily: người nghỉ cả ngày không có bản ghi vẫn vào mục Nghỉ phép', () => {
  const data = adminDailyData(matrixInput(), MATRIX_DATE);
  // Giang nghỉ KL cả ngày và không có `record`; Bích nghỉ P ca sáng.
  expect(data.leaves.map((l) => [l.person.personnelId, l.type, l.half])).toEqual([
    [id('binh'), 'P', 'Sáng'],
    [id('giang'), 'KL', 'Cả ngày'],
  ]);
});

test('adminDaily 18:00: chưa check-out không nằm trong thiếu dữ liệu', () => {
  const data = adminDailyData(matrixInput(), MATRIX_DATE);
  expect(names(data.checkOut.notYet)).toContain(PEOPLE.dung.fullName);
  expect(names(data.missing.map((m) => m.person))).not.toContain(PEOPLE.dung.fullName);
  // Yến thiếu cả In và Out ca sáng đã đóng.
  expect(data.missing).toHaveLength(1);
  expect(data.missing[0]!.person.fullName).toBe(PEOPLE.em.fullName);
  expect(data.missing[0]!.missingPunches).toEqual([
    LABELS.common.punch('In', LABELS.common.morning),
    LABELS.common.punch('Out', LABELS.common.morning),
  ]);
});

test('adminDaily 00:00 hôm sau: cùng người chuyển sang thiếu dữ liệu', () => {
  // Qua 23:59 ca chiều của Khánh đã đóng: từ "đang mở" thành "chờ giải trình".
  const rules = matrixRules((input) =>
    input.employee.personnelId === id('dung') && input.workDate === MATRIX_DATE
      ? scriptedDay(SHIFT.onTime, SHIFT.missing)
      : undefined,
  );
  const data = adminDailyData(
    matrixInput({ rules, ctx: ctxAt('2026-12-08T17:00:00Z') }),
    MATRIX_DATE,
  );
  const dung = data.missing.find((m) => m.person.personnelId === id('dung'));
  expect(dung?.missingPunches).toEqual([LABELS.common.punch('Out', LABELS.common.afternoon)]);
  expect(names(data.checkOut.notYet)).not.toContain(PEOPLE.dung.fullName);
});

test('adminDaily: đơn tạo 17:00Z tính vào ngày kế tiếp', () => {
  const dataset = world();
  dataset.requests = [
    makeRequest({
      personnelId: id('an'),
      type: 'MISSING_PUNCH',
      approver: id('chi'),
      createdAt: new Date('2026-12-07T17:00:00Z'),
    }),
  ];
  const input: ReportInput = {
    audience: { role: 'Admin' },
    dataset,
    ctx: ctxAt('2026-12-08T11:00:00Z'),
    rules: scriptedRules(),
    shifts: SHIFTS,
  };
  expect(adminDailyData(input, d('2026-12-08')).audit).toEqual({ sent: 1, pending: 1, approved: 0, rejected: 0 });
  expect(adminDailyData(input, d('2026-12-07')).audit.sent).toBe(0);
});

test('adminDaily: giải trình tách theo trạng thái và bỏ đơn OT, LATE_NOTICE', () => {
  const dataset = world();
  const created = new Date('2026-12-08T03:00:00Z');
  const base = { createdAt: created, personnelId: id('an'), approver: id('chi') };
  dataset.requests = [
    makeRequest({ ...base, type: 'LATE_GRACE', status: 'Đã duyệt' }),
    makeRequest({ ...base, type: 'MISSING_PUNCH', status: 'Từ chối' }),
    makeRequest({ ...base, type: 'NO_LOGWORK', shift: null }),
    makeRequest({ ...base, type: 'OT', shift: null }),
    makeRequest({ ...base, type: 'LATE_NOTICE', status: 'Đã ghi nhận' }),
  ];
  const data = adminDailyData(
    { audience: { role: 'Admin' }, dataset, ctx: ctxAt('2026-12-08T11:00:00Z'), rules: scriptedRules(), shifts: SHIFTS },
    d('2026-12-08'),
  );
  expect(data.audit).toEqual({ sent: 3, pending: 1, approved: 1, rejected: 1 });
});

test('adminDaily: chấm hộ đếm theo recordId, không theo dòng log', () => {
  const dataset = world();
  const recordId = recordIdOf(d('2026-12-08'), id('an'));
  const log = (over: Partial<AdjustmentLog>): AdjustmentLog => ({
    id: 'LOG',
    at: new Date('2026-12-08T04:00:00Z'),
    actor: id('giang'),
    subject: id('an'),
    source: 'ADMIN_PROXY',
    recordId,
    field: 'InMorning',
    oldValue: null,
    newValue: '08:00',
    reason: 'Họp khách hàng',
    ...over,
  });
  dataset.logs = [
    log({ id: 'a', field: 'InMorning' }),
    log({ id: 'b', field: 'OutMorning' }),
    log({ id: 'c', field: 'InAfternoon' }),
    log({ id: 'd', source: 'Tự điền', recordId: recordIdOf(d('2026-12-08'), id('binh')) }),
    // Ngày khác (giờ VN): 2026-12-07T17:00Z là 08/12 nên tính; 2026-12-08T17:00Z là 09/12 nên không.
    log({ id: 'e', recordId: recordIdOf(d('2026-12-08'), id('chi')), at: new Date('2026-12-08T17:00:00Z') }),
    log({ id: 'f', recordId: recordIdOf(d('2026-12-08'), id('dung')), at: new Date('2026-12-07T17:00:00Z') }),
  ];
  const data = adminDailyData(
    { audience: { role: 'Admin' }, dataset, ctx: ctxAt('2026-12-08T11:00:00Z'), rules: scriptedRules(), shifts: SHIFTS },
    d('2026-12-08'),
  );
  expect(data.exceptions.proxyCases).toBe(2);
  expect(data.exceptions.autoFillCases).toBe(1);
});

test('adminDaily: điều chỉnh công đếm log Giải trình duyệt theo recordId, tách khỏi chấm hộ và tự điền', () => {
  const dataset = world();
  const log = (over: Partial<AdjustmentLog>): AdjustmentLog => ({
    id: 'LOG',
    at: new Date('2026-12-08T04:00:00Z'),
    actor: id('chi'),
    subject: id('an'),
    source: 'Giải trình duyệt',
    recordId: recordIdOf(d('2026-12-08'), id('an')),
    field: 'InMorning',
    oldValue: null,
    newValue: '08:00',
    reason: 'Quên bấm',
    ...over,
  });
  dataset.logs = [
    // Một ca được duyệt đổi 2 mốc: 2 dòng log, 1 trường hợp.
    log({ id: 'a', field: 'InMorning' }),
    log({ id: 'b', field: 'OutMorning' }),
    log({ id: 'c', recordId: recordIdOf(d('2026-12-08'), id('binh')), subject: id('binh') }),
    log({ id: 'd', source: 'ADMIN_PROXY', recordId: recordIdOf(d('2026-12-08'), id('chi')) }),
    log({ id: 'e', source: 'Tự điền', actor: 'BOT', recordId: recordIdOf(d('2026-12-08'), id('dung')) }),
    // 2026-12-08T17:00Z là 09/12 giờ VN nên không tính vào ngày 08/12.
    log({ id: 'f', recordId: recordIdOf(d('2026-12-08'), id('em')), at: new Date('2026-12-08T17:00:00Z') }),
  ];
  const data = adminDailyData(
    { audience: { role: 'Admin' }, dataset, ctx: ctxAt('2026-12-08T11:00:00Z'), rules: scriptedRules(), shifts: SHIFTS },
    d('2026-12-08'),
  );
  expect(data.exceptions).toMatchObject({ proxyCases: 1, adjustCases: 2, autoFillCases: 1 });

  const section = renderAdminDaily(data).sections.find((s) => s.heading === L.headings.exceptions);
  if (section?.kind !== 'metrics') throw new Error('Thiếu mục ngoại lệ');
  expect(section.items.find((i) => i.label === L.metric.adjust)?.value).toBe('2');
});

test('adminDaily: đơn không có người duyệt vào danh sách chờ và Cần xử lý ngay của Admin', () => {
  const dataset = matrixDataset();
  dataset.requests.push(
    // Unit không có đúng 1 Head: đơn do Admin duyệt nhưng `Approver` để trống (design 9).
    makeRequest({
      personnelId: id('binh'),
      type: 'NO_LOGWORK',
      shift: null,
      approver: null,
      createdAt: new Date('2026-12-08T05:30:00Z'),
    }),
    // `Approver` trỏ tới PersonnelID không còn trong HR_Employees.
    makeRequest({
      personnelId: id('an'),
      type: 'MISSING_PUNCH',
      shift: 'Chiều',
      approver: 'TNM999',
      createdAt: new Date('2026-12-08T05:40:00Z'),
    }),
  );
  const data = adminDailyData(matrixInput({ dataset }), MATRIX_DATE);
  const orphans = data.pending.filter((p) => p.approverRole === null);
  expect(orphans.map((p) => p.requesterName).sort()).toEqual([PEOPLE.an.fullName, PEOPLE.binh.fullName].sort());
  expect(data.pending).toHaveLength(5);
  expect(data.actionItems).toContain(L.actionPending(PEOPLE.binh.fullName, LABELS.common.requestType.NO_LOGWORK));

  const section = renderAdminDaily(data).sections.find((s) => s.heading === L.headings.pending);
  if (section?.kind !== 'list') throw new Error('Thiếu mục đơn chờ');
  const ids = section.items.map((i) => i.approvalRequestId);
  for (const p of orphans) expect(ids).toContain(p.request.requestId);
});

test('adminDaily: hạn giải trình Thứ 6 là 10:00 Thứ 2', () => {
  const friday = d('2026-12-11');
  const rules = scriptedRules((input) =>
    input.employee.personnelId === id('an') && input.workDate === friday
      ? scriptedDay(SHIFT.missing, SHIFT.onTime)
      : undefined,
  );
  const dataset = world();
  dataset.records = [makeRecord(id('an'), friday, { inAfternoon: punch(friday, '13:30'), outAfternoon: punch(friday, '17:30') })];
  const data = adminDailyData(
    { audience: { role: 'Admin' }, dataset, ctx: ctxAt('2026-12-11T11:00:00Z'), rules, shifts: SHIFTS },
    friday,
  );
  const deadline = new Date('2026-12-14T03:00:00Z');
  expect(formatDateTime(deadline)).toBe('14/12/2026 10:00');
  expect(data.actionItems).toContain(
    L.actionMissing(PEOPLE.an.fullName, [
      LABELS.common.punch('In', LABELS.common.morning),
      LABELS.common.punch('Out', LABELS.common.morning),
    ], formatDateTime(deadline)),
  );
});

test('adminDaily: đơn chờ Head có approvalRequestId và đơn chờ CEO không có trong danh sách', () => {
  const data = adminDailyData(matrixInput(), MATRIX_DATE);
  expect(data.pending).toHaveLength(3);
  const doc = renderAdminDaily(data);
  const section = doc.sections.find((s) => s.heading === L.headings.pending);
  expect(section?.kind).toBe('list');
  if (section?.kind !== 'list') return;
  expect(section.items.map((i) => i.approvalRequestId).sort()).toEqual(
    data.pending.map((p) => p.request.requestId).sort(),
  );
  expect(data.pending.some((p) => p.request.type === 'OT')).toBe(false);
  // Chỉ đơn chờ Admin vào "Cần xử lý ngay" dưới dạng đơn chờ.
  expect(data.actionItems).toContain(
    L.actionPending(PEOPLE.em.fullName, LABELS.common.requestType.LATE_GRACE),
  );
});

test('adminDaily: mục Thông báo gửi lỗi liệt kê thông báo Lỗi và Chờ gửi quá 15 phút, không còn mục Chưa cài bot', () => {
  const dataset = matrixDataset();
  const base = { workDate: MATRIX_DATE, card: {}, updatedAt: MATRIX_CTX.now };
  dataset.notifications.push(
    { ...base, key: 'k1', recipient: 'an@example.test', kind: 'CHECK_IN', status: 'Lỗi', error: 'Teams 502', createdAt: MATRIX_CTX.now },
    { ...base, key: 'k2', recipient: 'binh@example.test', kind: 'EXPLANATION', status: 'Chờ gửi', error: null, createdAt: new Date('2026-12-08T10:45:00Z') },
    { ...base, key: 'k3', recipient: 'chi@example.test', kind: 'CHECK_OUT', status: 'Chờ gửi', error: null, createdAt: new Date('2026-12-08T10:46:00Z') },
    { ...base, key: 'k4', recipient: 'dung@example.test', kind: 'CHECK_OUT', status: 'Đã gửi', error: null, createdAt: new Date('2026-12-08T01:00:00Z') },
  );
  const doc = renderAdminDaily(adminDailyData(matrixInput({ dataset }), MATRIX_DATE));
  const section = doc.sections.find((s) => s.heading === 'Failed Notifications');
  expect(section?.kind === 'list' && section.items.map((i) => i.text)).toEqual([
    'an@example.test: Check-in (Teams 502)',
    'binh@example.test: Explanation (not sent after 15 minutes)',
  ]);
  expect(doc.sections.map((s) => s.heading)).not.toContain('Chưa cài bot');
});

test('adminDaily: mục Failed Notifications trống thì hiện "All notifications sent"', () => {
  const doc = renderAdminDaily(adminDailyData(matrixInput(), MATRIX_DATE));
  const section = doc.sections.find((s) => s.heading === 'Failed Notifications');
  expect(section).toMatchObject({ kind: 'list', emptyText: 'All notifications sent', items: [] });
});

test('adminDaily: lỗi dữ liệu có trong báo cáo', () => {
  const dataset = matrixDataset();
  dataset.records.push(
    makeRecord(id('giang'), '2026-12-08', { outMorning: punch('2026-12-08', '12:00') }),
  );
  const data = adminDailyData(matrixInput({ dataset }), MATRIX_DATE);
  expect(data.dataErrors.map((e) => e.kind)).toContain('PUNCH_ORDER');
  expect(data.exceptions.dataErrors).toBe(data.dataErrors.length);
  expect(data.actionItems).toEqual(expect.arrayContaining(data.dataErrors.map((e) => e.text)));
});
