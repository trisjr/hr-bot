import type { ActionResultDto, LogworkDayDto, LogworkMonthDto } from '@hr-bot/contract';
import { AlertCircleIcon, ChevronLeftIcon, ChevronRightIcon, ClipboardListIcon, InfoIcon, PlusIcon } from 'lucide-react';
import { useId, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { toast } from 'sonner';

import { api, ApiHttpError } from '@/api';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { EntryRow, LineForm } from '@/components/view-cards/LogworkEditor';
import type { Act } from '@/components/view-cards/shared';
import { formatDate, formatDateTime, formatLongDate, todayVn } from '@/lib/format';
import { useApi } from '@/lib/use-api';
import { cn } from '@/lib/utils';
import { useMe } from '@/session';
import { Forbidden } from './Forbidden';
import { NotFoundPage } from './NotFound';

/** `YYYY-MM`, khớp `parseMonth` của API. */
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

const thisMonth = () => todayVn().slice(0, 7);

/** Tháng cách `month` `n` tháng. */
function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
}

const monthFormatter = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const monthName = (month: string) => monthFormatter.format(new Date(`${month}-01T00:00:00Z`));

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

/** Các tuần có ngày của tháng, Thứ 2 tới Thứ 6; ô ngoài tháng là `null`. */
function weeksOf(month: string): (string | null)[][] {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const offset = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const weeks: (string | null)[][] = [];
  for (let start = 1 - offset; start <= lastDay; start += 7) {
    const week = WEEKDAYS.map((_, i) => {
      const day = start + i;
      return day >= 1 && day <= lastDay ? `${month}-${String(day).padStart(2, '0')}` : null;
    });
    if (week.some((d) => d !== null)) weeks.push(week);
  }
  return weeks;
}

type DayTone = 'logged' | 'missing' | 'leave';

/** Ngày nghỉ phép có dòng thì tính là đã logwork. */
const toneOf = (d: LogworkDayDto): DayTone => (d.entries.length > 0 ? 'logged' : d.onLeave ? 'leave' : 'missing');

const TONE: Record<DayTone, { legend: string; status: string; cell: string; swatch: string }> = {
  logged: {
    legend: 'Logged',
    status: 'text-info',
    cell: 'border-info-border bg-info-soft text-info-soft-foreground',
    swatch: 'bg-info',
  },
  missing: {
    legend: 'No logwork',
    status: 'text-warning',
    cell: 'border-warning-border bg-warning-soft text-warning-soft-foreground',
    swatch: 'bg-warning',
  },
  leave: {
    legend: 'On leave',
    status: 'text-muted-foreground',
    cell: 'border-dashed border-input bg-muted/40 text-muted-foreground',
    swatch: 'border border-dashed border-input',
  },
};

function statusText(d: LogworkDayDto): string {
  const n = d.entries.length;
  return n > 0 ? `${n} ${n === 1 ? 'line' : 'lines'}` : TONE[toneOf(d)].legend;
}

/** Người và ngày của các lượt ghi trong một panel ngày. */
type DayTarget = { personnelId: string; workDate: string };

/**
 * Bảng tháng: các tuần làm việc, mỗi ô một ngày nhập logwork tô theo trạng thái và dẫn tới panel của ngày đó. Ngày
 * không nhập logwork (lễ, chưa tới, trước cutover) chỉ có số mờ.
 */
