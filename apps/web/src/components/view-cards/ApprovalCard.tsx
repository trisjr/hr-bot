import type { ApprovalViewDto } from '@hr-bot/contract';
import { useState } from 'react';

import { FormField } from '@/components/FormField';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { formatDate, formatTime } from '@/lib/format';
import { REQUEST_TITLE } from '@/lib/labels';
import { busyProps, type Act } from './shared';

type State = ApprovalViewDto['state'];
type Decided = Extract<State, { kind: 'decided' }>;

/** Nhãn quyết định như SSR: "Đã duyệt", "Đã từ chối"; trạng thái khác giữ nguyên. */
const decidedVerb = (status: Decided['status']) =>
  status === 'Đã duyệt' ? 'Đã duyệt' : status === 'Từ chối' ? 'Đã từ chối' : status;

function toneOf(s: State) {
  if (s.kind === 'pending') return 'primary';
  if (s.kind === 'forbidden') return 'warning';
  return s.status === 'Đã duyệt' ? 'success' : s.status === 'Từ chối' ? 'destructive' : 'neutral';
}

function Facts({ v }: { v: ApprovalViewDto }) {
  const r = v.request;
  const who = `${v.requester.fullName} (${v.requester.personnelId})${v.requester.unit ? ` · ${v.requester.unit}` : ''}`;
  const hasOt = r.otStart !== null && r.otEnd !== null;
  const rows: [string, string][] = [['Người nộp', who], ['Ngày', formatDate(r.workDate)]];
  if (r.shift) rows.push(['Ca', r.shift]);
  if (hasOt) rows.push(['Giờ OT', `${formatTime(r.otStart)}–${formatTime(r.otEnd)}`]);
  rows.push(['Lý do', r.reason || '—']);
  if (r.preNotified) rows.push(['Báo trước', 'Có']);
  rows.push(['Ghi chú', r.note ?? '—']);
  if (v.punches === null) {
    rows.push(['Mốc giờ', 'Chưa có bản ghi chấm công']);
  } else {
    rows.push(
      ['In sáng', formatTime(v.punches.inMorning)],
      ['Out sáng', formatTime(v.punches.outMorning)],
      ['In chiều', formatTime(v.punches.inAfternoon)],
      ['Out chiều', formatTime(v.punches.outAfternoon)],
    );
  }
  if (hasOt) rows.push(['OTStart', formatTime(r.otStart)], ['OTEnd', formatTime(r.otEnd)]);
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
      {rows.map(([label, value]) => (
        <div key={label} className="col-span-2 grid grid-cols-subgrid">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="whitespace-pre-line">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Hộp ghi chú khi từ chối (không bắt buộc, tối đa 500); xác nhận thì gửi `decision=reject`. */
function RejectDialog({ open, onOpenChange, onConfirm }: { open: boolean; onOpenChange: (open: boolean) => void; onConfirm: (note: string) => void }) {
  const [note, setNote] = useState('');
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Từ chối đơn</DialogTitle>
          <DialogDescription>Người nộp sẽ thấy ghi chú này. Có thể để trống.</DialogDescription>
        </DialogHeader>
        <FormField label="Ghi chú khi từ chối (không bắt buộc)">
          <Textarea name="note" maxLength={500} rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
        </FormField>
        <DialogFooter>
          <Button variant="destructive" onClick={() => onConfirm(note)}>
            Xác nhận từ chối
          </Button>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Hủy
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ApprovalCard({ view: v, act }: { view: ApprovalViewDto; act: Act }) {
  const [rejecting, setRejecting] = useState(false);
  const s = v.state;
  const decide = (decision: 'approve' | 'reject', note = '') =>
    act.run(decision, { verb: 'decide', requestId: v.request.requestId, decision, note, from: 'approval' });

  return (
    <Card tone={toneOf(s)}>
      <CardHeader>
        <CardTitle>{REQUEST_TITLE[v.request.type]}</CardTitle>
      </CardHeader>
      <CardContent>
        <Facts v={v} />
        {s.kind === 'forbidden' && <p className="font-semibold text-warning">Bạn không có quyền quyết đơn này.</p>}
        {s.kind === 'decided' && (
          <>
            <p className="font-semibold">
              {decidedVerb(s.status)} bởi {s.decidedByName} lúc {formatTime(s.decidedAt)}
            </p>
            {s.retry === true && (
              <>
                <Alert variant="warning" role="status">
                  <AlertDescription>
                    <p>Chưa cập nhật được bản ghi, bấm lại để thử.</p>
                  </AlertDescription>
                </Alert>
                <Button variant="secondary" size="lg" className="w-full sm:w-auto" onClick={() => decide('approve')} {...busyProps(act, 'approve')}>
                  Thử cập nhật lại
                </Button>
              </>
            )}
          </>
        )}
        {s.kind === 'pending' && s.approveBlocked === 'WEEK_USED' && (
          <Alert variant="warning" role="status">
            <AlertDescription>
              <p>Tuần này người nộp đã dùng ân hạn, không duyệt thêm được. Bạn vẫn có thể từ chối.</p>
            </AlertDescription>
          </Alert>
        )}
      </CardContent>
      {s.kind === 'pending' && (
        <CardFooter>
          <Button
            size="lg"
            className="w-full sm:w-auto"
            onClick={() => decide('approve')}
            loading={act.busy === 'approve'}
            disabled={act.busy !== null || s.approveBlocked === 'WEEK_USED'}
          >
            Duyệt
          </Button>
          <Button variant="secondary" size="lg" className="w-full sm:w-auto" onClick={() => setRejecting(true)} {...busyProps(act, 'reject')}>
            Từ chối
          </Button>
          <RejectDialog
            open={rejecting}
            onOpenChange={setRejecting}
            onConfirm={(note) => {
              setRejecting(false);
              decide('reject', note);
            }}
          />
        </CardFooter>
      )}
    </Card>
  );
}
