import type { ShiftName } from '@hr-bot/contract';

import { cn } from '@/lib/utils';
import { formatDate, formatTime } from '@/lib/format';

/** Gửi một lượt bấm. `busy` là khóa của nút đang gửi; mọi nút khóa chung cho tới khi xong. */
export interface Act {
  busy: string | null;
  run: (key: string, fields: Record<string, string>) => void;
}

/** Thuộc tính của nút có khóa `key`: nút đang gửi hiện vòng quay, các nút khác bị khóa. */
export function busyProps(act: Act, key: string) {
  return { loading: act.busy === key, disabled: act.busy !== null };
}

export const shiftLabel = (shift: ShiftName) => (shift === 'Sáng' ? 'sáng' : 'chiều');

/** Dòng "Ngày dd/mm/yyyy" dưới tiêu đề thẻ. */
export const dateLine = (workDate: string) => `Ngày ${formatDate(workDate)}`;

/**
 * Một mốc giờ đã ghi: nhãn rồi con số giờ lớn, hẹp (dấu ấn của thẻ chấm công).
 * `iso` thiếu hoặc sai thì hiện "—", không bao giờ "Invalid Date".
 */
export function Mark({
  label,
  iso,
  size = 'large',
  className,
}: {
  label: string;
  iso: string | null;
  size?: 'large' | 'small';
  className?: string;
}) {
  return (
    <p className={cn('flex flex-wrap items-baseline gap-x-2', className)}>
      <span className="font-semibold">{label}</span>{' '}
      <time
        dateTime={iso ?? undefined}
        className={cn('font-display font-bold tabular-nums', size === 'large' ? 'text-time' : 'text-xl')}
      >
        {formatTime(iso)}
      </time>
    </p>
  );
}