function MonthIndex({ data }: { data: LogworkMonthDto }) {
  const byDate = new Map(data.days.map((d) => [d.date, d]));
  const missing = data.days.filter((d) => toneOf(d) === 'missing').length;
  const today = todayVn();

  return (
    <nav aria-label={`Days of ${monthName(data.month)}`} className="rounded-md border bg-card lg:sticky lg:top-20">
      <div className="flex items-center justify-between gap-3 px-3.5 py-2">
        <p className="label-caps text-label">Working days</p>
        <p className={cn('label-caps', missing > 0 ? 'text-warning' : 'text-info')}>
          {missing > 0 ? `${missing} missing` : 'All logged'}
        </p>
      </div>
      <div className="grid grid-cols-5 gap-1.5 border-t px-3.5 py-3">
        {WEEKDAYS.map((w) => (
          <span key={w} aria-hidden="true" className="label-caps text-center text-muted-foreground">
            {w}
          </span>
        ))}
        {weeksOf(data.month)
          .flat()
          .map((date, i) => {
            if (date === null) return <span key={i} aria-hidden="true" />;
            const day = byDate.get(date);
            const n = Number(date.slice(8));
            if (day === undefined) {
              return (
                <span
                  key={date}
                  aria-hidden="true"
                  className="flex h-11 items-center justify-center font-mono text-sm text-muted-foreground/70 tabular-nums md:h-9"
                >
                  {n}
                </span>
              );
            }
            return (
              <a
                key={date}
                href={`#day-${date}`}
                aria-label={`${formatLongDate(date)}: ${statusText(day).toLowerCase()}`}
                aria-current={date === today ? 'date' : undefined}
                className={cn(
                  'flex h-11 items-center justify-center rounded-sm border font-mono text-sm font-semibold tabular-nums no-underline transition-colors hover:border-current md:h-9',
                  TONE[toneOf(day)].cell,
                  date === today && 'underline decoration-2 underline-offset-4',
                )}
              >
                {n}
              </a>
            );
          })}
      </div>
      <ul aria-hidden="true" className="flex flex-wrap gap-x-4 gap-y-1 border-t px-3.5 py-2.5 text-[13px] text-subtle-foreground">
        {(['logged', 'missing', 'leave'] as const).map((t) => (
          <li key={t} className="flex items-center gap-1.5">
            <span className={cn('size-2.5 rounded-sm', TONE[t].swatch)} />
            {TONE[t].legend}
          </li>
        ))}
      </ul>
    </nav>
  );
}

interface Notice {
  date: string;
  tone: 'info' | 'error';
  text: string;
}

/**
 * Lượt ghi logwork của trang: một lượt một lúc, mọi nút khóa chung tới khi xong. Server trả màn Check-out của ngày đó
 * nhưng trang không dùng: xong thì tải lại cả tháng (kể cả khi lỗi, vì server có thể đã ghi), để gợi ý của các ngày sau
 * cũng đổi theo. Thông báo hay lỗi hiện ở ngày vừa ghi.
 */
function useLogworkWrites(onChanged: () => void) {
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  const actFor = (date: string): Act => ({
    busy,
    run: (key, fields) => {
      if (busy !== null) return;
      setBusy(key);
      setNotice(null);
      api.post<ActionResultDto>('/api/actions', fields).then(
        (result) => {
          setBusy(null);
          if (result.kind === 'message') {
            setNotice({ date, tone: 'info', text: result.text });
            toast.info(result.text);
          } else {
            toast.success('Logwork updated.');
          }
          onChanged();
        },
        (e: unknown) => {
          const text = e instanceof Error ? e.message : String(e);
          setBusy(null);
          setNotice({ date, tone: 'error', text });
          toast.error(text);
          onChanged();
        },
      );
    },
  });

  return { actFor, notice };
}

/** Nút mở form thêm dòng của một ngày. Dòng mới về thì `key` ở cha đổi, form đóng; server từ chối thì bản nháp còn nguyên. */
function AddLine({ day, categories, base, act }: { day: LogworkDayDto; categories: string[]; base: DayTarget; act: Act }) {
  const [open, setOpen] = useState(false);
  const busyKey = `logwork-add-${day.date}`;

  if (!open) {
    return (
      <div className="border-t p-1.5">
        <Button
          variant="ghost"
          className="h-11 w-full justify-start px-2 md:h-9"
          disabled={act.busy !== null}
          onClick={() => setOpen(true)}
        >
          <PlusIcon aria-hidden="true" />
          Add line
        </Button>
      </div>
    );
  }
  return (
    <div className="border-t p-3">
      <LineForm
        name="Add logwork"
        categories={categories}
        initial={{ category: '', content: '', status: 'Done' }}
        submitLabel="Add line"
        busyKey={busyKey}
        act={act}
        suggestion={day.suggestion}
        onSubmit={(fields) => act.run(busyKey, { verb: 'addLogwork', ...base, ...fields })}
        onCancel={() => setOpen(false)}
      />
    </div>
  );
}

