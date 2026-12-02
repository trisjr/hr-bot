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
import { useState, type FormEvent, type ReactNode } from 'react';

import { FormField } from '@/components/FormField';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { EXPIRED_TEXT } from '@/lib/labels';
import { cn } from '@/lib/utils';
import { busyProps, dateLine, Mark, shiftLabel, type Act, type PunchTone } from './shared';

/** Tiêu đề thẻ chấm công, dùng chung với khối "chưa mở" của trang Hôm nay. */
export const punchTitle = (kind: 'checkIn' | 'checkOut', shift: 'Sáng' | 'Chiều') =>
  `${shiftLabel(shift).charAt(0).toUpperCase() + shiftLabel(shift).slice(1)} ${kind === 'checkIn' ? 'Check-in' : 'Check-out'}`;

const DOT: Record<PunchTone, string> = {
  recorded: 'bg-info',
  open: 'bg-primary-ink',
  upcoming: 'border-[1.5px] border-muted-foreground',
  expired: 'bg-destructive',
};

/** Dòng đầu của một mốc trong panel ca (trang Hôm nay): chấm trạng thái, tiêu đề, giá trị bên phải. */
export function PunchHead({ title, tone, children }: { title: string; tone: PunchTone; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
      <div className="flex min-w-0 items-center gap-2.5">
        <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', DOT[tone])} />
        <h2 className="font-display text-[15px] leading-snug font-semibold whitespace-nowrap">{title}</h2>
      </div>
      {children !== undefined && <div className="ml-auto">{children}</div>}
    </div>
  );
}

/** Dòng hết hạn trong panel ca, thẳng hàng với tiêu đề (bỏ qua chấm trạng thái). */
function ExpiredHead({ title }: { title: string }) {
  return (
    <div className="flex flex-col gap-1">
      <PunchHead title={title} tone="expired" />
      <p className="pl-4.5 text-sm font-medium text-destructive">{EXPIRED_TEXT}</p>
    </div>
  );
}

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
            <p>You are {late.lateMinutes} minutes late. Enter a reason to request grace from Admin (optional).</p>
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
                ? `You are ${late.lateMinutes} minutes late. Arrivals 30+ minutes late are not eligible for grace.`
                : `You are ${late.lateMinutes} minutes late. You have already used your weekly grace allowance.`}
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
                ? `You are ${late.lateMinutes} minutes late. A grace request was sent to Admin using your late notice.`
                : `You are ${late.lateMinutes} minutes late. Your reason has been sent to Admin for grace approval.`}
            </p>
          </AlertDescription>
        </Alert>
      );
    case 'reasonSkipped':
      return (
        <p className="rounded-md bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
          You are {late.lateMinutes} minutes late. No reason provided, so no grace request was sent.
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
    <form onSubmit={submit} className="flex flex-col gap-3 rounded-md border bg-muted/30 p-3.5">
      <FormField label="Reason for being late" counter={`${reason.length}/500`}>
        <Textarea
          name="reason"
          maxLength={500}
          rows={3}
          placeholder="Briefly explain why you are late for Admin grace review..."
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </FormField>
      <Button type="submit" size="lg" className="self-start" {...busyProps(act, 'reason')}>
        Submit reason
      </Button>
    </form>
  );
}

/**
 * Thẻ Check-in. `inPanel`: dựng như một mốc trong panel ca của trang Hôm nay (không khung riêng; mốc đã ghi gọn
 * một dòng, chỉ mở rộng khi còn thao tác hoặc thông báo).
 */
