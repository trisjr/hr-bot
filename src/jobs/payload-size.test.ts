// Rủi ro ở plan P2 mục 3 ("Kích thước nhật ký thẻ"), chốt 29/11/2026: nhật ký `CARD` của thẻ `REPORT` không giữ
// nội dung báo cáo. Khẳng định với đúng các cỡ đã đo: báo cáo Admin do builder thật sinh ra đi qua
// `LoggingCardSender` + `SharePointBotStateRepo` trên `fake-site` (codec thật, `PAYLOAD_MAX_CHARS`) vẫn gửi được,
// nhật ký `Đã gửi`. Kèm cảnh báo gộp lỗi gửi của `src/jobs/send.ts` ở cỡ lỗi lớn.
import { describe, expect, test } from 'vitest';
import { LoggingCardSender } from '../bot/logging-card-sender.js';
import { SHIFTS } from '../bot/testing/fixtures.js';
import { encodeJson, PAYLOAD_MAX_CHARS } from '../data/codecs.js';
import { createSharePointRepos } from '../data/index.js';
import { fakeSite, SITE_ID } from '../data/testing/fake-site.js';
import { RecordingCardSender } from '../shared/fakes/recording-card-sender.js';
import { cardKey } from '../shared/ports/card-sender.js';
import { ALERT_MAX_LINES, sendFailureMessage, type SendFailure } from './send.js';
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

const ADMIN_TARGET: CardTarget = { kind: 'conversation', conversationId: '19:0123456789abcdef0123456789abcdef@thread.v2' };

/** Báo cáo ngày và tuần của Admin do `createReportBuilder` thật sinh ra. */
function adminReports(s: Scenario): CardIntent[] {
  const builder = createReportBuilder({ rules: attendanceRules, shifts: SHIFTS });
  const ctx = { now: punch(FRIDAY, '18:15'), goLiveDate: GO_LIVE };
  const week = isoWeekOf(FRIDAY);
  const base = { workDate: FRIDAY, audience: { role: 'Admin' } } as const;
  return [
    { ...base, kind: 'REPORT', period: 'Ngày', document: builder.daily({ role: 'Admin' }, dataset(dailyWindow(FRIDAY), s), FRIDAY, ctx) },
    { ...base, kind: 'REPORT', period: 'Tuần', document: builder.weekly({ role: 'Admin' }, dataset(weeklyWindow(week), s), week, ctx, null) },
  ];
}

/** `LoggingCardSender` thật ghi nhật ký vào `SharePointBotStateRepo` thật trên `fake-site` (codec thật). */
async function loggedSender() {
  const site = await fakeSite();
  const repos = await createSharePointRepos({ graph: site.graph, siteId: SITE_ID, clock: site.clock, warn: () => undefined });
  const recorder = new RecordingCardSender(site.clock);
  return { repos, recorder, cards: new LoggingCardSender(recorder, repos.botState) };
}

const SCENARIOS: [string, Scenario][] = [
  ['không đơn chờ, không ai cài app', { perPerson: 0, days: 1, reasonChars: 0, installed: false }],
  ['1 đơn/người, 1 ngày (25 đơn chờ)', { perPerson: 1, days: 1, reasonChars: 60, installed: true }],
  ['3 đơn/người, 1 ngày (75 đơn chờ)', { perPerson: 3, days: 1, reasonChars: 60, installed: true }],
  ['5 đơn/người, 1 ngày, lý do 120 ký tự (125 đơn chờ)', { perPerson: 5, days: 1, reasonChars: 120, installed: false }],
  ['5 đơn/người, tồn 5 ngày (625 đơn chờ)', { perPerson: 5, days: 5, reasonChars: 120, installed: false }],
];

describe('báo cáo Admin 25 người qua LoggingCardSender và HR_Bot_State trên fake-site', () => {
  test.each(SCENARIOS)('%s: báo cáo ngày và tuần gửi được, nhật ký Đã gửi, nhật ký không giữ nội dung', async (label, s) => {
    const { repos, recorder, cards } = await loggedSender();
    for (const intent of adminReports(s)) {
      if (intent.kind !== 'REPORT') throw new Error('không phải báo cáo');
      console.info(`[payload] ${label}, báo cáo ${intent.period}: nội dung đủ ${payloadChars(ADMIN_TARGET, intent)} ký tự`);
      await cards.send(ADMIN_TARGET, intent);

      const logged = await repos.botState.getCard(cardKey(ADMIN_TARGET, intent));
      expect(logged?.status).toBe('Đã gửi');
      expect(logged?.intent).toEqual({ ...intent, document: { title: intent.document.title, sections: [] } });
      // Thẻ đi tới người nhận vẫn mang đủ nội dung.
      expect(recorder.sent.at(-1)?.intent).toEqual(intent);
    }
  });

  test('cỡ lớn nhất (625 đơn chờ) đúng là vượt giới hạn nếu nhật ký giữ nội dung: lý do nhật ký REPORT bỏ nội dung', () => {
    const [daily] = adminReports(SCENARIOS.at(-1)![1]);
    expect(payloadChars(ADMIN_TARGET, daily!)).toBeGreaterThan(PAYLOAD_MAX_CHARS);
  });
});

test('cảnh báo gộp lỗi gửi: 25 người × 4 thẻ lỗi, lỗi dài 2.000 ký tự, vẫn ghi được nhật ký và gửi được', async () => {
  const { repos, cards } = await loggedSender();
  const failures: SendFailure[] = Array.from({ length: 100 }, (_, i) => ({
    key: `CARD-${FRIDAY}-CHECK_IN-${i}`,
    target: { kind: 'person', personnelId: `TNM${String((i % 25) + 1).padStart(3, '0')}` },
    kind: 'CHECK_IN',
    error: `GraphError: ${'x'.repeat(2000)}`,
  }));
  const intent: CardIntent = {
    kind: 'ADMIN_ALERT',
    workDate: FRIDAY,
    alertId: 'SEND-FAILED-test',
    message: sendFailureMessage('CHAIN_1800:2026-12-11', failures),
  };
  expect(intent.message).toContain(`… và ${100 - ALERT_MAX_LINES} thẻ khác`);
  expect(payloadChars(ADMIN_TARGET, intent)).toBeLessThan(10_000);

  await cards.send(ADMIN_TARGET, intent);
  expect((await repos.botState.getCard(cardKey(ADMIN_TARGET, intent)))?.status).toBe('Đã gửi');
});