/** Một ngày nhập logwork: ngày và trạng thái, các dòng, và nút thêm dòng khi tháng chưa chốt. */
function DayPanel({
  day,
  categories,
  closed,
  base,
  act,
  notice,
}: {
  day: LogworkDayDto;
  categories: string[];
  closed: boolean;
  base: DayTarget;
  act: Act;
  notice: Notice | null;
}) {
  const headingId = useId();
  const tone = toneOf(day);

  return (
    <section
      id={`day-${day.date}`}
      aria-labelledby={headingId}
      className={cn('scroll-mt-20 rounded-md border bg-card', tone === 'leave' && 'border-dashed bg-muted/40')}
    >
      <div className="flex items-center justify-between gap-3 px-3.5 py-2">
        <h2 id={headingId} className="label-caps text-label">
          <time dateTime={day.date}>{formatLongDate(day.date)}</time>
        </h2>
        <p className={cn('label-caps shrink-0', TONE[tone].status)}>{statusText(day)}</p>
      </div>
      {day.entries.length > 0 && (
        <ul aria-label={`Logwork on ${formatDate(day.date)}`} className="divide-y border-t">
          {/* Khóa theo cả nội dung: sửa thành công thì dòng dựng lại và đóng form sửa. */}
          {day.entries.map((e) => (
            <EntryRow
              key={`${e.lineId}|${e.category}|${e.status}|${e.content}`}
              entry={e}
              categories={categories}
              base={base}
              act={act}
              readOnly={closed}
            />
          ))}
        </ul>
      )}
      {!closed && (
        <AddLine key={day.entries.map((e) => e.lineId).join(' ')} day={day} categories={categories} base={base} act={act} />
      )}
      {notice !== null && (
        <Alert
          variant={notice.tone === 'error' ? 'destructive' : 'info'}
          role={notice.tone === 'error' ? 'alert' : 'status'}
          className="mx-3.5 mb-3 w-auto"
        >
          {notice.tone === 'error' ? <AlertCircleIcon aria-hidden="true" /> : <InfoIcon aria-hidden="true" />}
          <AlertDescription>
            <p>{notice.text}</p>
          </AlertDescription>
        </Alert>
      )}
    </section>
  );
}

function noDaysText({ month, cutoverDate }: LogworkMonthDto): string {
  if (cutoverDate === null) return 'Logwork is not entered on this site yet.';
  if (month < cutoverDate.slice(0, 7)) return `Logwork before ${formatDate(cutoverDate)} is read from ClickUp.`;
  return 'This month has no working days to log yet.';
}

function LogworkMonth({ data, onChanged }: { data: LogworkMonthDto; onChanged: () => void }) {
  const me = useMe();
  const writes = useLogworkWrites(onChanged);
  const icon = <ClipboardListIcon className="size-5" aria-hidden="true" />;

  if (!data.required) {
    return (
      <EmptyState title="You do not need to log work" icon={icon}>
        Logwork is not required for your account.
      </EmptyState>
    );
  }
  if (data.days.length === 0) {
    return (
      <EmptyState title="No working days to log" icon={icon}>
        {noDaysText(data)}
      </EmptyState>
    );
  }

  const personnelId = me.employee?.personnelId ?? '';
  return (
    <div className="grid gap-3 sm:gap-4 lg:grid-cols-[20rem_minmax(0,1fr)] lg:items-start lg:gap-8">
      <MonthIndex data={data} />
      <div className="flex flex-col gap-3 sm:gap-4">
        {data.days.map((day) => (
          <DayPanel
            key={day.date}
            day={day}
            categories={data.categories}
            closed={data.closed}
            base={{ personnelId, workDate: day.date }}
            act={writes.actFor(day.date)}
            notice={writes.notice?.date === day.date ? writes.notice : null}
          />
        ))}
      </div>
    </div>
  );
}

