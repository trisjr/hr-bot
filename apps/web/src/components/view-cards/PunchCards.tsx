import type { CheckInViewDto, CheckOutViewDto, LatePromptDto } from '@hr-bot/contract';
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  ClockAlertIcon,
  ClipboardListIcon,
  LogInIcon,
  LogOutIcon,
  RefreshCwIcon,
  SunriseIcon,
  SunsetIcon,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';

import { FormField } from '@/components/FormField';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { EXPIRED_TEXT } from '@/lib/labels';
import { cn } from '@/lib/utils';
import { busyProps, dateLine, Mark, shiftLabel, type Act } from './shared';

/** Tiêu đề thẻ chấm công, dùng chung với khối "chưa mở" của trang Hôm nay. */
export const punchTitle = (kind: 'checkIn' | 'checkOut', shift: 'Sáng' | 'Chiều') =>
  `${kind === 'checkIn' ? 'Check-in' : 'Check-out'} ${shiftLabel(shift)}`;

function ShiftIcon({ shift, active }: { shift: 'Sáng' | 'Chiều'; active?: boolean }) {
  const Icon = shift === 'Sáng' ? SunriseIcon : SunsetIcon;
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex size-8 shrink-0 items-center justify-center rounded-lg border',
        active
          ? 'border-primary-border bg-primary-soft text-primary-soft-foreground'
          : 'border-border bg-muted text-muted-foreground',
      )}
    >
      <Icon className="size-4" />
    </span>
  );
}

function LateBlock({ late }: { late: LatePromptDto }) {
  switch (late.kind) {
    case 'none':
      return null;
    case 'askReason':
      return (
        <Alert variant="warning" role="status">
          <AlertTriangleIcon aria-hidden="true" />
          <AlertDescription>
            <p>Bạn vào muộn {late.lateMinutes} phút. Nhập lý do để gửi Admin xin ân hạn (có thể để trống).</p>
          </AlertDescription>
        </Alert>
      );
    case 'ineligible':
      return (
        <Alert variant="warning" role="status">
          <AlertTriangleIcon aria-hidden="true" />
          <AlertDescription>
            <p>
              {late.why === 'TOO_LATE'
                ? `Bạn vào muộn ${late.lateMinutes} phút. Muộn từ 30 phút trở lên nên không xin được ân hạn.`
                : `Bạn vào muộn ${late.lateMinutes} phút. Tuần này bạn đã dùng ân hạn nên không xin thêm được.`}
            </p>
          </AlertDescription>
        </Alert>
      );
    case 'graceRequested':
      return (
        <Alert variant="info" role="status">
          <CheckCircle2Icon aria-hidden="true" />
          <AlertDescription>
            <p>
              {late.preNotified
                ? `Bạn vào muộn ${late.lateMinutes} phút. Đã gửi đơn xin ân hạn cho Admin theo lời báo trước.`
                : `Bạn vào muộn ${late.lateMinutes} phút. Đã gửi lý do cho Admin duyệt ân hạn.`}
            </p>
          </AlertDescription>
        </Alert>
      );
    case 'reasonSkipped':
      return (
        <p className="rounded-md bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
          Bạn vào muộn {late.lateMinutes} phút. Không có lý do nên không gửi đơn xin ân hạn.
        </p>
      );
  }
}

function LateReasonForm({ v, act }: { v: CheckInViewDto; act: Act }) {
  const [reason, setReason] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    act.run('reason', { verb: 'lateReason', personnelId: v.personnelId, workDate: v.workDate, shift: v.shift, reason });
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-3 rounded-lg border bg-muted/30 p-3.5">
      <FormField label="Lý do đi muộn" counter={`${reason.length}/500`}>
        <Textarea
          name="reason"
          maxLength={500}
          rows={3}
          placeholder="Nhập lý do ngắn gọn gửi Admin xem xét ân hạn..."
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </FormField>
      <Button type="submit" size="sm" className="self-start" {...busyProps(act, 'reason')}>
        Gửi lý do
      </Button>
    </form>
  );
}

