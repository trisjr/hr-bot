import type { ApprovalViewDto } from '@hr-bot/contract';
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  CheckIcon,
  ClockIcon,
  PauseCircleIcon,
  RefreshCwIcon,
  RotateCcwIcon,
  ShieldAlertIcon,
  XCircleIcon,
  XIcon,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';

import { ChoiceRow, FormField } from '@/components/FormField';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Separator } from '@/components/ui/separator';
import { Textarea } from '@/components/ui/textarea';
import { formatDate, formatTime, initialsOf } from '@/lib/format';
import { Checkbox } from '@/components/ui/checkbox';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { absenceLabel, REQUEST_STATUS_LABELS, REQUEST_TITLE, SHIFT_LABELS, SLOT_LABELS } from '@/lib/labels';
import { cn } from '@/lib/utils';
import { busyProps, REQUEST_SHORT_LABEL, requestTypeBadgeVariant, type Act } from './shared';

type State = ApprovalViewDto['state'];
type Decided = Extract<State, { kind: 'decided' }>;

/** Nhãn quyết định chuẩn nghiệp vụ: "Accepted", "Rejected"; trạng thái khác giữ nguyên. */
const decidedVerb = (status: Decided['status']) => REQUEST_STATUS_LABELS[status];

function StatusBadge({ state }: { state: State }) {
  if (state.kind === 'pending') return <Badge variant="warning">{state.heldBy === null ? 'Open' : 'Pending'}</Badge>;
  if (state.kind === 'forbidden') return <Badge variant="secondary">View only</Badge>;
  if (state.status === 'Đã duyệt') return <Badge variant="success">Accepted</Badge>;
  if (state.status === 'Từ chối') return <Badge variant="destructive">Rejected</Badge>;
  return <Badge variant="secondary">{REQUEST_STATUS_LABELS[state.status]}</Badge>;
}

function PunchTile({ label, iso }: { label: string; iso: string | null }) {
  const text = formatTime(iso);
  const missing = text === '—';
  return (
    <div
      className={cn(
        'flex flex-col gap-1 rounded-lg border px-3 py-2.5',
        missing ? 'border-dashed bg-muted/30' : 'border-border bg-card',
      )}
    >
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className={cn('text-lg font-semibold tabular-nums', missing ? 'text-muted-foreground/70' : 'text-foreground')}>
        {text}
      </dd>
    </div>
  );
}

