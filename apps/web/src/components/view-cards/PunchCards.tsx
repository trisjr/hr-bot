import type { CheckInViewDto, CheckOutViewDto, LatePromptDto } from '@hr-bot/contract';
import { useState, type FormEvent } from 'react';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { FormField } from '@/components/FormField';
import { EXPIRED_TEXT } from '@/lib/labels';
import { busyProps, dateLine, Mark, shiftLabel, type Act } from './shared';

/** Tiêu đề thẻ chấm công, dùng chung với khối "chưa mở" của trang Hôm nay. */
export const punchTitle = (kind: 'checkIn' | 'checkOut', shift: 'Sáng' | 'Chiều') =>
  `${kind === 'checkIn' ? 'Check-in' : 'Check-out'} ${shiftLabel(shift)}`;

function LateBlock({ late }: { late: LatePromptDto }) {
  switch (late.kind) {
    case 'none':
      return null;
    case 'askReason':
      return (
        <Alert variant="warning" role="status">
          <AlertDescription>
            <p>Bạn vào muộn {late.lateMinutes} phút. Nhập lý do để gửi Admin xin ân hạn (có thể để trống).</p>
          </AlertDescription>
        </Alert>
      );
    case 'ineligible':
      return (
        <Alert variant="warning" role="status">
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
        <p>
          {late.preNotified
            ? `Bạn vào muộn ${late.lateMinutes} phút. Đã gửi đơn xin ân hạn cho Admin theo lời báo trước.`
            : `Bạn vào muộn ${late.lateMinutes} phút. Đã gửi lý do cho Admin duyệt ân hạn.`}
        </p>
      );
    case 'reasonSkipped':
      return <p>Bạn vào muộn {late.lateMinutes} phút. Không có lý do nên không gửi đơn xin ân hạn.</p>;
  }
}

function LateReasonForm({ v, act }: { v: CheckInViewDto; act: Act }) {
  const [reason, setReason] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    act.run('reason', { verb: 'lateReason', personnelId: v.personnelId, workDate: v.workDate, shift: v.shift, reason });
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <FormField label="Lý do đi muộn">
        <Textarea name="reason" maxLength={500} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
      </FormField>
      <Button type="submit" {...busyProps(act, 'reason')}>
        Gửi lý do
      </Button>
    </form>
  );
}

export function CheckInCard({ view: v, act }: { view: CheckInViewDto; act: Act }) {
  const title = punchTitle('checkIn', v.shift);
  const base = { verb: 'punch', personnelId: v.personnelId, workDate: v.workDate, shift: v.shift, card: 'CHECK_IN' };
  const header = (
    <CardHeader>
      <CardTitle>{title}</CardTitle>
      <CardDescription>{dateLine(v.workDate)}</CardDescription>
    </CardHeader>
  );
  const s = v.state;
  switch (s.kind) {
    case 'expired':
      return (
        <Card tone="destructive">
          {header}
          <CardContent>
            <p className="font-semibold text-destructive">{EXPIRED_TEXT}</p>
            {s.inAt !== null && <Mark size="small" label="Đã check-in lúc" iso={s.inAt} />}
            {s.outAt !== null && <Mark size="small" label="Đã tan ca sớm lúc" iso={s.outAt} />}
          </CardContent>
        </Card>
      );
    case 'open':
      return (
        <Card tone="primary">
          {header}
          <CardContent>
            <p>Bấm để ghi giờ vào ca.</p>
            <Button size="punch" onClick={() => act.run('confirm', { ...base, choice: 'confirm' })} {...busyProps(act, 'confirm')}>
              Check-in
            </Button>
          </CardContent>
        </Card>
      );
    case 'done':
      return (
        <Card tone="success">
          {header}
          <CardContent>
            <Mark label="Đã check-in lúc" iso={s.inAt} className="text-success" />
            <LateBlock late={s.late} />
            {s.late.kind === 'askReason' && <LateReasonForm v={v} act={act} />}
            {s.outAt !== null ? (
              <Mark size="small" label="Đã tan ca sớm lúc" iso={s.outAt} />
            ) : (
              s.canLeaveEarly && (
                <Button
                  variant="secondary"
                  size="lg"
                  className="w-full"
                  onClick={() => act.run('early', { ...base, choice: 'early' })}
                  {...busyProps(act, 'early')}
                >
                  Tan ca sớm
                </Button>
              )
            )}
          </CardContent>
        </Card>
      );
  }
}

