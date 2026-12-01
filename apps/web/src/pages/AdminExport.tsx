import type { ActionResultDto } from '@hr-bot/contract';
import { useState, type FormEvent } from 'react';

import { api } from '@/api';
import { FormField } from '@/components/FormField';
import { ForbiddenState } from '@/components/ForbiddenState';
import { ViewCard } from '@/components/ViewCard';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { todayVn } from '@/lib/format';
import { useMe } from '@/session';

const ADMIN_ONLY = 'Chỉ Admin dùng được trang này.';
const BAD_MONTH = 'Tháng phải có dạng MM/YYYY, ví dụ 11/2026.';

type Outcome = { round: number; result: ActionResultDto } | { round: number; error: string };

const noop = () => undefined;

/** Tháng hiện tại theo giờ VN, dạng `MM/YYYY`. */
function currentMonthLabel(): string {
  const [year, month] = todayVn().split('-');
  return `${month}/${year}`;
}

/** `MM/YYYY` hoặc `M/YYYY` thành `YYYY-MM` (API không nhận chuỗi rỗng); sai dạng thì `null`. */
function toApiMonth(text: string): string | null {
  const match = /^(\d{1,2})\/(\d{4})$/.exec(text.trim());
  if (match === null) return null;
  const month = Number(match[1]);
  return month >= 1 && month <= 12 ? `${match[2]}-${String(month).padStart(2, '0')}` : null;
}

function ExportForm() {
  const [month, setMonth] = useState(currentMonthLabel);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [round, setRound] = useState(0);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const apiMonth = toApiMonth(month);
    if (apiMonth === null) {
      setError(BAD_MONTH);
      return;
    }
    setError(null);
    const next = round + 1;
    setRound(next);
    setOutcome(null);
    setBusy(true);
    api
      .post<ActionResultDto>('/api/admin/export', { month: apiMonth })
      .then(
        (result) => setOutcome({ round: next, result }),
        (err: unknown) => setOutcome({ round: next, error: err instanceof Error ? err.message : String(err) }),
      )
      .finally(() => setBusy(false));
  };

  const failure = outcome === null ? null : 'error' in outcome ? outcome.error : outcome.result.kind === 'message' ? outcome.result.text : null;

  return (
    <form onSubmit={submit} noValidate className="flex max-w-xl flex-col gap-5">
      <FormField label="Tháng (MM/YYYY)" error={error}>
        <Input
          type="text"
          name="month"
          inputMode="numeric"
          autoComplete="off"
          required
          value={month}
          onChange={(e) => {
            setMonth(e.target.value);
            setError(null);
          }}
        />
      </FormField>
      <Button type="submit" size="lg" loading={busy}>
        Xuất công
      </Button>
      {busy && (
        <p role="status" className="text-muted-foreground">
          Đang tạo…
        </p>
      )}
      {failure !== null && (
        // Xuất công lỗi (lỗi tạo file, tháng sai, không phải Admin) đều trả message hoặc lỗi HTTP.
        <Alert variant="destructive">
          <AlertDescription>
            <p>{failure}</p>
          </AlertDescription>
        </Alert>
      )}
      {outcome !== null && 'result' in outcome && outcome.result.kind === 'view' && (
        <ViewCard key={outcome.round} view={outcome.result.view} returnTo="/admin/xuat-cong" onResult={noop} />
      )}
    </form>
  );
}

/** `/admin/xuat-cong`: chỉ Admin. FE gửi tháng tường minh `{month: 'YYYY-MM'}`; kết quả là link file hoặc câu báo lỗi. */
export function ExportPage() {
  const me = useMe();
  return (
    <section>
      <PageHeader title="Xuất công" />
      {me.employee?.role === 'Admin' ? <ExportForm /> : <ForbiddenState message={ADMIN_ONLY} />}
    </section>
  );
}