export function CheckInCard({ view: v, act }: { view: CheckInViewDto; act: Act }) {
  const title = punchTitle('checkIn', v.shift);
  const base = { verb: 'punch', personnelId: v.personnelId, workDate: v.workDate, shift: v.shift, card: 'CHECK_IN' };
  const s = v.state;

  const badge =
    s.kind === 'open' ? (
      <Badge variant="primary">
        <span className="size-1.5 rounded-full bg-primary" aria-hidden="true" />
        Đang mở
      </Badge>
    ) : s.kind === 'done' ? (
      <Badge variant="success">
        <CheckCircle2Icon aria-hidden="true" />
        Đã ghi nhận
      </Badge>
    ) : (
      <Badge variant="destructive">
        <AlertTriangleIcon aria-hidden="true" />
        Hết hạn
      </Badge>
    );

  const cardTone =
    s.kind === 'open'
      ? 'border-primary/40 ring-1 ring-primary/15'
      : s.kind === 'done'
        ? 'border-success-border/70'
        : 'border-destructive-border/80';

  return (
    <Card className={cn('gap-4 py-5 shadow-2xs transition-shadow', cardTone)}>
      <CardHeader className="flex flex-row items-start justify-between gap-2 px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <ShiftIcon shift={v.shift} active={s.kind === 'open'} />
          <div className="min-w-0">
            <CardTitle className="text-[15px]">
              <h2 className="whitespace-nowrap">{title}</h2>
            </CardTitle>
            <CardDescription className="text-xs whitespace-nowrap">{dateLine(v.workDate)}</CardDescription>
          </div>
        </div>
        {badge}
      </CardHeader>

      <CardContent className="flex flex-1 flex-col justify-between gap-3.5 px-5">
        {s.kind === 'expired' && (
          <div className="flex flex-col gap-2.5">
            <Alert variant="destructive">
              <AlertTriangleIcon aria-hidden="true" />
              <AlertDescription>
                <p className="font-medium">{EXPIRED_TEXT}</p>
              </AlertDescription>
            </Alert>
            {s.inAt !== null && <Mark size="small" label="Đã check-in lúc" iso={s.inAt} />}
            {s.outAt !== null && <Mark size="small" label="Đã tan ca sớm lúc" iso={s.outAt} />}
          </div>
        )}

        {s.kind === 'open' && (
          <>
            <p className="text-sm text-muted-foreground">Bấm để ghi giờ vào ca.</p>
            <Button
              size="xl"
              className="mt-auto w-full"
              onClick={() => act.run('confirm', { ...base, choice: 'confirm' })}
              {...busyProps(act, 'confirm')}
            >
              <LogInIcon aria-hidden="true" />
              Check-in
            </Button>
          </>
        )}

        {s.kind === 'done' && (
          <div className="flex flex-col gap-3">
            <div className="rounded-lg border border-success-border/60 bg-success-soft/40 px-3.5 py-2.5">
              <Mark label="Đã check-in lúc" iso={s.inAt} className="[&_time]:text-success-soft-foreground" />
            </div>
            <LateBlock late={s.late} />
            {s.late.kind === 'askReason' && <LateReasonForm v={v} act={act} />}
            {s.outAt !== null ? (
              <Mark size="small" label="Đã tan ca sớm lúc" iso={s.outAt} />
            ) : (
              s.canLeaveEarly && (
                <Button
                  variant="outline"
                  size="lg"
                  className="w-full"
                  onClick={() => act.run('early', { ...base, choice: 'early' })}
                  {...busyProps(act, 'early')}
                >
                  <LogOutIcon aria-hidden="true" />
                  Tan ca sớm
                </Button>
              )
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/** Chỉ Check-out chiều; màn 2 lựa chọn sau 18:00 không hiện logwork (spec mục 8). */
function LogworkBlock({ v, act }: { v: CheckOutViewDto; act: Act }) {
  const lw = v.logwork;
  if (v.shift !== 'Chiều' || lw === null || v.state.kind === 'choices') return null;

  const recheck = (
    <Button
      variant="outline"
      size="sm"
      className="w-full"
      onClick={() => act.run('recheck', { verb: 'recheckLogwork', personnelId: v.personnelId, workDate: v.workDate })}
      {...busyProps(act, 'recheck')}
    >
      <RefreshCwIcon aria-hidden="true" />
      Kiểm tra lại
    </Button>
  );

  switch (lw.status) {
    case 'Có':
      return (
        <div className="rounded-lg border bg-muted/35 p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <ClipboardListIcon className="size-3.5 text-primary" aria-hidden="true" />
              Logwork hôm nay:
            </p>
            <Badge variant="outline" className="text-[11px] tabular-nums">
              {lw.lines.length} mục
            </Badge>
          </div>
          <ul className="flex flex-col gap-1.5 text-xs text-muted-foreground">
            {lw.lines.map((l, i) => (
              <li key={i} className="leading-relaxed">
                {`[${l.time}] ${l.category} — ${l.content}${l.status ? ` (${l.status})` : ''}`}
              </li>
            ))}
          </ul>
        </div>
      );
    case 'Không':
      return (
        <div className="flex flex-col gap-2.5">
          <Alert variant="warning" role="status">
            <AlertTriangleIcon aria-hidden="true" />
            <AlertDescription>
              <p>
                [CẢNH BÁO] Hôm nay hệ thống chưa ghi nhận logwork của bạn trên ClickUp. Vui lòng cập nhật task rồi bấm
                Kiểm tra lại.
              </p>
            </AlertDescription>
          </Alert>
          {recheck}
        </div>
      );
    case 'Lỗi đọc':
      return (
        <div className="flex flex-col gap-2.5">
          <Alert variant="info" role="status">
            <AlertDescription>
              <p>Bot chưa đọc được logwork trên ClickUp. Việc này không tính là vi phạm của bạn.</p>
            </AlertDescription>
          </Alert>
          {recheck}
        </div>
      );
  }
}

export function CheckOutCard({ view: v, act }: { view: CheckOutViewDto; act: Act }) {
  const title = punchTitle('checkOut', v.shift);
  const base = { verb: 'punch', personnelId: v.personnelId, workDate: v.workDate, shift: v.shift, card: 'CHECK_OUT' };
  const s = v.state;

  const badge =
    s.kind === 'open' ? (
      <Badge variant="primary">
        <span className="size-1.5 rounded-full bg-primary" aria-hidden="true" />
        Đang mở
      </Badge>
    ) : s.kind === 'choices' ? (
      <Badge variant="warning">
        <ClockAlertIcon aria-hidden="true" />
        Cần xác nhận
      </Badge>
    ) : s.kind === 'done' ? (
      <Badge variant="success">
        <CheckCircle2Icon aria-hidden="true" />
        Đã ghi nhận
      </Badge>
    ) : (
      <Badge variant="destructive">
        <AlertTriangleIcon aria-hidden="true" />
        Hết hạn
      </Badge>
    );

  const cardTone =
    s.kind === 'open'
      ? 'border-primary/40 ring-1 ring-primary/15'
      : s.kind === 'choices'
        ? 'border-warning-border ring-1 ring-warning/15'
        : s.kind === 'done'
          ? 'border-success-border/70'
          : 'border-destructive-border/80';

  return (
    <Card className={cn('gap-4 py-5 shadow-2xs transition-shadow', cardTone)}>
      <CardHeader className="flex flex-row items-start justify-between gap-2 px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <ShiftIcon shift={v.shift} active={s.kind === 'open' || s.kind === 'choices'} />
          <div className="min-w-0">
            <CardTitle className="text-[15px]">
              <h2 className="whitespace-nowrap">{title}</h2>
            </CardTitle>
            <CardDescription className="text-xs whitespace-nowrap">{dateLine(v.workDate)}</CardDescription>
          </div>
        </div>
        {badge}
      </CardHeader>

      <CardContent className="flex flex-1 flex-col justify-between gap-3.5 px-5">
        {s.kind === 'expired' && (
          <div className="flex flex-col gap-2.5">
            <Alert variant="destructive">
              <AlertTriangleIcon aria-hidden="true" />
              <AlertDescription>
                <p className="font-medium">{EXPIRED_TEXT}</p>
              </AlertDescription>
            </Alert>
            {s.outAt !== null && <Mark size="small" label="Đã check-out lúc" iso={s.outAt} />}
          </div>
        )}

        {s.kind === 'open' && (
          <>
            {v.shift === 'Chiều' && v.logwork === null ? (
              <Button
                variant="outline"
                size="sm"
                className="w-full"
                onClick={() => act.run('recheck', { verb: 'recheckLogwork', personnelId: v.personnelId, workDate: v.workDate })}
                {...busyProps(act, 'recheck')}
              >
                <ClipboardListIcon aria-hidden="true" />
                Kiểm tra logwork
              </Button>
            ) : (
              <LogworkBlock v={v} act={act} />
            )}
            <Button
              size="xl"
              className="mt-auto w-full"
              onClick={() => act.run('confirm', { ...base, choice: 'confirm' })}
              {...busyProps(act, 'confirm')}
            >
              <LogOutIcon aria-hidden="true" />
              Xác nhận check-out
            </Button>
          </>
        )}

        {s.kind === 'choices' && (
          <div className="flex flex-col gap-3">
            <p className="text-sm font-medium text-foreground">Đã qua 18:00. Chọn một trong hai lựa chọn:</p>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <Button
                size="lg"
                variant="outline"
                className="w-full"
                onClick={() => act.run('forgot', { ...base, choice: 'forgot' })}
                {...busyProps(act, 'forgot')}
              >
                Quên bấm
              </Button>
              <Button
                size="lg"
                className="w-full"
                onClick={() => act.run('actual', { ...base, choice: 'actual' })}
                {...busyProps(act, 'actual')}
              >
                Ghi giờ ra thực tế
              </Button>
            </div>
          </div>
        )}

        {s.kind === 'done' && (
          <div className="flex flex-col gap-3">
            <div className="rounded-lg border border-success-border/60 bg-success-soft/40 px-3.5 py-2.5">
              <Mark label="Đã check-out lúc" iso={s.outAt} className="[&_time]:text-success-soft-foreground" />
            </div>
            <LogworkBlock v={v} act={act} />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
