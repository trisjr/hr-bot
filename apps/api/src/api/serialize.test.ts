import type { ViewDto } from '@hr-bot/contract';
import { expect, test } from 'vitest';
import type { ActionResult, View } from '../bot/view.js';
import type { Employee } from '../shared/model/employee.js';
import type { HrRequest } from '../shared/model/request.js';
import { parseLocalDate, parseLocalTime } from '../shared/time.js';
import { toActionDto, toDto } from './serialize.js';

const DAY = parseLocalDate('2026-12-07');
const AT = new Date('2026-12-07T01:30:00.000Z');
const AT_ISO = '2026-12-07T01:30:00.000Z';
const LATER = new Date('2026-12-07T05:00:00.000Z');
const LATER_ISO = '2026-12-07T05:00:00.000Z';

const request: HrRequest = {
  requestId: 'REQ-20261207-TNM001-OT',
  type: 'OT',
  personnelId: 'TNM001',
  workDate: DAY,
  shift: null,
  reason: 'deadline',
  note: null,
  preNotified: false,
  status: 'Đã duyệt',
  approver: 'TNM002',
  decidedBy: 'TNM002',
  decidedAt: AT,
  submitDeadline: null,
  otStart: AT,
  otEnd: LATER,
  createdAt: AT,
};

test('checkIn: Date → ISO, null giữ null, LocalDate giữ nguyên', () => {
  const open = toDto({ kind: 'checkIn', view: { personnelId: 'TNM001', workDate: DAY, shift: 'Sáng', state: { kind: 'open' } } });
  expect(open).toEqual({ kind: 'checkIn', view: { personnelId: 'TNM001', workDate: '2026-12-07', shift: 'Sáng', state: { kind: 'open' } } });

  const expired = toDto({
    kind: 'checkIn',
    view: { personnelId: 'TNM001', workDate: DAY, shift: 'Sáng', state: { kind: 'expired', inAt: null, outAt: null } },
  });
  expect(expired).toMatchObject({ view: { state: { kind: 'expired', inAt: null, outAt: null } } });

  const expiredIn = toDto({
    kind: 'checkIn',
    view: { personnelId: 'TNM001', workDate: DAY, shift: 'Sáng', state: { kind: 'expired', inAt: AT, outAt: LATER } },
  });
  expect(expiredIn).toMatchObject({ view: { state: { kind: 'expired', inAt: AT_ISO, outAt: LATER_ISO } } });

  const done = toDto({
    kind: 'checkIn',
    view: {
      personnelId: 'TNM001',
      workDate: DAY,
      shift: 'Chiều',
      state: { kind: 'done', inAt: AT, late: { kind: 'askReason', lateMinutes: 12 }, outAt: null, canLeaveEarly: true },
    },
  });
  expect(done).toEqual({
    kind: 'checkIn',
    view: {
      personnelId: 'TNM001',
      workDate: '2026-12-07',
      shift: 'Chiều',
      state: { kind: 'done', inAt: AT_ISO, late: { kind: 'askReason', lateMinutes: 12 }, outAt: null, canLeaveEarly: true },
    },
  });
});

test('checkOut: mọi state và logwork', () => {
  const base = { personnelId: 'TNM001', workDate: DAY, shift: 'Sáng' as const, logwork: null };
  expect(toDto({ kind: 'checkOut', view: { ...base, state: { kind: 'open' } } })).toEqual({
    kind: 'checkOut',
    view: { ...base, workDate: '2026-12-07', state: { kind: 'open' } },
  });
  expect(toDto({ kind: 'checkOut', view: { ...base, state: { kind: 'choices' } } })).toMatchObject({ view: { state: { kind: 'choices' } } });
  expect(toDto({ kind: 'checkOut', view: { ...base, state: { kind: 'expired', outAt: null } } })).toMatchObject({
    view: { state: { kind: 'expired', outAt: null } },
  });
  expect(toDto({ kind: 'checkOut', view: { ...base, state: { kind: 'expired', outAt: AT } } })).toMatchObject({
    view: { state: { kind: 'expired', outAt: AT_ISO } },
  });
  const logwork = { status: 'Có' as const, lines: [{ time: parseLocalTime('09:00'), category: 'Dev', content: 'x', status: 'Done' }], error: null };
  expect(toDto({ kind: 'checkOut', view: { ...base, logwork, state: { kind: 'done', outAt: AT } } })).toEqual({
    kind: 'checkOut',
    view: { ...base, workDate: '2026-12-07', logwork, state: { kind: 'done', outAt: AT_ISO } },
  });
});

test('otPunch: otStart/otEnd và mọi state', () => {
  const base = { personnelId: 'TNM001', requestId: 'R1', workDate: DAY, punch: 'In' as const, otStart: AT, otEnd: LATER };
  const out = { ...base, workDate: '2026-12-07', otStart: AT_ISO, otEnd: LATER_ISO };
  expect(toDto({ kind: 'otPunch', view: { ...base, state: { kind: 'open' } } })).toEqual({ kind: 'otPunch', view: { ...out, state: { kind: 'open' } } });
  expect(toDto({ kind: 'otPunch', view: { ...base, state: { kind: 'expired', at: null } } })).toEqual({
    kind: 'otPunch',
    view: { ...out, state: { kind: 'expired', at: null } },
  });
  expect(toDto({ kind: 'otPunch', view: { ...base, state: { kind: 'done', at: AT } } })).toEqual({
    kind: 'otPunch',
    view: { ...out, state: { kind: 'done', at: AT_ISO } },
  });
});

