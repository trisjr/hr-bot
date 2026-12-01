import type { ApprovalViewDto } from '@hr-bot/contract';
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  CheckIcon,
  ClockIcon,
  RefreshCwIcon,
  ShieldAlertIcon,
  XCircleIcon,
  XIcon,
} from 'lucide-react';
import { useState } from 'react';

import { FormField } from '@/components/FormField';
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
import { REQUEST_TITLE } from '@/lib/labels';
import { cn } from '@/lib/utils';
import { busyProps, REQUEST_SHORT_LABEL, requestTypeBadgeVariant, type Act } from './shared';

type State = ApprovalViewDto['state'];
type Decided = Extract<State, { kind: 'decided' }>;

/** Nhãn quyết định chuẩn nghiệp vụ: "Đã duyệt", "Đã từ chối"; trạng thái khác giữ nguyên. */
const decidedVerb = (status: Decided['status']) =>
  status === 'Đã duyệt' ? 'Đã duyệt' : status === 'Từ chối' ? 'Đã từ chối' : status;

function StatusBadge({ state }: { state: State }) {
  if (state.kind === 'pending') return <Badge variant="warning">Chờ duyệt</Badge>;
  if (state.kind === 'forbidden') return <Badge variant="secondary">Chỉ xem</Badge>;
  if (state.status === 'Đã duyệt') return <Badge variant="success">Đã duyệt</Badge>;
  if (state.status === 'Từ chối') return <Badge variant="destructive">Từ chối</Badge>;
  return <Badge variant="secondary">{state.status}</Badge>;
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
          <DialogTitle>Từ chối đơn</DialogTitle>
          <DialogDescription>Ghi chú sẽ được lưu cùng đơn và gửi lại cho nhân viên. Có thể để trống.</DialogDescription>
        </DialogHeader>
        <FormField label="Ghi chú khi từ chối (không bắt buộc)" counter={`${note.length}/500`}>
          <Textarea
            name="note"
            maxLength={500}
            rows={3}
            placeholder="Nhập lý do từ chối nếu cần làm rõ cho nhân viên..."
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </FormField>
        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Hủy
          </Button>
          <Button variant="destructive" onClick={() => onConfirm(note)}>
            Xác nhận từ chối
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ApprovalCard({ view: v, act }: { view: ApprovalViewDto; act: Act }) {
  const [rejecting, setRejecting] = useState(false);
  const r = v.request;
  const s = v.state;
  const hasOt = r.otStart !== null && r.otEnd !== null;
  const who = `${v.requester.fullName} (${v.requester.personnelId})${v.requester.unit ? ` · ${v.requester.unit}` : ''}`;

  const decide = (decision: 'approve' | 'reject', note = '') =>
    act.run(decision, { verb: 'decide', requestId: r.requestId, decision, note, from: 'approval' });

  const detailRows: [string, string][] = [
    ['Người nộp', who],
    ['Ngày', formatDate(r.workDate)],
  ];
  if (r.shift) detailRows.push(['Ca', r.shift]);
  if (hasOt) detailRows.push(['Giờ OT', `${formatTime(r.otStart)}–${formatTime(r.otEnd)}`]);
  if (r.preNotified) detailRows.push(['Báo trước', 'Có']);
  detailRows.push(['Lý do', r.reason || '—']);
  detailRows.push(['Ghi chú', r.note ?? '—']);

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
              Dữ liệu chấm công trong ngày
            </CardTitle>
            <CardDescription className="text-xs">Bốn mốc bấm thực tế giúp đối chiếu trước khi duyệt</CardDescription>
          </CardHeader>
          <CardContent className="px-5">
            {v.punches === null ? (
              <dl className="rounded-lg border border-dashed bg-muted/30 px-4 py-3 text-sm">
                <dt className="text-xs font-medium text-muted-foreground">Mốc giờ</dt>
                <dd className="mt-0.5 font-medium text-foreground">Chưa có bản ghi chấm công</dd>
              </dl>
            ) : (
              <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <PunchTile label="In sáng" iso={v.punches.inMorning} />
                <PunchTile label="Out sáng" iso={v.punches.outMorning} />
                <PunchTile label="In chiều" iso={v.punches.inAfternoon} />
                <PunchTile label="Out chiều" iso={v.punches.outAfternoon} />
              </dl>
            )}

            {hasOt && (
              <dl className="mt-3 grid grid-cols-2 gap-2.5">
                <PunchTile label="OTStart" iso={r.otStart} />
                <PunchTile label="OTEnd" iso={r.otEnd} />
              </dl>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="lg:col-span-5">
        <Card className="gap-4 py-5 shadow-2xs lg:sticky lg:top-20">
          <CardHeader className="px-5">
            <CardTitle className="text-base">Quyết định phê duyệt</CardTitle>
            <CardDescription className="text-xs">
              {s.kind === 'pending'
                ? 'Kiểm tra kỹ thông tin mốc giờ và lý do trước khi xác nhận.'
                : 'Kết quả xử lý đơn được ghi nhận vào lịch sử chấm công.'}
            </CardDescription>
          </CardHeader>

          <CardContent className="flex flex-col gap-4 px-5">
            {s.kind === 'forbidden' && (
              <Alert variant="warning">
                <ShieldAlertIcon aria-hidden="true" />
                <AlertDescription>
                  <p className="font-medium">Bạn không có quyền quyết đơn này.</p>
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
                      {decidedVerb(s.status)} bởi {s.decidedByName} lúc {formatTime(s.decidedAt)}
                    </p>
                  </AlertDescription>
                </Alert>

                {s.retry === true && (
                  <>
                    <Alert variant="warning" role="status">
                      <AlertTriangleIcon aria-hidden="true" />
                      <AlertDescription>
                        <p>Chưa cập nhật được bản ghi, bấm lại để thử.</p>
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
                      Thử cập nhật lại
                    </Button>
                  </>
                )}
              </div>
            )}

            {s.kind === 'pending' && (
              <>
                {s.approveBlocked === 'WEEK_USED' && (
                  <Alert variant="warning" role="status">
                    <AlertTriangleIcon aria-hidden="true" />
                    <AlertDescription>
                      <p>Tuần này người nộp đã dùng ân hạn, không duyệt thêm được. Bạn vẫn có thể từ chối.</p>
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
                    Duyệt
                  </Button>
                  <Button
                    variant="outline"
                    size="lg"
                    className="w-full border-destructive-border text-destructive hover:bg-destructive-soft hover:text-destructive-soft-foreground"
                    onClick={() => setRejecting(true)}
                    {...busyProps(act, 'reject')}
                  >
                    <XIcon aria-hidden="true" />
                    Từ chối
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
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