/** Chỉ Check-out chiều; màn 2 lựa chọn sau 18:00 không hiện logwork (design mục 8). */
function LogworkBlock({ v, act }: { v: CheckOutViewDto; act: Act }) {
  const lw = v.logwork;
  if (v.shift !== 'Chiều' || lw === null || v.state.kind === 'choices') return null;
  const recheck = (
    <Button
      variant="secondary"
      className="w-full"
      onClick={() => act.run('recheck', { verb: 'recheckLogwork', personnelId: v.personnelId, workDate: v.workDate })}
      {...busyProps(act, 'recheck')}
    >
      Kiểm tra lại
    </Button>
  );
  switch (lw.status) {
    case 'Có':
      return (
        <div>
          <p className="font-semibold">Logwork hôm nay:</p>
          <ul className="mt-1 list-disc pl-5">
            {lw.lines.map((l, i) => (
              <li key={i}>{`[${l.time}] ${l.category} — ${l.content}${l.status ? ` (${l.status})` : ''}`}</li>
            ))}
          </ul>
        </div>
      );
    case 'Không':
      return (
        <>
          <Alert variant="warning" role="status">
            <AlertDescription>
              <p>
                [CẢNH BÁO] Hôm nay hệ thống chưa ghi nhận logwork của bạn trên ClickUp. Vui lòng cập nhật task rồi bấm Kiểm
                tra lại.
              </p>
            </AlertDescription>
          </Alert>
          {recheck}
        </>
      );
    case 'Lỗi đọc':
      return (
        <>
          <p className="text-muted-foreground">
            Bot chưa đọc được logwork trên ClickUp. Việc này không tính là vi phạm của bạn.
          </p>
          {recheck}
        </>
      );
  }
}

export function CheckOutCard({ view: v, act }: { view: CheckOutViewDto; act: Act }) {
  const title = punchTitle('checkOut', v.shift);
  const base = { verb: 'punch', personnelId: v.personnelId, workDate: v.workDate, shift: v.shift, card: 'CHECK_OUT' };
  const header = (
    <CardHeader>
      <CardTitle>{title}</CardTitle>
      <CardDescription>{dateLine(v.workDate)}</CardDescription>
    </CardHeader>
  );
  const s = v.state;
  switch (s.kind) {
    case 'expired':
      return (
        <Card tone="destructive">
          {header}
          <CardContent>
            <p className="font-semibold text-destructive">{EXPIRED_TEXT}</p>
            {s.outAt !== null && <Mark size="small" label="Đã check-out lúc" iso={s.outAt} />}
          </CardContent>
        </Card>
      );
    case 'open':
      return (
        <Card tone="primary">
          {header}
          <CardContent>
            {v.shift === 'Chiều' && v.logwork === null ? (
              <Button
                variant="secondary"
                className="w-full"
                onClick={() => act.run('recheck', { verb: 'recheckLogwork', personnelId: v.personnelId, workDate: v.workDate })}
                {...busyProps(act, 'recheck')}
              >
                Kiểm tra logwork
              </Button>
            ) : (
              <LogworkBlock v={v} act={act} />
            )}
            <Button size="punch" onClick={() => act.run('confirm', { ...base, choice: 'confirm' })} {...busyProps(act, 'confirm')}>
              Xác nhận check-out
            </Button>
          </CardContent>
        </Card>
      );
    case 'choices':
      return (
        <Card tone="primary">
          {header}
          <CardContent>
            <p>Đã qua 18:00. Chọn một trong hai lựa chọn:</p>
            <Button
              size="punch"
              variant="secondary"
              onClick={() => act.run('forgot', { ...base, choice: 'forgot' })}
              {...busyProps(act, 'forgot')}
            >
              Quên bấm
            </Button>
            <Button size="punch" onClick={() => act.run('actual', { ...base, choice: 'actual' })} {...busyProps(act, 'actual')}>
              Ghi giờ ra thực tế
            </Button>
          </CardContent>
        </Card>
      );
    case 'done':
      return (
        <Card tone="success">
          {header}
          <CardContent>
            <Mark label="Đã check-out lúc" iso={s.outAt} className="text-success" />
            <LogworkBlock v={v} act={act} />
          </CardContent>
        </Card>
      );
  }
}