test('explanation: deadline và mọi state (kể cả hint)', () => {
  const base = { personnelId: 'TNM001', workDate: DAY, requestType: 'NO_LOGWORK' as const, shift: null, deadline: AT, issue: 'thiếu' };
  const out = { ...base, workDate: '2026-12-07', deadline: AT_ISO };
  for (const state of [
    { kind: 'open' as const },
    { kind: 'open' as const, hint: 'gợi ý' },
    { kind: 'expired' as const },
    { kind: 'resolved' as const },
    { kind: 'submitted' as const, status: 'Chờ duyệt' as const },
  ]) {
    expect(toDto({ kind: 'explanation', view: { ...base, state } })).toEqual({ kind: 'explanation', view: { ...out, state } });
  }
});

test('approval: request, punches (có null và null cả khối) và mọi state', () => {
  const requester = { personnelId: 'TNM001', fullName: 'A', unit: null };
  const requestDto = {
    ...request,
    workDate: '2026-12-07',
    decidedAt: AT_ISO,
    otStart: AT_ISO,
    otEnd: LATER_ISO,
    createdAt: AT_ISO,
    submitDeadline: null,
  };
  const punches = { inMorning: AT, outMorning: null, inAfternoon: null, outAfternoon: LATER };

  expect(toDto({ kind: 'approval', view: { request, requester, punches, state: { kind: 'pending', approveBlocked: null } } })).toEqual({
    kind: 'approval',
    view: {
      request: requestDto,
      requester,
      punches: { inMorning: AT_ISO, outMorning: null, inAfternoon: null, outAfternoon: LATER_ISO },
      state: { kind: 'pending', approveBlocked: null },
    },
  });
  expect(toDto({ kind: 'approval', view: { request, requester, punches: null, state: { kind: 'forbidden' } } })).toMatchObject({
    view: { punches: null, state: { kind: 'forbidden' } },
  });
  expect(
    toDto({
      kind: 'approval',
      view: { request, requester, punches: null, state: { kind: 'decided', status: 'Đã duyệt', decidedByName: 'B', decidedAt: AT, retry: true } },
    }),
  ).toMatchObject({ view: { state: { kind: 'decided', status: 'Đã duyệt', decidedByName: 'B', decidedAt: AT_ISO, retry: true } } });
});

test('approval: requester là Employee đầy đủ (handler đưa nguyên object vào) thì DTO chỉ còn 3 trường, không lộ PII', () => {
  const fullEmployee: Employee = {
    id: 'sp-1',
    personnelId: 'TNM001',
    fullName: 'A',
    email: 'tnm001@tenomad.test',
    unit: 'Ocean',
    role: 'Member',
    clickUpUserId: 'cu1',
    attendanceRequired: true,
    logworkRequired: true,
    active: true,
    startDate: DAY,
    endDate: null,
    unitHistory: 'x',
  };
  const dto = toDto({
    kind: 'approval',
    view: { request, requester: fullEmployee, punches: null, state: { kind: 'forbidden' } },
  });
  if (dto.kind !== 'approval') throw new Error('kind');
  expect(dto.view.requester).toEqual({ personnelId: 'TNM001', fullName: 'A', unit: 'Ocean' });
  expect(Object.keys(dto.view.requester).sort()).toEqual(['fullName', 'personnelId', 'unit']);
  expect(JSON.stringify(dto)).not.toContain('tnm001@tenomad.test');
});

test('exportReady và notice đi qua nguyên vẹn', () => {
  expect(toDto({ kind: 'exportReady', month: '2026-12', url: '/x.xlsx' })).toEqual({ kind: 'exportReady', month: '2026-12', url: '/x.xlsx' });
  expect(toDto({ kind: 'notice', title: 't', lines: ['a', 'b'] })).toEqual({ kind: 'notice', title: 't', lines: ['a', 'b'] });
});

test('kết quả toDto là JSON thuần: không còn Date ở bất kỳ đâu', () => {
  const view: View = {
    kind: 'checkIn',
    view: {
      personnelId: 'TNM001',
      workDate: DAY,
      shift: 'Sáng',
      state: { kind: 'done', inAt: AT, late: { kind: 'none' }, outAt: LATER, canLeaveEarly: false },
    },
  };
  const dto: ViewDto = toDto(view);
  expect(JSON.parse(JSON.stringify(dto))).toEqual(dto);
});

test('toActionDto: view và message', () => {
  const view: ActionResult = { kind: 'view', view: { kind: 'notice', title: 't', lines: [] } };
  expect(toActionDto(view)).toEqual({ kind: 'view', view: { kind: 'notice', title: 't', lines: [] } });
  expect(toActionDto({ kind: 'message', text: 'xong' })).toEqual({ kind: 'message', text: 'xong' });
  expect(
    toActionDto({
      kind: 'view',
      view: { kind: 'otPunch', view: { personnelId: 'T', requestId: 'R', workDate: DAY, punch: 'Out', otStart: AT, otEnd: LATER, state: { kind: 'done', at: AT } } },
    }),
  ).toMatchObject({ view: { view: { otStart: AT_ISO, state: { at: AT_ISO } } } });
});
