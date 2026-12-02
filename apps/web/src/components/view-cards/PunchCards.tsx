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
  `${shiftLabel(shift).charAt(0).toUpperCase() + shiftLabel(shift).slice(1)} ${kind === 'checkIn' ? 'Check-in' : 'Check-out'}`;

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
    <form onSubmit={submit} className="flex flex-col gap-3 rounded-lg border bg-muted/30 p-3.5">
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
      <Button type="submit" size="sm" className="self-start" {...busyProps(act, 'reason')}>
        Submit reason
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
        <span className="size-1.5 rounded-full bg-primary-ink" aria-hidden="true" />
        Open
      </Badge>
    ) : s.kind === 'done' ? (
      <Badge variant="success">
        <CheckCircle2Icon aria-hidden="true" />
        Recorded
      </Badge>
    ) : (
      <Badge variant="destructive">
        <AlertTriangleIcon aria-hidden="true" />
        Expired
      </Badge>
    );

  const cardTone =
    s.kind === 'open'
      ? 'border-primary-edge ring-1 ring-primary-edge/20'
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
            {s.inAt !== null && <Mark size="small" label="Checked in at" iso={s.inAt} />}
            {s.outAt !== null && <Mark size="small" label="Left early at" iso={s.outAt} />}
          </div>
        )}

        {s.kind === 'open' && (
          <>
            <p className="text-sm text-muted-foreground">Click to record your shift check-in.</p>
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
              <Mark label="Checked in at" iso={s.inAt} className="[&_time]:text-success-soft-foreground" />
            </div>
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
      Recheck
    </Button>
  );

  switch (lw.status) {
    case 'Có':
      return (
        <div className="rounded-lg border bg-muted/35 p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <ClipboardListIcon className="size-3.5 text-primary-ink" aria-hidden="true" />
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

export function CheckOutCard({ view: v, act }: { view: CheckOutViewDto; act: Act }) {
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
      <Badge variant="success">
        <CheckCircle2Icon aria-hidden="true" />
        Recorded
      </Badge>
    ) : (
      <Badge variant="destructive">
        <AlertTriangleIcon aria-hidden="true" />
        Expired
      </Badge>
    );

  const cardTone =
    s.kind === 'open'
      ? 'border-primary-edge ring-1 ring-primary-edge/20'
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
            {s.outAt !== null && <Mark size="small" label="Checked out at" iso={s.outAt} />}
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
                Check logwork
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
              Confirm check-out
            </Button>
          </>
        )}

        {s.kind === 'choices' && (
          <div className="flex flex-col gap-3">
            <p className="text-sm font-medium text-foreground">It is past 18:00. Choose one of the two options:</p>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <Button
                size="lg"
                variant="outline"
                className="w-full"
                onClick={() => act.run('forgot', { ...base, choice: 'forgot' })}
                {...busyProps(act, 'forgot')}
              >
                Forgot to punch
              </Button>
              <Button
                size="lg"
                className="w-full"
                onClick={() => act.run('actual', { ...base, choice: 'actual' })}
                {...busyProps(act, 'actual')}
              >
                Record actual check-out
              </Button>
            </div>
          </div>
        )}

        {s.kind === 'done' && (
          <div className="flex flex-col gap-3">
            <div className="rounded-lg border border-success-border/60 bg-success-soft/40 px-3.5 py-2.5">
              <Mark label="Checked out at" iso={s.outAt} className="[&_time]:text-success-soft-foreground" />
            </div>
            <LogworkBlock v={v} act={act} />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
