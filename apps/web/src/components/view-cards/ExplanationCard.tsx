import type { ExplanationViewDto } from '@hr-bot/contract';
import { useState, type FormEvent } from 'react';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { NativeSelect } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import { FormField } from '@/components/FormField';
import { formatDate, formatDateTime } from '@/lib/format';
import { EXPLANATION_REASONS } from '@/lib/labels';
import { busyProps, type Act } from './shared';

const TITLE = 'Yêu cầu giải trình chấm công';

function ExplanationForm({ v, act }: { v: ExplanationViewDto; act: Act }) {
  const [reasonChoice, setReasonChoice] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (reasonChoice === '') {
      setError('Chọn lý do trước khi gửi.');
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
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <FormField label="Lý do" error={error}>
        <NativeSelect
          name="reasonChoice"
          required
          value={reasonChoice}
          onChange={(e) => {
            setReasonChoice(e.target.value);
            setError(null);
          }}
        >
          <option value="">Chọn một lý do</option>
          {EXPLANATION_REASONS[v.requestType].map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </NativeSelect>
      </FormField>
      <FormField label="Ghi chú chi tiết">
        <Textarea name="note" maxLength={1000} rows={4} value={note} onChange={(e) => setNote(e.target.value)} />
      </FormField>
      <Button type="submit" size="lg" {...busyProps(act, 'explain')}>
        Gửi giải trình
      </Button>
    </form>
  );
}

export function ExplanationCard({ view: v, act }: { view: ExplanationViewDto; act: Act }) {
  const s = v.state;
  const tone = s.kind === 'expired' ? 'destructive' : s.kind === 'open' ? 'primary' : 'success';
  return (
    <Card tone={tone}>
      <CardHeader>
        <CardTitle>{TITLE}</CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          <dt className="text-muted-foreground">Ngày</dt>
          <dd>{formatDate(v.workDate)}</dd>
          <dt className="text-muted-foreground">Vấn đề</dt>
          <dd>{v.issue}</dd>
          <dt className="text-muted-foreground">Hạn chót</dt>
          <dd>{formatDateTime(v.deadline)}</dd>
        </dl>
        {s.kind === 'expired' && <p className="font-semibold text-destructive">Đã quá hạn nộp giải trình.</p>}
        {s.kind === 'resolved' && <p className="font-semibold text-success">Mốc giờ đã được bổ sung, không cần giải trình nữa.</p>}
        {s.kind === 'submitted' && <p className="font-semibold text-success">Đã gửi giải trình. Trạng thái: {s.status}.</p>}
        {s.kind === 'open' && (
          <>
            {s.hint && (
              <Alert variant="warning" role="status">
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
  );
}
