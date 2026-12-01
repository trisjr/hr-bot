import type {
  ActionResultDto,
  ApprovalPunchesDto,
  ApprovalViewDto,
  CheckInViewDto,
  CheckOutViewDto,
  ExplanationViewDto,
  HrRequestDto,
  OtPunchViewDto,
  ViewDto,
} from '@hr-bot/contract';
import type {
  ActionResult,
  ApprovalPunches,
  ApprovalView,
  CheckInView,
  CheckOutView,
  ExplanationView,
  OtPunchView,
  View,
} from '../bot/view.js';
import type { HrRequest } from '../shared/model/request.js';

/**
 * View → DTO. Mọi `Date` thành chuỗi ISO (null giữ null); `LocalDate` đã là chuỗi nên giữ nguyên.
 * Mỗi hàm khai kiểu trả về là DTO của contract: View đổi hình dạng thì file này không biên dịch được.
 */
const iso = (d: Date): string => d.toISOString();
const isoOrNull = (d: Date | null): string | null => (d === null ? null : iso(d));

function requestDto(r: HrRequest): HrRequestDto {
  return {
    ...r,
    decidedAt: isoOrNull(r.decidedAt),
    submitDeadline: isoOrNull(r.submitDeadline),
    otStart: isoOrNull(r.otStart),
    otEnd: isoOrNull(r.otEnd),
    createdAt: iso(r.createdAt),
  };
}

function punchesDto(p: ApprovalPunches): ApprovalPunchesDto {
  return {
    inMorning: isoOrNull(p.inMorning),
    outMorning: isoOrNull(p.outMorning),
    inAfternoon: isoOrNull(p.inAfternoon),
    outAfternoon: isoOrNull(p.outAfternoon),
  };
}

function checkInDto(v: CheckInView): CheckInViewDto {
  const { state } = v;
  switch (state.kind) {
    case 'open':
      return { ...v, state };
    case 'expired':
      return { ...v, state: { kind: 'expired', inAt: isoOrNull(state.inAt), outAt: isoOrNull(state.outAt) } };
    case 'done':
      return { ...v, state: { ...state, inAt: iso(state.inAt), outAt: isoOrNull(state.outAt) } };
  }
}

function checkOutDto(v: CheckOutView): CheckOutViewDto {
  const { state } = v;
  switch (state.kind) {
    case 'open':
    case 'choices':
      return { ...v, state };
    case 'expired':
      return { ...v, state: { kind: 'expired', outAt: isoOrNull(state.outAt) } };
    case 'done':
      return { ...v, state: { kind: 'done', outAt: iso(state.outAt) } };
  }
}

function otPunchDto(v: OtPunchView): OtPunchViewDto {
  const { state } = v;
  const base = { ...v, otStart: iso(v.otStart), otEnd: iso(v.otEnd) };
  switch (state.kind) {
    case 'open':
      return { ...base, state };
    case 'expired':
      return { ...base, state: { kind: 'expired', at: isoOrNull(state.at) } };
    case 'done':
      return { ...base, state: { kind: 'done', at: iso(state.at) } };
  }
}

function explanationDto(v: ExplanationView): ExplanationViewDto {
  return { ...v, deadline: iso(v.deadline) };
}

function approvalDto(v: ApprovalView): ApprovalViewDto {
  const { state } = v;
  // `requester` build tường minh: handler có thể đưa nguyên `Employee` vào (email, clickUpUserId...), không được lộ ra JSON.
  const { personnelId, fullName, unit } = v.requester;
  const base = {
    request: requestDto(v.request),
    requester: { personnelId, fullName, unit },
    punches: v.punches === null ? null : punchesDto(v.punches),
  };
  switch (state.kind) {
    case 'pending':
    case 'forbidden':
      return { ...base, state };
    case 'decided':
      return { ...base, state: { ...state, decidedAt: iso(state.decidedAt) } };
  }
}

export function toDto(view: View): ViewDto {
  switch (view.kind) {
    case 'checkIn':
      return { kind: 'checkIn', view: checkInDto(view.view) };
    case 'checkOut':
      return { kind: 'checkOut', view: checkOutDto(view.view) };
    case 'otPunch':
      return { kind: 'otPunch', view: otPunchDto(view.view) };
    case 'explanation':
      return { kind: 'explanation', view: explanationDto(view.view) };
    case 'approval':
      return { kind: 'approval', view: approvalDto(view.view) };
    case 'exportReady':
    case 'notice':
      return view;
    default:
      return assertNever(view);
  }
}

export function toActionDto(r: ActionResult): ActionResultDto {
  return r.kind === 'view' ? { kind: 'view', view: toDto(r.view) } : r;
}

/** Thêm một `kind` vào `View` mà quên xử lý ở `toDto` thì dòng này không biên dịch được. */
function assertNever(x: never): never {
  throw new Error(`View không hỗ trợ: ${JSON.stringify(x)}`);
}
