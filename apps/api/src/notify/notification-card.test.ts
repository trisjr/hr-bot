import { describe, expect, test } from 'vitest';
import type { CardIntent } from '../shared/ports/card-sender.js';
import { parseLocalDate } from '../shared/time.js';
import { linkFor, notificationCard } from './notification-card.js';

const BASE = 'https://hr.example.com';
const workDate = parseLocalDate('2026-12-07');
const deadline = new Date('2026-12-09T03:00:00Z');

const intents: Record<string, CardIntent> = {
  checkIn: { kind: 'CHECK_IN', workDate, shift: 'Sáng' },
  checkOut: { kind: 'CHECK_OUT', workDate, shift: 'Chiều', logwork: null },
  otPunch: { kind: 'OT_PUNCH', workDate, punch: 'In', requestId: 'REQ-1' },
  explainShift: { kind: 'EXPLANATION', workDate, requestType: 'MISSING_PUNCH', shift: 'Sáng', deadline },
  explainDay: { kind: 'EXPLANATION', workDate, requestType: 'NO_LOGWORK', shift: null, deadline },
  approval: { kind: 'APPROVAL', workDate, requestId: 'MISSING_PUNCH-2026-12-07-TNM001-Sáng' },
  reportDay: { kind: 'REPORT', workDate, period: 'Ngày', audience: { role: 'Admin' } },
  reportWeek: { kind: 'REPORT', workDate: parseLocalDate('2026-12-11'), period: 'Tuần', audience: { role: 'Admin' } },
  exportReady: { kind: 'EXPORT_READY', workDate, month: '11/2026', url: 'https://tenant.sharepoint.com/HR_Exports/a b.xlsx' },
  alert: { kind: 'ADMIN_ALERT', workDate, alertId: 'A1', message: 'Bot gặp lỗi <b>lạ</b>' },
};

describe('linkFor', () => {
  test('giải trình ca: có ca, mã hóa dấu tiếng Việt', () => {
    expect(linkFor(intents.explainShift!, BASE)).toBe('https://hr.example.com/giai-trinh/2026-12-07/MISSING_PUNCH/S%C3%A1ng');
  });

  test('giải trình ngày không có ca thì không thêm đoạn ca', () => {
    expect(linkFor(intents.explainDay!, BASE)).toBe('https://hr.example.com/giai-trinh/2026-12-07/NO_LOGWORK');
  });

  test('check-in, check-out, OT mở trang Hôm nay', () => {
    for (const key of ['checkIn', 'checkOut', 'otPunch']) expect(linkFor(intents[key]!, BASE)).toBe('https://hr.example.com/');
  });

  test('đơn cần duyệt mở trang đơn, mã hóa requestId', () => {
    expect(linkFor(intents.approval!, BASE)).toBe(
      'https://hr.example.com/duyet/MISSING_PUNCH-2026-12-07-TNM001-S%C3%A1ng',
    );
  });

  test('báo cáo ngày, báo cáo tuần', () => {
    expect(linkFor(intents.reportDay!, BASE)).toBe('https://hr.example.com/bao-cao/ngay/2026-12-07');
    expect(linkFor(intents.reportWeek!, BASE)).toBe('https://hr.example.com/bao-cao/tuan/2026-12-11');
  });

  test('bảng công tháng giữ nguyên url của file', () => {
    expect(linkFor(intents.exportReady!, BASE)).toBe('https://tenant.sharepoint.com/HR_Exports/a b.xlsx');
  });

  test('cảnh báo mở báo cáo ngày của ngày đó', () => {
    expect(linkFor(intents.alert!, BASE)).toBe('https://hr.example.com/bao-cao/ngay/2026-12-07');
  });
});

describe('notificationCard', () => {
  test.each(Object.entries(intents))('%s: đúng một nút Action.OpenUrl trỏ tới linkFor', (_, intent) => {
    const card = notificationCard(intent, BASE);
    expect(card.type).toBe('AdaptiveCard');
    expect(card.version).toBe('1.4');
    expect(card.actions).toHaveLength(1);
    expect(card.actions[0].type).toBe('Action.OpenUrl');
    expect(card.actions[0].url).toBe(linkFor(intent, BASE));
  });

  const view = (key: string) => {
    const card = notificationCard(intents[key]!, BASE);
    const [first, ...rest] = card.body as { text: string; weight?: string }[];
    return { title: first!.text, bold: first!.weight, lines: rest.map((b) => b.text), button: card.actions[0].title };
  };

  test('TextBlock đầu đậm và có tiền tố HR Bot', () => {
    for (const key of Object.keys(intents)) {
      const { title, bold } = view(key);
      expect(title.startsWith('HR Bot: ')).toBe(true);
      expect(bold).toBe('Bolder');
    }
  });

  test('câu chữ từng loại theo design mục 5.4', () => {
    expect(view('checkIn')).toMatchObject({
      title: 'HR Bot: Morning check-in',
      lines: ['It is time to check-in for the morning shift on 07/12/2026.'],
      button: 'Open attendance page',
    });
    expect(view('checkOut')).toMatchObject({
      title: 'HR Bot: Afternoon check-out',
      lines: ['It is time to check-out for the afternoon shift on 07/12/2026.'],
      button: 'Open attendance page',
    });
    expect(view('explainShift')).toMatchObject({
      title: 'HR Bot: Explanation required',
      lines: ['Missing attendance punch for the morning shift on 07/12/2026.', 'Due: 10:00 09/12/2026.'],
      button: 'Submit explanation',
    });
    expect(view('explainDay').lines).toEqual(['Missing ClickUp logwork for 07/12/2026.', 'Due: 10:00 09/12/2026.']);
    expect(view('approval')).toMatchObject({
      title: 'HR Bot: Approval needed',
      lines: ['A new request is waiting for your approval.'],
      button: 'View request',
    });
    expect(view('reportDay')).toMatchObject({
      title: 'HR Bot: Daily report 07/12/2026',
      lines: ['The report is ready.'],
      button: 'View report',
    });
    expect(view('reportWeek').title).toBe('HR Bot: Weekly report W50');
    expect(view('exportReady')).toMatchObject({
      title: 'HR Bot: Timesheet 11/2026',
      lines: ['The timesheet export file is ready.'],
      button: 'Open file',
    });
    expect(view('alert')).toMatchObject({ title: 'HR Bot: Alert', button: "Open today's report" });
    expect(view('otPunch')).toMatchObject({
      title: 'HR Bot: OT punch',
      lines: ['It is time to punch OT on 07/12/2026.'],
      button: 'Open attendance page',
    });
  });

  test('body của ADMIN_ALERT chứa nguyên message', () => {
    expect(JSON.stringify(notificationCard(intents.alert!, BASE).body)).toContain('Bot gặp lỗi <b>lạ</b>');
  });
});