/** Tháng trước, tháng sau (tới tháng hiện tại) và nút về tháng này, cùng khung với thanh chọn kỳ của báo cáo. */
function MonthToolbar({ month }: { month: string }) {
  const current = thisMonth();
  const pager = 'h-11 w-11 px-0 md:h-9 @md:w-auto @md:px-3';
  const next = (
    <>
      <span className="sr-only @md:not-sr-only">Next month</span>
      <ChevronRightIcon className="size-4" aria-hidden="true" />
    </>
  );

  return (
    <div className="@container mb-6">
      <div className="flex items-center gap-1.5">
        <Button asChild variant="outline" className={pager}>
          <Link to={`/logwork/${shiftMonth(month, -1)}`}>
            <ChevronLeftIcon className="size-4" aria-hidden="true" />
            <span className="sr-only @md:not-sr-only">Previous month</span>
          </Link>
        </Button>
        <p className="min-w-0 flex-1 text-center font-display text-base font-semibold @2xl:w-44 @2xl:flex-none">
          {monthName(month)}
        </p>
        {month < current ? (
          <Button asChild variant="outline" className={pager}>
            <Link to={`/logwork/${shiftMonth(month, 1)}`}>{next}</Link>
          </Button>
        ) : (
          <Button variant="outline" className={pager} disabled>
            {next}
          </Button>
        )}
        {month !== current && (
          <Button asChild variant="secondary" className="h-11 md:h-9">
            <Link to={`/logwork/${current}`}>This month</Link>
          </Button>
        )}
      </div>
    </div>
  );
}

const ABOUT = 'Your working days and the work you logged on each.';

/** Hạn sửa của tháng; tháng không có ngày nào (kể cả người không phải logwork) thì giữ câu giới thiệu. */
function description(data: LogworkMonthDto): string {
  if (data.days.length === 0) return ABOUT;
  const at = formatDateTime(data.closesAt);
  return data.closed
    ? `This month closed on ${at}. Logwork can no longer be changed.`
    : `You can add or fix logwork for any day of this month until ${at}.`;
}

function LogworkLoader({ month }: { month: string }) {
  const { state, retry, refresh } = useApi<LogworkMonthDto>(`/api/logwork/${month}`);

  if (state.status === 'error' && state.error instanceof ApiHttpError) {
    if (state.error.status === 404) return <NotFoundPage />;
    if (state.error.status === 403) return <Forbidden message={state.error.message} />;
  }

  return (
    <section>
      <PageHeader
        title="Logwork"
        description={state.status === 'ready' ? description(state.data) : ABOUT}
      />
      <MonthToolbar month={month} />
      {state.status === 'loading' && <LoadingState variant="logwork" />}
      {state.status === 'error' && <ErrorState onRetry={retry}>{state.error.message}</ErrorState>}
      {state.status === 'ready' && <LogworkMonth data={state.data} onChanged={refresh} />}
    </section>
  );
}

/** `/logwork/:month`: logwork của chính người xem theo tháng (#59). Đổi tháng thì bắt đầu lại từ trạng thái đang tải. */
export function LogworkPage() {
  const { month = '' } = useParams();
  if (!MONTH.test(month)) return <NotFoundPage />;
  return <LogworkLoader key={month} month={month} />;
}

/** `/logwork`: tháng hiện tại theo giờ VN. */
export const LogworkRedirect = () => <Navigate to={`/logwork/${thisMonth()}`} replace />;
