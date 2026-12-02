import { describe, expectTypeOf, it } from 'vitest';
import type {
  ActionResultDto,
  ApiError,
  ApprovalListItemDto,
  DailyLogworkDto,
  LeaveType,
  MeDto,
  ReportDto,
  TodayDto,
  ViewDto,
} from './index.js';

const ISO = '2026-11-30T01:00:00.000Z';
const DAY = '2026-11-30';

describe('contract DTO types', () => {
  it('MeDto', () => {
    const owner: MeDto = { upn: 'a@b.c', isOwner: true, employee: null };
    const member: MeDto = {
      upn: 'a@b.c',
      isOwner: false,
      employee: { personnelId: 'E1', fullName: 'A', role: 'Head', unit: null },
    };
    expectTypeOf(owner.employee).toEqualTypeOf<MeDto['employee']>();
    expectTypeOf(member).toEqualTypeOf<MeDto>();
    expectTypeOf<NonNullable<MeDto['employee']>['role']>().toEqualTypeOf<'Member' | 'Head' | 'Admin' | 'CEO'>();
    expectTypeOf<NonNullable<MeDto['employee']>['unit']>().toEqualTypeOf<string | null>();
  });

  it('ViewDto kinds', () => {
    expectTypeOf<ViewDto['kind']>().toEqualTypeOf<
      'checkIn' | 'checkOut' | 'otPunch' | 'explanation' | 'approval' | 'exportReady' | 'notice'
    >();
  });

  it('ViewDto checkIn: every state', () => {
    const open: ViewDto = {
      kind: 'checkIn',
      view: { personnelId: 'E1', workDate: DAY, shift: 'Sáng', state: { kind: 'open' } },
    };
    const expired: ViewDto = {
      kind: 'checkIn',
      view: { personnelId: 'E1', workDate: DAY, shift: 'Chiều', state: { kind: 'expired', inAt: null, outAt: ISO } },
    };
    const done: ViewDto = {
      kind: 'checkIn',
      view: {
        personnelId: 'E1',
        workDate: DAY,
        shift: 'Sáng',
        state: { kind: 'done', inAt: ISO, late: { kind: 'askReason', lateMinutes: 5 }, outAt: null, canLeaveEarly: true },
      },
    };
    const lates = [
      { kind: 'none' },
      { kind: 'askReason', lateMinutes: 1 },
      { kind: 'ineligible', lateMinutes: 1, why: 'TOO_LATE' },
      { kind: 'ineligible', lateMinutes: 1, why: 'WEEK_USED' },
      { kind: 'graceRequested', lateMinutes: 1, preNotified: true },
      { kind: 'reasonSkipped', lateMinutes: 1 },
    ] as const;
    expectTypeOf([open, expired, done, lates]).not.toBeAny();
  });

  it('ViewDto checkOut: every state, logwork', () => {
    const base = { personnelId: 'E1', workDate: DAY, shift: 'Chiều' } as const;
    const logwork: DailyLogworkDto = {
      status: 'Có',
      lines: [{ time: '09:00', category: 'c', content: 'x', status: 's' }],
      error: null,
    };
    const views: ViewDto[] = [
      { kind: 'checkOut', view: { ...base, logwork: null, state: { kind: 'open' } } },
      { kind: 'checkOut', view: { ...base, logwork, state: { kind: 'choices' } } },
      { kind: 'checkOut', view: { ...base, logwork: { status: 'Lỗi đọc', lines: [], error: 'e' }, state: { kind: 'expired', outAt: null } } },
      { kind: 'checkOut', view: { ...base, logwork: null, state: { kind: 'done', outAt: ISO } } },
    ];
    expectTypeOf(views).toEqualTypeOf<ViewDto[]>();
  });

  it('ViewDto otPunch: every state', () => {
    const base = { personnelId: 'E1', requestId: 'R1', workDate: DAY, punch: 'In', otStart: ISO, otEnd: ISO } as const;
    const views: ViewDto[] = [
      { kind: 'otPunch', view: { ...base, state: { kind: 'open' } } },
      { kind: 'otPunch', view: { ...base, punch: 'Out', state: { kind: 'expired', at: null } } },
      { kind: 'otPunch', view: { ...base, state: { kind: 'done', at: ISO } } },
    ];
    expectTypeOf(views).toEqualTypeOf<ViewDto[]>();
  });

  it('ViewDto explanation: every state', () => {
    const base = { personnelId: 'E1', workDate: DAY, requestType: 'MISSING_PUNCH', shift: null, deadline: ISO, issue: 'i' } as const;
    const views: ViewDto[] = [
      { kind: 'explanation', view: { ...base, state: { kind: 'open' } } },
      { kind: 'explanation', view: { ...base, requestType: 'NO_LOGWORK', shift: 'Sáng', state: { kind: 'open', hint: 'h' } } },
      { kind: 'explanation', view: { ...base, state: { kind: 'expired' } } },
      { kind: 'explanation', view: { ...base, state: { kind: 'resolved' } } },
      { kind: 'explanation', view: { ...base, state: { kind: 'submitted', status: 'Chờ duyệt' } } },
    ];
    expectTypeOf(views).toEqualTypeOf<ViewDto[]>();
  });

  it('ViewDto approval: every state, request and punches', () => {
    const request = {
      requestId: 'REQ-1',
      type: 'OT',
      personnelId: 'E1',
      workDate: DAY,
      shift: null,
      reason: 'r',
      note: null,
      preNotified: false,
      status: 'Chờ duyệt',
      approver: 'E2',
      decidedBy: null,
      decidedAt: null,
      submitDeadline: null,
      otStart: ISO,
      otEnd: ISO,
      createdAt: ISO,
    } as const;
    const requester = { personnelId: 'E1', fullName: 'A', unit: null } as const;
    const punches = { inMorning: ISO, outMorning: null, inAfternoon: null, outAfternoon: null } as const;
    const views: ViewDto[] = [
      { kind: 'approval', view: { request, requester, punches: null, state: { kind: 'pending', approveBlocked: null } } },
      { kind: 'approval', view: { request, requester, punches, state: { kind: 'pending', approveBlocked: 'WEEK_USED' } } },
      {
        kind: 'approval',
        view: { request, requester, punches, state: { kind: 'decided', status: 'Đã duyệt', decidedByName: 'B', decidedAt: ISO, retry: true } },
      },
      { kind: 'approval', view: { request, requester, punches, state: { kind: 'forbidden' } } },
    ];
    expectTypeOf(views).toEqualTypeOf<ViewDto[]>();
  });

  it('ViewDto exportReady and notice', () => {
    const views: ViewDto[] = [
      { kind: 'exportReady', month: '2026-11', url: 'https://x' },
      { kind: 'notice', title: 't', lines: ['a', 'b'] },
    ];
    expectTypeOf(views).toEqualTypeOf<ViewDto[]>();
  });

  it('dates are strings, not Date', () => {
    // @ts-expect-error Date không phải JSON: phải là chuỗi ISO 8601
    const bad: ViewDto = { kind: 'checkOut', view: { personnelId: 'E1', workDate: DAY, shift: 'Sáng', logwork: null, state: { kind: 'done', outAt: new Date() } } };
    expectTypeOf(bad).not.toBeAny();
    // @ts-expect-error kind lạ bị từ chối
    const unknown: ViewDto = { kind: 'other' };
    expectTypeOf(unknown).not.toBeAny();
  });

  it('ActionResultDto', () => {
    const view: ActionResultDto = { kind: 'view', view: { kind: 'notice', title: 't', lines: [] } };
    const message: ActionResultDto = { kind: 'message', text: 'hi' };
    expectTypeOf<ActionResultDto['kind']>().toEqualTypeOf<'view' | 'message'>();
    expectTypeOf(view).not.toBeAny();
    expectTypeOf(message).not.toBeAny();
    expectTypeOf<Extract<ActionResultDto, { kind: 'view' }>['view']>().toEqualTypeOf<ViewDto>();
    expectTypeOf<Extract<ActionResultDto, { kind: 'message' }>['text']>().toEqualTypeOf<string>();
  });

  it('TodayDto', () => {
    const today: TodayDto = {
      punches: [
        { view: { kind: 'notice', title: 't', lines: [] }, opensAt: null },
        { view: { kind: 'notice', title: 't', lines: [] }, opensAt: ISO },
      ],
      todo: [{ text: 'x', href: '/y' }],
      pending: [{ requestId: 'R1', requesterName: 'A', type: 'LATE_GRACE', date: DAY, shift: 'Sáng' }],
      dayOff: { kind: 'holiday', name: 'Tết' },
      shiftsOnLeave: [{ shift: 'Sáng', type: 'Ô' }],
      sources: { autoFilledMorningOut: true, hasProxyPunch: false },
      shifts: { morning: { start: '08:00', end: '12:00' }, afternoon: { start: '13:30', end: '17:30' } },
      now: ISO,
    };
    expectTypeOf(today.punches).toEqualTypeOf<{ view: ViewDto; opensAt: string | null }[]>();
    expectTypeOf(today.todo).toEqualTypeOf<{ text: string; href: string }[]>();
    expectTypeOf(today.pending).toEqualTypeOf<ApprovalListItemDto[]>();
    expectTypeOf(today.sources).toEqualTypeOf<{ autoFilledMorningOut: boolean; hasProxyPunch: boolean }>();
    expectTypeOf(today.shifts.morning).toEqualTypeOf<{ start: string; end: string }>();
    expectTypeOf(today.now).toEqualTypeOf<string>();
    expectTypeOf<LeaveType>().toEqualTypeOf<'P' | 'Ô' | 'KL'>();
    expectTypeOf(today.dayOff).toEqualTypeOf<
      { kind: 'holiday'; name: string } | { kind: 'weekend' } | { kind: 'leave'; type: LeaveType } | null
    >();
    expectTypeOf(today.shiftsOnLeave).toEqualTypeOf<{ shift: 'Sáng' | 'Chiều'; type: LeaveType }[]>();
  });

  it('ReportDto and ApiError', () => {
    const report: ReportDto = {
      title: 'T',
      sections: [
        { kind: 'metrics', heading: 'h', items: [{ label: 'l', value: 'v' }] },
        { kind: 'list', heading: 'h', emptyText: 'e', items: [{ text: 't', approvalRequestId: null }] },
        { kind: 'table', heading: 'h', columns: ['a'], rows: [['1']] },
      ],
    };
    const err: ApiError = { error: 'boom' };
    expectTypeOf<ReportDto['sections'][number]['kind']>().toEqualTypeOf<'metrics' | 'list' | 'table'>();
    expectTypeOf(report.title).toEqualTypeOf<string>();
    expectTypeOf(err.error).toEqualTypeOf<string>();
  });
});