/** Hộp xác nhận từ chối đơn kèm ghi chú không bắt buộc (tối đa 500 ký tự). */
function RejectDialog({
  open,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (note: string) => void;
}) {
  const [note, setNote] = useState('');
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Reject request</DialogTitle>
          <DialogDescription>The note will be saved with this request and sent to the employee. Optional.</DialogDescription>
        </DialogHeader>
        <FormField label="Rejection note (optional)" counter={`${note.length}/500`}>
          <Textarea
            name="note"
            maxLength={500}
            rows={3}
            placeholder="Enter a reason for rejection if clarification is needed..."
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </FormField>
        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={() => onConfirm(note)}>
            Confirm rejection
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Hộp mở lại đơn đã quyết: lý do bắt buộc (tối đa 500 ký tự), được ghi vào nhật ký điều chỉnh. */
function ReopenDialog({
  open,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = useState('');
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Reopen request</DialogTitle>
          <DialogDescription>The request goes back to open so it can be decided again. The reason is saved in the adjustment log.</DialogDescription>
        </DialogHeader>
        <FormField label="Reason" counter={`${reason.length}/500`}>
          <Textarea
            name="reason"
            maxLength={500}
            rows={3}
            placeholder="Why does this decision need to change?"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </FormField>
        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={reason.trim() === ''} onClick={() => onConfirm(reason)}>
            Confirm reopen
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type AbsenceCode = 'P' | 'KL' | 'Ro';

const ABSENCE_OPTIONS: { value: AbsenceCode; label: string; description: string }[] = [
  { value: 'P', label: 'Leave (P)', description: 'Paid leave.' },
  { value: 'KL', label: 'Unpaid leave (KL)', description: 'No pay for this shift.' },
  { value: 'Ro', label: 'Absent without leave (Ro)', description: 'No credit and one violation.' },
];

/** Quyết định một ca vắng còn mở: P, KL, Vắng không phép, kèm phạm vi (ca sáng) và ô vi phạm nội quy; Chấm hộ; Pending. */
function AbsentDecision({ request: r, act, version }: { request: ApprovalViewDto['request']; act: Act; version: string }) {
  const [code, setCode] = useState<AbsenceCode>('P');
  const [fullDay, setFullDay] = useState(false);
  const [ruleBreach, setRuleBreach] = useState(false);
  const morning = r.shift === 'Sáng';
  const slot = morning ? 'inMorning' : 'inAfternoon';
  const proxyHref = `/admin/cham-ho?${new URLSearchParams({ personnelId: r.personnelId, workDate: r.workDate, slot }).toString()}`;
  const decide = (decision: AbsenceCode | 'pending') =>
    act.run(decision === 'pending' ? 'pending' : 'decide', {
      verb: 'decideAbsence',
      requestId: r.requestId,
      decision,
      fullDay: String(morning && fullDay),
      ruleBreach: String(code !== 'Ro' && ruleBreach),
      version,
    });

  return (
    <div className="flex flex-col gap-4">
      <RadioGroup value={code} onValueChange={(v) => setCode(v as AbsenceCode)} aria-label="Decision" className="gap-2">
        {ABSENCE_OPTIONS.map((o) => (
          <ChoiceRow key={o.value} label={o.label} description={o.description} selected={code === o.value} className="p-3">
            <RadioGroupItem value={o.value} />
          </ChoiceRow>
        ))}
      </RadioGroup>
      {morning && (
        <RadioGroup value={fullDay ? 'day' : 'shift'} onValueChange={(v) => setFullDay(v === 'day')} aria-label="Scope" className="grid grid-cols-2 gap-2">
          <ChoiceRow label="Morning only" selected={!fullDay} className="p-3">
            <RadioGroupItem value="shift" />
          </ChoiceRow>
          <ChoiceRow label="Full day" selected={fullDay} className="p-3">
            <RadioGroupItem value="day" />
          </ChoiceRow>
        </RadioGroup>
      )}
      <label className={cn('flex items-center gap-2 text-sm', code === 'Ro' && 'opacity-50')}>
        <Checkbox checked={code !== 'Ro' && ruleBreach} disabled={code === 'Ro'} onCheckedChange={(v) => setRuleBreach(v === true)} />
        Time-rule breach (adds one violation)
      </label>
      <div className="flex flex-col gap-2.5">
        <Button size="lg" className="w-full" onClick={() => decide(code)} {...busyProps(act, 'decide')}>
          <CheckIcon aria-hidden="true" />
          Confirm
        </Button>
        <Button variant="outline" size="lg" className="w-full" asChild>
          <Link to={proxyHref}>
            <ClockIcon aria-hidden="true" />
            Proxy punch
          </Link>
        </Button>
        <Button variant="outline" size="lg" className="w-full" onClick={() => decide('pending')} {...busyProps(act, 'pending')}>
          <PauseCircleIcon aria-hidden="true" />
          Pending
        </Button>
      </div>
    </div>
  );
}

export function ApprovalCard({ view: v, act }: { view: ApprovalViewDto; act: Act }) {
  const [rejecting, setRejecting] = useState(false);
  const [reopening, setReopening] = useState(false);
  const r = v.request;
  const s = v.state;
  const who = `${v.requester.fullName} (${v.requester.personnelId})${v.requester.unit ? ` · ${v.requester.unit}` : ''}`;
  // Server so phiên bản: Admin kia đã quyết hoặc mở lại từ lúc trang này mở thì lượt bấm bị từ chối kèm lời nhắn.
  const version = String(r.version);

  const decide = (decision: 'approve' | 'pending' | 'reject', note = '') =>
    act.run(decision, { verb: 'decide', requestId: r.requestId, decision, note, from: 'approval', version });
  const reopen = (reason: string) => act.run('reopen', { verb: 'reopen', requestId: r.requestId, reason, version });

  const detailRows: [string, string][] = [
    ['Requester', who],
    ['Date', formatDate(r.workDate)],
  ];
  if (r.shift) detailRows.push(['Shift', SHIFT_LABELS[r.shift]]);
  detailRows.push(['Reason', r.reason || '—']);
  detailRows.push(['Note', r.note ?? '—']);

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="flex flex-col gap-5 lg:col-span-7">
        <Card className="gap-4 py-5 shadow-2xs">
          <CardHeader className="gap-3 px-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={requestTypeBadgeVariant(r.type)}>{REQUEST_SHORT_LABEL[r.type]}</Badge>
                <Badge variant="outline" className="font-mono text-[11px]">
                  #{r.requestId}
                </Badge>
              </div>
              <StatusBadge state={s} />
            </div>

            <div className="flex items-center gap-3 pt-1">
              <Avatar className="size-10 border border-border">
                <AvatarFallback className="bg-primary-soft text-sm font-semibold text-primary-soft-foreground">
                  {initialsOf(v.requester.fullName)}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <CardTitle className="text-base">
                  <h2>{REQUEST_TITLE[r.type]}</h2>
                </CardTitle>
                <CardDescription className="truncate text-xs">{who}</CardDescription>
              </div>
            </div>
          </CardHeader>

          <Separator />

          <CardContent className="px-5">
            <dl className="divide-y divide-border/60 text-sm">
              {detailRows.map(([label, value]) => (
                <div key={label} className="grid grid-cols-1 gap-1 py-2.5 first:pt-0 last:pb-0 sm:grid-cols-[9rem_1fr] sm:gap-4">
                  <dt className="font-medium text-muted-foreground">{label}</dt>
                  <dd className="whitespace-pre-line font-medium text-foreground tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>

        <Card className="gap-4 py-5 shadow-2xs">
          <CardHeader className="px-5">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold">
              <ClockIcon className="size-4 text-muted-foreground" aria-hidden="true" />
              Attendance data for the day
            </CardTitle>
            <CardDescription className="text-xs">Actual punches recorded for verification before deciding</CardDescription>
          </CardHeader>
          <CardContent className="px-5">
            {v.punches === null ? (
              <dl className="rounded-lg border border-dashed bg-muted/30 px-4 py-3 text-sm">
                <dt className="text-xs font-medium text-muted-foreground">Punches</dt>
                <dd className="mt-0.5 font-medium text-foreground">No attendance record yet</dd>
              </dl>
            ) : (
              <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <PunchTile label={SLOT_LABELS.inMorning} iso={v.punches.inMorning} />
                <PunchTile label={SLOT_LABELS.outMorning} iso={v.punches.outMorning} />
                <PunchTile label={SLOT_LABELS.inAfternoon} iso={v.punches.inAfternoon} />
                <PunchTile label={SLOT_LABELS.outAfternoon} iso={v.punches.outAfternoon} />
              </dl>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="lg:col-span-5">
        <Card className="gap-4 py-5 shadow-2xs lg:sticky lg:top-20">
          <CardHeader className="px-5">
            <CardTitle className="text-base">Admin decision</CardTitle>
            <CardDescription className="text-xs">
              {s.kind === 'pending'
                ? 'Review the punch times and reason carefully before deciding.'
                : 'The decision has been recorded in the attendance history.'}
            </CardDescription>
          </CardHeader>

          <CardContent className="flex flex-col gap-4 px-5">
            {s.kind === 'forbidden' && (
              <Alert variant="warning">
                <ShieldAlertIcon aria-hidden="true" />
                <AlertDescription>
                  <p className="font-medium">You do not have permission to decide on this request.</p>
                </AlertDescription>
              </Alert>
            )}

            {s.kind === 'decided' && (
              <div className="flex flex-col gap-3">
                <Alert variant={s.status === 'Đã duyệt' ? 'success' : s.status === 'Từ chối' ? 'destructive' : 'default'} role="status">
                  {s.status === 'Đã duyệt' ? (
                    <CheckCircle2Icon aria-hidden="true" />
                  ) : (
                    <XCircleIcon aria-hidden="true" />
                  )}
                  <AlertDescription>
                    <p className="font-semibold">
                      {r.absence !== null ? absenceLabel(r.absence) : decidedVerb(s.status)} by {s.decidedByName} at{' '}
                      {formatTime(s.decidedAt)}
                    </p>
                  </AlertDescription>
                </Alert>

                {s.canReopen && (
                  <>
                    <Button variant="outline" size="lg" className="w-full" onClick={() => setReopening(true)} {...busyProps(act, 'reopen')}>
                      <RotateCcwIcon aria-hidden="true" />
                      Reopen
                    </Button>
                    <ReopenDialog
                      open={reopening}
                      onOpenChange={setReopening}
                      onConfirm={(reason) => {
                        setReopening(false);
                        reopen(reason);
                      }}
                    />
                  </>
                )}

                {s.retry === true && (
                  <>
                    <Alert variant="warning" role="status">
                      <AlertTriangleIcon aria-hidden="true" />
                      <AlertDescription>
                        <p>Failed to update attendance record; click again to retry.</p>
                      </AlertDescription>
                    </Alert>
                    <Button
                      variant="outline"
                      size="lg"
                      className="w-full"
                      onClick={() => decide('approve')}
                      {...busyProps(act, 'approve')}
                    >
                      <RefreshCwIcon aria-hidden="true" />
                      Retry update
                    </Button>
                  </>
                )}
              </div>
            )}

            {s.kind === 'pending' && (
              <>
                {s.heldBy !== null && (
                  <Alert role="status">
                    <PauseCircleIcon aria-hidden="true" />
                    <AlertDescription>
                      <p>
                        Pending by {s.heldBy.name} at {formatTime(s.heldBy.at)}
                      </p>
                    </AlertDescription>
                  </Alert>
                )}
                {r.type === 'ABSENT_SHIFT' ? (
                  <AbsentDecision request={r} act={act} version={version} />
                ) : (
                  <>
                  {s.approveBlocked === 'WEEK_USED' && (
                    <Alert variant="warning" role="status">
                      <AlertTriangleIcon aria-hidden="true" />
                      <AlertDescription>
                        <p>Grace has already been used this week, so this cannot be accepted. You can still reject it.</p>
                      </AlertDescription>
                    </Alert>
                  )}
                  <div className="flex flex-col gap-2.5">
                    <Button
                      size="lg"
                      className="w-full"
                      onClick={() => decide('approve')}
                      loading={act.busy === 'approve'}
                      disabled={act.busy !== null || s.approveBlocked === 'WEEK_USED'}
                    >
                      <CheckIcon aria-hidden="true" />
                      Accept
                    </Button>
                    <Button variant="outline" size="lg" className="w-full" onClick={() => decide('pending')} {...busyProps(act, 'pending')}>
                      <PauseCircleIcon aria-hidden="true" />
                      Pending
                    </Button>
                    <Button
                      variant="outline"
                      size="lg"
                      className="w-full border-destructive-border text-destructive hover:bg-destructive-soft hover:text-destructive-soft-foreground"
                      onClick={() => setRejecting(true)}
                      {...busyProps(act, 'reject')}
                    >
                      <XIcon aria-hidden="true" />
                      Reject
                    </Button>
                  </div>
                  <RejectDialog
                    open={rejecting}
                    onOpenChange={setRejecting}
                    onConfirm={(note) => {
                      setRejecting(false);
                      decide('reject', note);
                    }}
                  />
                  </>
                )}
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