export function CheckInCard({ view: v, act, inPanel = false }: { view: CheckInViewDto; act: Act; inPanel?: boolean }) {
  const title = punchTitle('checkIn', v.shift);
  const base = { verb: 'punch', personnelId: v.personnelId, workDate: v.workDate, shift: v.shift, card: 'CHECK_IN' };
  const s = v.state;

  const badge =
    s.kind === 'open' ? (
      <Badge variant="primary">
        <span className="size-1.5 rounded-full bg-primary-ink" aria-hidden="true" />
        Open
      </Badge>
    ) : s.kind === 'done' ? (
      <Badge variant="info">
        <CheckCircle2Icon aria-hidden="true" />
        Recorded
      </Badge>
    ) : (
      <Badge variant="destructive">
        <AlertTriangleIcon aria-hidden="true" />
        Expired
      </Badge>
    );

  const checkIn = (
    <>
      <p className="text-sm text-muted-foreground">Click to record your shift check-in.</p>
      <Button size="punch" onClick={() => act.run('confirm', { ...base, choice: 'confirm' })} {...busyProps(act, 'confirm')}>
        <LogInIcon aria-hidden="true" />
        Check-in
      </Button>
    </>
  );

  const doneDetails = s.kind === 'done' && (
    <>
      <LateBlock late={s.late} />
      {s.late.kind === 'askReason' && <LateReasonForm v={v} act={act} />}
      {s.outAt !== null ? (
        <Mark size="small" label="Left early at" iso={s.outAt} />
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
            Leave early
          </Button>
        )
      )}
    </>
  );

  const expiredMarks = s.kind === 'expired' && (
    <>
      {s.inAt !== null && <Mark size="small" label="Checked in at" iso={s.inAt} />}
      {s.outAt !== null && <Mark size="small" label="Left early at" iso={s.outAt} />}
    </>
  );

  if (inPanel) {
    return (
      <div className={cn('flex flex-col gap-3 px-3.5', s.kind === 'open' ? 'py-3.5' : 'py-2.5')}>
        {s.kind === 'open' && (
          <>
            <PunchHead title={title} tone="open" />
            {checkIn}
          </>
        )}
        {s.kind === 'done' && (
          <>
            <PunchHead title={title} tone="recorded">
              <Mark size="small" label="Checked in at" iso={s.inAt} className="text-[13px] [&_time]:text-info" />
            </PunchHead>
            {doneDetails}
          </>
        )}
        {s.kind === 'expired' && (
          <>
            <ExpiredHead title={title} />
            {expiredMarks}
          </>
        )}
      </div>
    );
  }

  const cardTone =
    s.kind === 'open' ? 'border-primary-edge' : s.kind === 'done' ? 'border-info-border' : 'border-destructive-border';

  return (
    <Card className={cn('gap-4 py-5', cardTone)}>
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
            {expiredMarks}
          </div>
        )}

        {s.kind === 'open' && checkIn}

        {s.kind === 'done' && (
          <div className="flex flex-col gap-3">
            <div className="rounded-md border border-info-border bg-info-soft px-3.5 py-2.5">
              <Mark label="Checked in at" iso={s.inAt} className="[&_time]:text-info-soft-foreground" />
            </div>
            {doneDetails}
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
      size="lg"
      className="w-full"
      onClick={() => act.run('recheck', { verb: 'recheckLogwork', personnelId: v.personnelId, workDate: v.workDate })}
      {...busyProps(act, 'recheck')}
    >
      <RefreshCwIcon aria-hidden="true" />
      Recheck
    </Button>
  );

  switch (lw.status) {
    case 'Có':
      return (
        <div className="rounded-md border bg-muted/35 p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <ClipboardListIcon className="size-3.5 text-info" aria-hidden="true" />
              Today's logwork:
            </p>
            <Badge variant="outline" className="text-[11px] tabular-nums">
              {lw.lines.length} {lw.lines.length === 1 ? 'item' : 'items'}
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
                [WARNING] No ClickUp logwork found for you today. Please update your task and click Recheck.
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
              <p>Bot could not read your ClickUp logwork. This will not count as a violation.</p>
            </AlertDescription>
          </Alert>
          {recheck}
        </div>
      );
  }
}

const CHOICE = 'px-3 text-base leading-tight text-balance whitespace-normal';

