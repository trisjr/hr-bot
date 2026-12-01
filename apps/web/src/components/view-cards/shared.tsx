import type { RequestType, ShiftName } from '@hr-bot/contract';

import { formatDate, formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';

/** Gửi một lượt bấm tới `/api/actions`. `busy` là khóa nút đang gửi; mọi nút khác khóa chung cho tới khi xong. */
export interface Act {
  busy: string | null;
  run: (key: string, fields: Record<string, string>) => void;
}

/** Thuộc tính khóa/xoay của nút có khóa `key`. */
export function busyProps(act: Act, key: string) {
  return { loading: act.busy === key, disabled: act.busy !== null };
}

export const shiftLabel = (shift: ShiftName) => (shift === 'Sáng' ? 'sáng' : 'chiều');

/** Dòng "Ngày dd/mm/yyyy" dưới tiêu đề thẻ chấm công. */
export const dateLine = (workDate: string) => `Ngày ${formatDate(workDate)}`;

/** Nhãn ngắn cho badge loại đơn (tránh lặp nguyên văn tiêu đề dài bên dưới). */
export const REQUEST_SHORT_LABEL: Record<RequestType, string> = {
  LATE_GRACE: 'Ân hạn đi muộn',
  MISSING_PUNCH: 'Thiếu mốc công',
  NO_LOGWORK: 'Thiếu logwork',
  OT: 'Đăng ký OT',
  LATE_NOTICE: 'Báo đi muộn',
};

/** Màu badge ngữ nghĩa nhất quán cho từng loại đơn HR trong toàn ứng dụng. */
export function requestTypeBadgeVariant(
  type: RequestType,
): 'warning' | 'destructive' | 'info' | 'primary' | 'secondary' {
  switch (type) {
    case 'LATE_GRACE':
      return 'warning';
    case 'MISSING_PUNCH':
      return 'destructive';
    case 'NO_LOGWORK':
      return 'info';
    case 'OT':
      return 'primary';
    case 'LATE_NOTICE':
      return 'secondary';
  }
}

/** Hiển thị một mốc giờ đã ghi nhận, luôn dùng `tabular-nums` và không bao giờ hiện "Invalid Date". */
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
    <p className={cn('flex flex-wrap items-baseline gap-x-2 text-sm', className)}>
      <span className="font-medium text-muted-foreground">{label}</span>{' '}
      <time
        dateTime={iso ?? undefined}
        className={cn(
          'font-bold tracking-tight tabular-nums',
          size === 'large' ? 'text-2xl text-foreground sm:text-3xl' : 'text-base text-foreground',
        )}
      >
        {formatTime(iso)}
      </time>
    </p>
  );
}
