// Đo rủi ro ở plan P2 mục 3 ("Kích thước nhật ký thẻ"): `CardIntent.REPORT` mang cả `document` vào `Payload`
// của `HR_Bot_State`, giới hạn `PAYLOAD_MAX_CHARS`. Chỉ đo và ghi số liệu; vượt giới hạn thì báo lead, không sửa ở đây.
import { expect, test } from 'vitest';
import { SHIFTS } from '../bot/testing/fixtures.js';
import { encodeJson, PAYLOAD_MAX_CHARS } from '../data/codecs.js';
import { attendanceRules } from '../domain/index.js';
import { createReportBuilder, dailyWindow, weeklyWindow } from '../reports/index.js';
import { makeEmployee, makeRecord, makeRequest, punch } from '../reports/testing/fixtures.js';
import type { AttendanceRecord } from '../shared/model/attendance.js';
import type { Employee } from '../shared/model/employee.js';
import type { HrRequest, RequestType } from '../shared/model/request.js';
import type { ShiftName } from '../shared/model/attendance.js';
import type { CardIntent, CardTarget } from '../shared/ports/card-sender.js';
import type { ReportDataset } from '../shared/ports/reports.js';
import { addDays, isoWeekOf, parseLocalDate, type LocalDate } from '../shared/time.js';

const GO_LIVE = parseLocalDate('2026-11-02');
const FRIDAY = parseLocalDate('2026-12-11');
const UNITS = ['Mountain', 'Ocean', 'Pixel', 'Moon Nomad'];
const REQUEST_KINDS: [RequestType, ShiftName | null][] = [
  ['LATE_GRACE', 'Sáng'],
  ['MISSING_PUNCH', 'Sáng'],
  ['NO_LOGWORK', null],
  ['LATE_GRACE', 'Chiều'],
  ['MISSING_PUNCH', 'Chiều'],
];

/** 25 người, họ tên dài: 4 Unit × (1 Head + 4 Member), 3 Member không Unit, 1 Admin, 1 CEO. */
function people(): Employee[] {
  const out: Employee[] = [];
  const id = () => `TNM${String(out.length + 1).padStart(3, '0')}`;
  for (const unit of UNITS) {
    out.push(makeEmployee({ personnelId: id(), fullName: `Nguyễn Hoàng Phương Thảo Head ${unit}`, unit, role: 'Head' }));
    for (let i = 0; i < 4; i++) {
      out.push(makeEmployee({ personnelId: id(), fullName: `Trần Lê Bảo Ngọc Thanh Hương ${unit} ${i}`, unit }));
    }
  }
  for (let i = 0; i < 3; i++) out.push(makeEmployee({ personnelId: id(), fullName: `Phạm Đặng Quốc Khánh Minh ${i}`, unit: null }));
  out.push(makeEmployee({ personnelId: id(), fullName: 'Hoàng Thị Thu Trang Quản Trị', unit: null, role: 'Admin' }));
  out.push(makeEmployee({ personnelId: id(), fullName: 'Võ Đình Trọng Nghĩa Giám Đốc', unit: null, role: 'CEO', attendanceRequired: false }));
  return out;
}

const workingDays = (from: LocalDate, to: LocalDate) => {
  const out: LocalDate[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) if (attendanceRules.isWorkingDay(d, [])) out.push(d);
  return out;
};

/** Ngày xấu: muộn cả hai ca, thiếu Out sáng hoặc chiều, Out sớm hơn In ở một số người. */
function badRecord(e: Employee, date: LocalDate, i: number): AttendanceRecord {
  const r = makeRecord(e.personnelId, date, {
    fullName: e.fullName,
    unit: e.unit,
    inMorning: punch(date, '08:29'),
    outMorning: i % 2 === 0 ? null : punch(date, '11:10'),
    inAfternoon: punch(date, '13:59'),
    outAfternoon: i % 3 === 0 ? punch(date, '13:00') : null,
    logworkStatus: 'Không',
    sourceAudit: ['Tự bấm Teams', 'ADMIN_PROXY', 'Tự điền'],
  });
  const computed = attendanceRules.computeDay({
    now: punch(FRIDAY, '18:00'),
    workDate: date,
    goLiveDate: GO_LIVE,
    employee: e,
    record: r,
    leaves: [],
    holidays: [],
    requests: [],
    shifts: SHIFTS,
  });
  return { ...r, ...computed };
}

interface Scenario {
  /** Số đơn đang chờ mỗi người mỗi ngày (tối đa 5). */
  perPerson: number;
  /** Số ngày làm việc tính lùi từ Thứ 6 có đơn chờ. */
  days: number;
  reasonChars: number;
  /** Không ai cài app: mục "Chưa cài bot" dài nhất. */
  installed: boolean;
}

