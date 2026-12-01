import type { ActionResultDto, AdminEmployeeOptionDto } from '@hr-bot/contract';
import { useState, type FormEvent } from 'react';

import { api, ApiHttpError } from '@/api';
import { ChoiceRow, FormField } from '@/components/FormField';
import { ForbiddenState } from '@/components/ForbiddenState';
import { ViewCard } from '@/components/ViewCard';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FieldLegend, FieldSet } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { PageHeader } from '@/components/ui/page-header';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { Textarea } from '@/components/ui/textarea';
import { todayVn, formatTime } from '@/lib/format';
import { SLOT_LABELS } from '@/lib/labels';
import { useApi } from '@/lib/use-api';

type Mode = 'one' | 'all';
type Errors = { personnelId?: string; reason?: string };

const noop = () => undefined;

function ProxyForm({ people }: { people: AdminEmployeeOptionDto[] }) {
  const [mode, setMode] = useState<Mode>('one');
  const [personnelId, setPersonnelId] = useState('');
  const [slot, setSlot] = useState<keyof typeof SLOT_LABELS>('inMorning');
  const [workDate, setWorkDate] = useState(todayVn);
  const [time, setTime] = useState(() => formatTime(new Date().toISOString()));
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  // `round` đổi mỗi lượt gửi để thẻ kết quả bắt đầu lại, không giữ trạng thái của lượt trước.
  const [outcome, setOutcome] = useState<{ round: number; result: ActionResultDto } | { round: number; error: string } | null>(null);
  const [round, setRound] = useState(0);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const found: Errors = {};
    if (mode === 'one' && personnelId === '') found.personnelId = 'Chọn một nhân viên.';
    if (reason.trim() === '') found.reason = 'Lý do là bắt buộc.';
    setErrors(found);
    if (found.personnelId !== undefined || found.reason !== undefined) return;
    const next = round + 1;
    setRound(next);
    setOutcome(null);
    setBusy(true);
    api
      .post<ActionResultDto>('/api/actions', {
        verb: 'proxy',
        mode,
        personnelId: mode === 'one' ? personnelId : '',
        slot,
        workDate,
        time,
        reason,
      })
      .then(
        (result) => setOutcome({ round: next, result }),
        (err: unknown) => setOutcome({ round: next, error: err instanceof Error ? err.message : String(err) }),
      )
      .finally(() => setBusy(false));
  };

  return (
    <form onSubmit={submit} noValidate className="flex max-w-xl flex-col gap-5">
      <FieldSet>
        <FieldLegend variant="label">Phạm vi áp dụng</FieldLegend>
        <RadioGroup
          value={mode}
          onValueChange={(v) => {
            setMode(v as Mode);
            setErrors((prev) => ({ ...prev, personnelId: undefined }));
          }}
          aria-label="Phạm vi áp dụng"
        >
          <ChoiceRow label="1 nhân viên (ghi đè mốc đã có)">
            <RadioGroupItem value="one" />
          </ChoiceRow>
          <ChoiceRow label="Toàn bộ công ty (chỉ điền mốc còn trống)">
            <RadioGroupItem value="all" />
          </ChoiceRow>
        </RadioGroup>
      </FieldSet>
      <FormField label="Nhân viên" error={errors.personnelId}>
        <NativeSelect
          name="personnelId"
          value={mode === 'one' ? personnelId : ''}
          disabled={mode === 'all'}
          onChange={(e) => {
            setPersonnelId(e.target.value);
            setErrors((prev) => ({ ...prev, personnelId: undefined }));
          }}
        >
          <option value="">Bỏ trống khi chọn toàn bộ công ty</option>
          {people.map((p) => (
            <option key={p.personnelId} value={p.personnelId}>
              {p.label}
            </option>
          ))}
        </NativeSelect>
      </FormField>
      <FormField label="Mốc">
        <NativeSelect name="slot" value={slot} onChange={(e) => setSlot(e.target.value as keyof typeof SLOT_LABELS)}>
          {Object.entries(SLOT_LABELS).map(([value, title]) => (
            <option key={value} value={value}>
              {title}
            </option>
          ))}
        </NativeSelect>
      </FormField>
      <div className="grid gap-5 sm:grid-cols-2">
        <FormField label="Ngày">
          <Input type="date" name="workDate" required value={workDate} onChange={(e) => setWorkDate(e.target.value)} />
        </FormField>
        <FormField label="Giờ ghi nhận">
          <Input type="time" name="time" required value={time} onChange={(e) => setTime(e.target.value)} />
        </FormField>
      </div>
      <FormField label="Lý do (bắt buộc)" error={errors.reason}>
        <Textarea
          name="reason"
          maxLength={500}
          rows={3}
          value={reason}
          onChange={(e) => {
            setReason(e.target.value);
            setErrors((prev) => ({ ...prev, reason: undefined }));
          }}
        />
      </FormField>
      <Button type="submit" size="lg" loading={busy}>
        Chấm hộ
      </Button>
      {outcome !== null && 'error' in outcome && (
        <Alert variant="destructive">
          <AlertDescription>
            <p>{outcome.error}</p>
          </AlertDescription>
        </Alert>
      )}
      {outcome !== null && 'result' in outcome && outcome.result.kind === 'message' && (
        // Với chấm hộ, `message` là lời từ chối (thiếu lý do, ngày tương lai, ngày nghỉ...).
        <Alert variant="destructive">
          <AlertDescription>
            <p>{outcome.result.text}</p>
          </AlertDescription>
        </Alert>
      )}
      {outcome !== null && 'result' in outcome && outcome.result.kind === 'view' && (
        <ViewCard key={outcome.round} view={outcome.result.view} returnTo="/admin/cham-ho" onResult={noop} />
      )}
    </form>
  );
}

function ProxyLoader() {
  const { state, retry } = useApi<AdminEmployeeOptionDto[]>('/api/admin/employees');
  switch (state.status) {
    case 'loading':
      return <LoadingState />;
    case 'error':
      if (state.error instanceof ApiHttpError && state.error.status === 403) return <ForbiddenState message={state.error.message} />;
      return <ErrorState onRetry={retry}>{state.error.message}</ErrorState>;
    case 'ready':
      return <ProxyForm people={state.data} />;
  }
}

/** `/admin/cham-ho`: chỉ Admin; server trả 403 cho người khác. Kết quả hiện ngay dưới form, không tải lại trang. */
export function AdminProxyPage() {
  return (
    <section>
      <PageHeader title="Chấm hộ" />
      <ProxyLoader />
    </section>
  );
}