/** Thẻ Check-out. `inPanel` như ở `CheckInCard`; `autoFilled` gắn nhãn "Auto-filled" cạnh giờ Out trong panel ca. */
export function CheckOutCard({
  view: v,
  act,
  inPanel = false,
  autoFilled = false,
}: {
  view: CheckOutViewDto;
  act: Act;
  inPanel?: boolean;
  autoFilled?: boolean;
}) {
  const title = punchTitle('checkOut', v.shift);
  const base = { verb: 'punch', personnelId: v.personnelId, workDate: v.workDate, shift: v.shift, card: 'CHECK_OUT' };
  const s = v.state;

  const badge =
    s.kind === 'open' ? (
      <Badge variant="primary">
        <span className="size-1.5 rounded-full bg-primary-ink" aria-hidden="true" />
        Open
      </Badge>
    ) : s.kind === 'choices' ? (
      <Badge variant="warning">
        <ClockAlertIcon aria-hidden="true" />
        Needs confirmation
      </Badge>
    ) : s.kind === 'done' ? (
      <Badge variant="info">
        <CheckCircle2Icon aria-hidden="true" />
        Recorded
      </Badge>
    ) : (
      <Badge variant="destructive">
        <AlertTriangleIcon aria-hidden="true" />
        Expired
      </Badge>
    );

  const autoFilledBadge = autoFilled && <Badge variant="outline">Auto-filled</Badge>;

  const checkOut = (
    <>
      {v.shift === 'Chiều' && v.logwork === null ? (
        <Button
          variant="outline"
          size="lg"
          className="w-full"
          onClick={() => act.run('recheck', { verb: 'recheckLogwork', personnelId: v.personnelId, workDate: v.workDate })}
          {...busyProps(act, 'recheck')}
        >
          <ClipboardListIcon aria-hidden="true" />
          Check logwork
        </Button>
      ) : (
        <LogworkBlock v={v} act={act} />
      )}
      <Button size="punch" onClick={() => act.run('confirm', { ...base, choice: 'confirm' })} {...busyProps(act, 'confirm')}>
        <LogOutIcon aria-hidden="true" />
        Confirm check-out
      </Button>
    </>
  );

  const choices = (
    <div className="flex flex-col gap-3">
      <p className="text-sm font-medium text-foreground">It is past 18:00. Choose one of the two options:</p>
      {/* Hai lựa chọn đứng cạnh nhau cho cả hai nằm trên thanh điều hướng dưới của điện thoại; nhãn được xuống dòng. */}
      <div className="grid grid-cols-2 gap-2.5">
        <Button
          size="punch"
          variant="outline"
          className={CHOICE}
          onClick={() => act.run('forgot', { ...base, choice: 'forgot' })}
          {...busyProps(act, 'forgot')}
        >
          Forgot to punch
        </Button>
        <Button
          size="punch"
          className={CHOICE}
          onClick={() => act.run('actual', { ...base, choice: 'actual' })}
          {...busyProps(act, 'actual')}
        >
          Record actual check-out
        </Button>
      </div>
    </div>
  );

  if (inPanel) {
    return (
      <div
        className={cn('flex flex-col gap-3 px-3.5', s.kind === 'open' || s.kind === 'choices' ? 'py-3.5' : 'py-2.5')}
      >
        {s.kind === 'open' && <PunchHead title={title} tone="open" />}
        {s.kind === 'choices' && (
          // Badge này dài, đặt hẳn dưới tiêu đề thay vì để rớt dòng lệch phải.
          <div className="flex flex-col gap-1.5">
            <PunchHead title={title} tone="open" />
            <div className="pl-4.5">{badge}</div>
          </div>
        )}
        {s.kind === 'open' && checkOut}
        {s.kind === 'choices' && choices}
        {s.kind === 'done' && (
          <>
            <PunchHead title={title} tone="recorded">
              <div className="flex items-center gap-2">
                <Mark size="small" label="Checked out at" iso={s.outAt} className="text-[13px] [&_time]:text-info" />
                {autoFilledBadge}
              </div>
            </PunchHead>
            <LogworkBlock v={v} act={act} />
          </>
        )}
        {s.kind === 'expired' && (
          <>
            <ExpiredHead title={title} />
            {s.outAt !== null && (
              <div className="flex items-center gap-2">
                <Mark size="small" label="Checked out at" iso={s.outAt} />
                {autoFilledBadge}
              </div>
            )}
          </>
        )}
      </div>
    );
  }

  const cardTone =
    s.kind === 'open'
      ? 'border-primary-edge'
      : s.kind === 'choices'
        ? 'border-warning-border'
        : s.kind === 'done'
          ? 'border-info-border'
          : 'border-destructive-border';

  return (
    <Card className={cn('gap-4 py-5', cardTone)}>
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
            {s.outAt !== null && <Mark size="small" label="Checked out at" iso={s.outAt} />}
          </div>
        )}

        {s.kind === 'open' && checkOut}

        {s.kind === 'choices' && choices}

        {s.kind === 'done' && (
          <div className="flex flex-col gap-3">
            <div className="rounded-md border border-info-border bg-info-soft px-3.5 py-2.5">
              <Mark label="Checked out at" iso={s.outAt} className="[&_time]:text-info-soft-foreground" />
            </div>
            <LogworkBlock v={v} act={act} />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
