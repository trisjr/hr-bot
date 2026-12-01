import type { ExplanationViewDto } from '@hr-bot/contract';
import {
  AlertTriangleIcon,
  CalendarIcon,
  CheckCircle2Icon,
  ClockAlertIcon,
  FileWarningIcon,
  SendIcon,
} from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';

import { ChoiceRow, FormField } from '@/components/FormField';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FieldError, FieldLegend, FieldSet } from '@/components/ui/field';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Separator } from '@/components/ui/separator';
import { Textarea } from '@/components/ui/textarea';
import { formatDate, formatDateTime } from '@/lib/format';
import { EXPLANATION_REASONS } from '@/lib/labels';
import { busyProps, REQUEST_SHORT_LABEL, requestTypeBadgeVariant, type Act } from './shared';

const TITLE = 'Yêu cầu giải trình chấm công';

function ExplanationForm({ v, act }: { v: ExplanationViewDto; act: Act }) {
  const [reasonChoice, setReasonChoice] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const firstRadioRef = useRef<HTMLButtonElement>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (reasonChoice === '') {
      setError('Chọn lý do trước khi gửi.');
      firstRadioRef.current?.focus();
      return;
    }
    setError(null);
    act.run('explain', {
      verb: 'explain',
      personnelId: v.personnelId,
      workDate: v.workDate,
      requestType: v.requestType,
      shift: v.shift ?? '',
      reasonChoice,
      note,
    });
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <FieldSet data-invalid={error !== null || undefined}>
        <FieldLegend variant="label" className="mb-2 text-sm font-medium text-foreground">
          Lý do giải trình
          <span aria-hidden="true" className="ml-0.5 text-destructive">
            *
          </span>
        </FieldLegend>
        <RadioGroup
          name="reasonChoice"
          value={reasonChoice}
          aria-label="Lý do giải trình"
          aria-invalid={error !== null || undefined}
          onValueChange={(value) => {
            setReasonChoice(value);
            setError(null);
          }}
          className="grid gap-2.5 sm:grid-cols-2"
        >
          {EXPLANATION_REASONS[v.requestType].map((option, idx) => (
            <ChoiceRow key={option} label={option} selected={reasonChoice === option}>
              <RadioGroupItem ref={idx === 0 ? firstRadioRef : undefined} value={option} />
            </ChoiceRow>
          ))}
        </RadioGroup>
        {error !== null && <FieldError className="mt-1.5 text-xs font-medium text-destructive">{error}</FieldError>}
      </FieldSet>

      <FormField
        label="Ghi chú chi tiết"
        hint="Mô tả ngắn gọn bối cảnh để quản lý có đủ thông tin phê duyệt nhanh."
        counter={`${note.length}/1000`}
      >
        <Textarea
          name="note"
          maxLength={1000}
          rows={4}
          placeholder="Ví dụ: Họp khách hàng ngoài văn phòng nên không kịp bấm ra ca..."
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </FormField>

      <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center sm:justify-end">
        <Button type="submit" size="lg" className="w-full sm:w-auto" {...busyProps(act, 'explain')}>
          <SendIcon aria-hidden="true" />
          Gửi giải trình
        </Button>
      </div>
    </form>
  );
}

export function ExplanationCard({ view: v, act }: { view: ExplanationViewDto; act: Act }) {
  const s = v.state;

  const statusBadge =
    s.kind === 'open' ? (
      <Badge variant="primary">Cần giải trình</Badge>
    ) : s.kind === 'expired' ? (
      <Badge variant="destructive">Quá hạn</Badge>
    ) : s.kind === 'resolved' ? (
      <Badge variant="success">Đã bổ sung</Badge>
    ) : (
      <Badge variant="success">Đã nộp · {s.status}</Badge>
    );

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <Card className="h-fit gap-4 py-5 shadow-2xs lg:col-span-5">
        <CardHeader className="gap-2 px-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge variant={requestTypeBadgeVariant(v.requestType)}>{REQUEST_SHORT_LABEL[v.requestType]}</Badge>
            {statusBadge}
          </div>
          <CardTitle className="pt-1 text-base">
            <h2>{TITLE}</h2>
          </CardTitle>
          <CardDescription className="text-xs">Thông tin bất thường ghi nhận trên bảng công</CardDescription>
        </CardHeader>
        <Separator />
        <CardContent className="px-5">
          <dl className="flex flex-col gap-3 text-sm">
            <div className="flex items-start justify-between gap-4">
              <dt className="flex items-center gap-1.5 text-muted-foreground">
                <CalendarIcon className="size-3.5 shrink-0" aria-hidden="true" />
                Ngày
              </dt>
              <dd className="font-medium text-foreground tabular-nums">{formatDate(v.workDate)}</dd>
            </div>
            {v.shift !== null && (
              <div className="flex items-start justify-between gap-4">
                <dt className="text-muted-foreground">Ca làm việc</dt>
                <dd className="font-medium text-foreground">{v.shift}</dd>
              </div>
            )}
            <div className="flex items-start justify-between gap-4">
              <dt className="flex items-center gap-1.5 text-muted-foreground">
                <FileWarningIcon className="size-3.5 shrink-0" aria-hidden="true" />
                Vấn đề
              </dt>
              <dd className="text-right font-semibold text-foreground">{v.issue}</dd>
            </div>
            <div className="flex items-start justify-between gap-4">
              <dt className="flex items-center gap-1.5 text-muted-foreground">
                <ClockAlertIcon className="size-3.5 shrink-0" aria-hidden="true" />
                Hạn chót
              </dt>
              <dd className="font-semibold text-warning-soft-foreground tabular-nums">{formatDateTime(v.deadline)}</dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      <Card className="gap-4 py-5 shadow-2xs lg:col-span-7">
        <CardHeader className="px-5">
          <CardTitle className="text-base">
            {s.kind === 'open' ? 'Nội dung giải trình' : 'Trạng thái xử lý'}
          </CardTitle>
          <CardDescription className="text-xs">
            {s.kind === 'open'
              ? 'Chọn lý do phù hợp và bổ sung ghi chú nếu cần thiết.'
              : 'Thông tin cập nhật mới nhất từ hệ thống.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 px-5">
          {s.kind === 'expired' && (
            <Alert variant="destructive">
              <AlertTriangleIcon aria-hidden="true" />
              <AlertDescription>
                <p className="font-medium">Đã quá hạn nộp giải trình.</p>
              </AlertDescription>
            </Alert>
          )}

          {s.kind === 'resolved' && (
            <Alert variant="success" role="status">
              <CheckCircle2Icon aria-hidden="true" />
              <AlertDescription>
                <p className="font-medium">Mốc giờ đã được bổ sung, không cần giải trình nữa.</p>
              </AlertDescription>
            </Alert>
          )}

          {s.kind === 'submitted' && (
            <Alert variant="success" role="status">
              <CheckCircle2Icon aria-hidden="true" />
              <AlertDescription>
                <p className="font-medium">Đã gửi giải trình. Trạng thái: {s.status}.</p>
              </AlertDescription>
            </Alert>
          )}

          {s.kind === 'open' && (
            <>
              {s.hint && (
                <Alert variant="warning" role="status">
                  <AlertTriangleIcon aria-hidden="true" />
                  <AlertDescription>
                    <p>{s.hint}</p>
                  </AlertDescription>
                </Alert>
              )}
              <ExplanationForm v={v} act={act} />
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