function dataset(window: { from: LocalDate; to: LocalDate }, s: Scenario): ReportDataset {
  const employees = people();
  const admin = employees.find((e) => e.role === 'Admin')!.personnelId;
  const records = workingDays(GO_LIVE, FRIDAY).flatMap((d) => employees.map((e, i) => badRecord(e, d, i)));
  const reason = 'Kẹt xe trên đường đi làm, đã báo trưởng nhóm qua điện thoại. '.repeat(4).slice(0, s.reasonChars);
  const requests: HrRequest[] = workingDays(addDays(FRIDAY, -6), FRIDAY)
    .slice(-s.days)
    .flatMap((d) =>
      employees.flatMap((e) =>
        REQUEST_KINDS.slice(0, s.perPerson).map(([type, shift]) =>
          makeRequest({ personnelId: e.personnelId, workDate: d, type, shift, reason, approver: admin }),
        ),
      ),
    );
  const conversations = s.installed
    ? employees.map((e) => ({
        aadObjectId: `aad-${e.personnelId}`,
        upn: e.email,
        personnelId: e.personnelId,
        conversationId: `conv-${e.personnelId}`,
        reference: {},
        updatedAt: punch(FRIDAY, '07:00'),
      }))
    : [];
  return { ...window, employees, records, leaves: [], holidays: [], requests, logs: [], conversations };
}

/** Số ký tự `Payload` qua `encodeJson` thật; vượt giới hạn thì lấy độ dài từ lỗi của codec. */
function payloadChars(target: CardTarget, intent: CardIntent): number {
  try {
    return encodeJson({ target, intent }).length;
  } catch (e) {
    const m = /dài (\d+) ký tự/.exec(String(e));
    if (!m) throw e;
    return Number(m[1]);
  }
}

function measure(s: Scenario) {
  const builder = createReportBuilder({ rules: attendanceRules, shifts: SHIFTS });
  const ctx = { now: punch(FRIDAY, '18:15'), goLiveDate: GO_LIVE };
  const target: CardTarget = { kind: 'conversation', conversationId: '19:0123456789abcdef0123456789abcdef@thread.v2' };
  const week = isoWeekOf(FRIDAY);
  const daily = builder.daily({ role: 'Admin' }, dataset(dailyWindow(FRIDAY), s), FRIDAY, ctx);
  const weekly = builder.weekly({ role: 'Admin' }, dataset(weeklyWindow(week), s), week, ctx, null);
  const base = { workDate: FRIDAY, audience: { role: 'Admin' } } as const;
  return {
    pending: 25 * s.perPerson * s.days,
    daily: payloadChars(target, { ...base, kind: 'REPORT', period: 'Ngày', document: daily }),
    weekly: payloadChars(target, { ...base, kind: 'REPORT', period: 'Tuần', document: weekly }),
  };
}

const log = (label: string, m: ReturnType<typeof measure>) =>
  console.info(`[payload] ${label}: ${m.pending} đơn chờ, ngày ${m.daily}, tuần ${m.weekly} ký tự (giới hạn ${PAYLOAD_MAX_CHARS})`);

test('đo payload Admin 25 người không có đơn chờ: báo cáo ngày và tuần dưới giới hạn nhật ký thẻ', () => {
  const m = measure({ perPerson: 0, days: 1, reasonChars: 0, installed: false });
  log('không đơn chờ, không ai cài app', m);
  expect(m.daily).toBeLessThanOrEqual(PAYLOAD_MAX_CHARS);
  expect(m.weekly).toBeLessThanOrEqual(PAYLOAD_MAX_CHARS);
});

test('đo payload Admin 25 người theo số đơn chờ: chỉ ghi số liệu cho lead (vượt giới hạn là rủi ro đã báo, chưa sửa)', () => {
  const rows = [
    ['1 đơn/người, 1 ngày', measure({ perPerson: 1, days: 1, reasonChars: 60, installed: true })],
    ['3 đơn/người, 1 ngày', measure({ perPerson: 3, days: 1, reasonChars: 60, installed: true })],
    ['5 đơn/người, 1 ngày, lý do 120 ký tự', measure({ perPerson: 5, days: 1, reasonChars: 120, installed: false })],
    ['5 đơn/người, tồn 5 ngày', measure({ perPerson: 5, days: 5, reasonChars: 120, installed: false })],
  ] as const;
  for (const [label, m] of rows) log(label, m);
  // Số liệu tăng theo số đơn chờ: mỗi đơn nằm ở cả mục "Cần xử lý ngay" lẫn "Đơn chờ duyệt".
  const daily = rows.map(([, m]) => m.daily);
  expect(daily).toEqual([...daily].sort((a, b) => a - b));
});
