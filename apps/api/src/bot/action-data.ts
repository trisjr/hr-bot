import { z } from 'zod';
import type { ShiftName } from '../shared/model/attendance.js';
import { parseLocalDate, parseLocalTime, type LocalDate, type LocalTime } from '../shared/time.js';

export type PunchSlot = 'inMorning' | 'outMorning' | 'inAfternoon' | 'outAfternoon';

export type ActionData =
  | {
      verb: 'punch';
      personnelId: string;
      workDate: LocalDate;
      card: 'CHECK_IN' | 'CHECK_OUT';
      shift: ShiftName;
      choice: 'confirm' | 'early' | 'forgot' | 'actual';
    }
  | { verb: 'otPunch'; personnelId: string; requestId: string; punch: 'In' | 'Out' }
  | { verb: 'lateReason'; personnelId: string; workDate: LocalDate; shift: ShiftName; reason: string }
  | { verb: 'recheckLogwork'; personnelId: string; workDate: LocalDate }
  | {
      verb: 'explain';
      personnelId: string;
      workDate: LocalDate;
      requestType: 'MISSING_PUNCH' | 'NO_LOGWORK';
      shift: ShiftName | null;
      reasonChoice: string;
      note: string;
    }
  | {
      verb: 'decide';
      requestId: string;
      decision: 'approve' | 'reject';
      note: string;
      from: 'approval' | 'report';
    }
  | { verb: 'lateNotice'; workDate: LocalDate; shift: ShiftName; reason: string }
  | { verb: 'otRequest'; workDate: LocalDate; start: LocalTime; end: LocalTime; reason: string }
  | {
      verb: 'proxy';
      mode: 'one' | 'all';
      personnelId: string | null;
      slot: PunchSlot;
      workDate: LocalDate;
      time: LocalTime;
      reason: string;
    };

export type ActionVerb = ActionData['verb'];

/** Dữ liệu đặt sẵn trên nút: `verb` và các trường cố định; phần còn lại đến từ ô nhập. */
type Seed<T> = T extends { verb: infer V } ? { verb: V } & Partial<Omit<T, 'verb'>> : never;
export type ActionSeed = Seed<ActionData>;

function parsed<T>(parse: (s: string) => T) {
  return z.string().transform((s, ctx) => {
    try {
      return parse(s);
    } catch {
      ctx.addIssue({ code: 'custom', message: 'sai định dạng' });
      return z.NEVER;
    }
  });
}

const localDate = parsed(parseLocalDate);
const localTime = parsed(parseLocalTime);
const shift = z.enum(['Sáng', 'Chiều']);
const id = z.string().min(1);
/** Ô nhập bỏ trống thì form trên site có thể không gửi khóa đó. */
const input = z.string().default('');
const optionalShift = z.preprocess((v) => (v === '' || v === undefined ? null : v), shift.nullable());
const optionalId = z.preprocess((v) => (v === '' || v === undefined ? null : v), id.nullable());

const schema = z.discriminatedUnion('verb', [
  z.object({
    verb: z.literal('punch'),
    personnelId: id,
    workDate: localDate,
    card: z.enum(['CHECK_IN', 'CHECK_OUT']),
    shift,
    choice: z.enum(['confirm', 'early', 'forgot', 'actual']),
  }),
  z.object({ verb: z.literal('otPunch'), personnelId: id, requestId: id, punch: z.enum(['In', 'Out']) }),
  z.object({ verb: z.literal('lateReason'), personnelId: id, workDate: localDate, shift, reason: input }),
  z.object({ verb: z.literal('recheckLogwork'), personnelId: id, workDate: localDate }),
  z.object({
    verb: z.literal('explain'),
    personnelId: id,
    workDate: localDate,
    requestType: z.enum(['MISSING_PUNCH', 'NO_LOGWORK']),
    shift: optionalShift,
    reasonChoice: input,
    note: input,
  }),
  z.object({
    verb: z.literal('decide'),
    requestId: id,
    decision: z.enum(['approve', 'reject']),
    note: input,
    from: z.enum(['approval', 'report']),
  }),
  z.object({ verb: z.literal('lateNotice'), workDate: localDate, shift, reason: input }),
  z.object({ verb: z.literal('otRequest'), workDate: localDate, start: localTime, end: localTime, reason: input }),
  z.object({
    verb: z.literal('proxy'),
    mode: z.enum(['one', 'all']),
    personnelId: optionalId,
    slot: z.enum(['inMorning', 'outMorning', 'inAfternoon', 'outAfternoon']),
    workDate: localDate,
    time: localTime,
    reason: input,
  }),
]);

export function parseActionData(verb: string, data: unknown): ActionData | null {
  const base = typeof data === 'object' && data !== null ? data : {};
  const result = schema.safeParse({ ...base, verb });
  return result.success ? result.data : null;
}
