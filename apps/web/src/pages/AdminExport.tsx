import type { ActionResultDto } from '@hr-bot/contract';
import { AlertTriangleIcon, CalendarIcon, DownloadIcon, FileSpreadsheetIcon, Loader2Icon } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { toast } from 'sonner';

import { api } from '@/api';
import { FormField } from '@/components/FormField';
import { ViewCard } from '@/components/ViewCard';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { Separator } from '@/components/ui/separator';
import { todayVn } from '@/lib/format';
import { useMe } from '@/session';
import { ADMIN_ONLY, Forbidden } from './Forbidden';

const BAD_MONTH = 'Tháng phải có dạng MM/YYYY, ví dụ 11/2026.';

type Outcome = { round: number; result: ActionResultDto } | { round: number; error: string };

const noop = () => undefined;

/** Tháng hiện tại theo giờ VN, dạng `MM/YYYY`. */
function currentMonthLabel(): string {
  const [year, month] = todayVn().split('-');
  return `${month}/${year}`;
}

/** Tháng liền trước theo giờ VN, dạng `MM/YYYY`. */
function previousMonthLabel(): string {
  const [yStr, mStr] = todayVn().split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  if (month === 1) return `12/${year - 1}`;
  return `${String(month - 1).padStart(2, '0')}/${year}`;
}

/** `MM/YYYY` hoặc `M/YYYY` thành `YYYY-MM` (API không nhận chuỗi rỗng); sai dạng thì `null`. */
function toApiMonth(text: string): string | null {
  const match = /^(\d{1,2})\/(\d{4})$/.exec(text.trim());
  if (match === null) return null;
  const month = Number(match[1]);
  return month >= 1 && month <= 12 ? `${match[2]}-${String(month).padStart(2, '0')}` : null;
}

function normalizedDisplayMonth(text: string): string | null {
  const apiMonth = toApiMonth(text);
  if (apiMonth === null) return null;
  const [year, month] = apiMonth.split('-');
  return `${month}/${year}`;
}

function ExportForm() {
  const [month, setMonth] = useState(currentMonthLabel);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [round, setRound] = useState(0);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const currentLabel = currentMonthLabel();
  const prevLabel = previousMonthLabel();
  const parsedDisplay = normalizedDisplayMonth(month);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const apiMonth = toApiMonth(month);
    if (apiMonth === null) {
      setError(BAD_MONTH);
      inputRef.current?.focus();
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
        (result) => {
          setOutcome({ round: next, result });
          if (result.kind === 'view') toast.success('Đã tạo xong file bảng công.');
          else toast.error(result.text);
        },
        (err: unknown) => {
          const msg = err instanceof Error ? err.message : String(err);
          setOutcome({ round: next, error: msg });
          toast.error(msg);
        },
      )
      .finally(() => setBusy(false));
  };

  const failure =
    outcome === null
      ? null
      : 'error' in outcome
        ? outcome.error
        : outcome.result.kind === 'message'
          ? outcome.result.text
          : null;

  return (
    <div className="grid max-w-4xl gap-6 lg:grid-cols-12">
      <Card className="gap-5 py-5 shadow-2xs lg:col-span-7">
        <CardHeader className="px-5">
          <CardTitle className="text-base">Chọn kỳ công xuất báo cáo</CardTitle>
          <CardDescription className="text-xs">
            Chọn nhanh tháng hoặc nhập kỳ công theo định dạng MM/YYYY để tổng hợp file Excel.
          </CardDescription>
        </CardHeader>
        <CardContent className="px-5">
          <form onSubmit={submit} noValidate className="flex flex-col gap-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-muted-foreground">Chọn nhanh:</span>
              <Button
                type="button"
                variant={month.trim() === currentLabel ? 'secondary' : 'outline'}
                size="sm"
                onClick={() => {
                  setMonth(currentLabel);
                  setError(null);
                }}
              >
                <CalendarIcon className="size-3.5" aria-hidden="true" />
                Tháng này ({currentLabel})
              </Button>
              <Button
                type="button"
                variant={month.trim() === prevLabel ? 'secondary' : 'outline'}
                size="sm"
                onClick={() => {
                  setMonth(prevLabel);
                  setError(null);
                }}
              >
                Tháng trước ({prevLabel})
              </Button>
            </div>

            <FormField
              label="Tháng (MM/YYYY)"
              required
              hint="Ví dụ: 11/2026 hoặc 01/2027."
              error={error}
            >
              <Input
                ref={inputRef}
                type="text"
                name="month"
                autoComplete="off"
                inputMode="numeric"
                required
                placeholder="MM/YYYY"
                value={month}
                onChange={(e) => {
                  setMonth(e.target.value);
                  setError(null);
                }}
                className="font-mono tabular-nums"
              />
            </FormField>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button type="submit" size="lg" loading={busy} className="w-full sm:w-auto">
                <DownloadIcon aria-hidden="true" />
                Xuất công
              </Button>
              {busy && (
                <p role="status" className="inline-flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2Icon className="size-4 animate-spin" aria-hidden="true" />
                  Đang tạo…
                </p>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      <div className="flex flex-col gap-4 lg:col-span-5">
        <Card className="gap-4 py-5 shadow-2xs">
          <CardHeader className="px-5">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold">
              <FileSpreadsheetIcon className="size-4 text-primary" aria-hidden="true" />
              Thông tin bản xuất
            </CardTitle>
            <CardDescription className="text-xs">Tóm tắt dữ liệu trước khi tạo bảng công</CardDescription>
          </CardHeader>
          <Separator />
          <CardContent className="px-5">
            <dl className="flex flex-col gap-3 text-sm">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">Kỳ công</dt>
                <dd className="font-semibold text-foreground tabular-nums">
                  {parsedDisplay !== null ? `Tháng ${parsedDisplay}` : 'Định dạng chưa hợp lệ'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">Định dạng tệp</dt>
                <dd>
                  <Badge variant="outline">Excel (.xlsx)</Badge>
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">Phạm vi</dt>
                <dd className="font-medium text-foreground">Toàn bộ nhân sự</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">Trạng thái</dt>
                <dd>
                  {busy ? (
                    <Badge variant="info">Đang tổng hợp</Badge>
                  ) : outcome !== null && 'result' in outcome && outcome.result.kind === 'view' ? (
                    <Badge variant="success">Đã xuất xong</Badge>
                  ) : (
                    <Badge variant="secondary">Sẵn sàng</Badge>
                  )}
                </dd>
              </div>
            </dl>
          </CardContent>
        </Card>

        {failure !== null && (
          <Alert variant="destructive">
            <AlertTriangleIcon aria-hidden="true" />
            <AlertDescription>
              <p>{failure}</p>
            </AlertDescription>
          </Alert>
        )}

        {outcome !== null && 'result' in outcome && outcome.result.kind === 'view' && (
          <ViewCard key={outcome.round} view={outcome.result.view} returnTo="/admin/xuat-cong" onResult={noop} />
        )}
      </div>
    </div>
  );
}

/** `/admin/xuat-cong`: chỉ Admin. FE gửi tháng tường minh `{month: 'YYYY-MM'}`; kết quả là link file hoặc câu báo lỗi. */
export function ExportPage() {
  const me = useMe();
  if (me.employee?.role !== 'Admin') return <Forbidden message={ADMIN_ONLY} />;
  return (
    <section>
      <PageHeader
        title="Xuất công"
        badge={<Badge variant="primary">HR Admin</Badge>}
        description="Tổng hợp và tải bảng công chi tiết theo tháng phục vụ tính lương"
      />
      <ExportForm />
    </section>
  );
}
