import type { DayFact } from '../facts.js';
import { LABELS } from '../labels.js';
import { pendingOverHours, type PendingItem } from './pending.js';
import { onTimeRate } from './rates.js';
import { repeatViolators } from './violations.js';

export type HotspotRule =
  | 'UNIT_ON_TIME_DECLINING'
  | 'HEAD_PENDING_OVER_24H'
  | 'REPEAT_VIOLATOR_2_WEEKS';

export interface Hotspot {
  rule: HotspotRule;
  unit: string | null;
  /** Số đơn (quy tắc 2) hoặc số người (quy tắc 3); 0 với quy tắc 1. Không có tên người. */
  count: number;
  text: string;
  suggestion: string;
}

const unitLabel = (unit: string | null) => unit ?? LABELS.common.noUnit;
const tenths = (value: number) => Math.round(value * 1000);

export interface HotspotInput {
  /** Tuần −2, −1 và tuần hiện tại. */
  weeks: [DayFact[], DayFact[], DayFact[]];
  pending: PendingItem[];
  now: Date;
}

/** Đúng 3 quy tắc cố định của design 11. */
export function findHotspots({ weeks, pending, now }: HotspotInput): Hotspot[] {
  const [w2, w1, w0] = weeks;
  const H = LABELS.hotspots;
  const out: Hotspot[] = [];

  // 1. On-time Rate của Unit giảm chặt qua cả 3 tuần; cả 3 tuần phải có dữ liệu.
  const units = [...new Set([...w2, ...w1, ...w0].map((f) => f.unit).filter((u): u is string => u !== null))].sort();
  for (const unit of units) {
    const rates = [w2, w1, w0].map((facts) => onTimeRate(facts.filter((f) => f.unit === unit)).value);
    const [r2, r1, r0] = rates;
    if (r2 == null || r1 == null || r0 == null) continue;
    if (tenths(r2) > tenths(r1) && tenths(r1) > tenths(r0)) {
      out.push({
        rule: 'UNIT_ON_TIME_DECLINING',
        unit,
        count: 0,
        text: H.UNIT_ON_TIME_DECLINING.text(unit),
        suggestion: H.UNIT_ON_TIME_DECLINING.suggestion(unit),
      });
    }
  }

  // 2. Head để đơn chờ quá 24 giờ, theo Unit của Head.
  const overdue = new Map<string | null, number>();
  for (const item of pendingOverHours(pending, now, 24)) {
    overdue.set(item.approverUnit, (overdue.get(item.approverUnit) ?? 0) + 1);
  }
  for (const [unit, count] of [...overdue].sort((a, b) => unitLabel(a[0]).localeCompare(unitLabel(b[0])))) {
    out.push({
      rule: 'HEAD_PENDING_OVER_24H',
      unit,
      count,
      text: H.HEAD_PENDING_OVER_24H.text(unitLabel(unit), count),
      suggestion: H.HEAD_PENDING_OVER_24H.suggestion(unitLabel(unit)),
    });
  }

  // 3. Repeat Violator ở cả tuần hiện tại và tuần −1. Chỉ ghi số người theo Unit, không ghi tên.
  const lastWeek = new Set(repeatViolators(w1).map((v) => v.personnelId));
  const repeated = new Map<string | null, number>();
  for (const v of repeatViolators(w0)) {
    if (lastWeek.has(v.personnelId)) repeated.set(v.unit, (repeated.get(v.unit) ?? 0) + 1);
  }
  for (const [unit, count] of [...repeated].sort((a, b) => unitLabel(a[0]).localeCompare(unitLabel(b[0])))) {
    out.push({
      rule: 'REPEAT_VIOLATOR_2_WEEKS',
      unit,
      count,
      text: H.REPEAT_VIOLATOR_2_WEEKS.text(unitLabel(unit), count),
      suggestion: H.REPEAT_VIOLATOR_2_WEEKS.suggestion(unitLabel(unit)),
    });
  }

  return out;
}
