import type { ActionResultDto, AdminEmployeeOptionDto } from '@hr-bot/contract';
import {
  AlertTriangleIcon,
  Building2Icon,
  CheckIcon,
  ChevronsUpDownIcon,
  SearchIcon,
  ShieldCheckIcon,
  UserCheckIcon,
  UsersIcon,
} from 'lucide-react';
import { useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { toast } from 'sonner';

import { api, ApiHttpError } from '@/api';
import { ChoiceRow, FormField } from '@/components/FormField';
import { ViewCard } from '@/components/ViewCard';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FieldLegend, FieldSet } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { Textarea } from '@/components/ui/textarea';
import { formatDate, formatTime, todayVn } from '@/lib/format';
import { SLOT_LABELS } from '@/lib/labels';
import { useApi } from '@/lib/use-api';
import { cn } from '@/lib/utils';
import { Forbidden } from './Forbidden';

type Mode = 'one' | 'all';
type SlotKey = keyof typeof SLOT_LABELS;
type Errors = { personnelId?: string; reason?: string };

const SLOT_HINTS: Record<SlotKey, string> = {
  inMorning: 'Vào ca sáng',
  outMorning: 'Ra ca sáng',
  inAfternoon: 'Vào ca chiều',
  outAfternoon: 'Ra ca chiều',
};

const noop = () => undefined;

function EmployeeCombobox({
  id,
  'aria-describedby': describedBy,
  'aria-invalid': ariaInvalid,
  people,
  value,
  disabled,
  triggerRef,
  onSelect,
}: {
  id?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
  people: AdminEmployeeOptionDto[];
  value: string;
  disabled: boolean;
  triggerRef?: React.RefObject<HTMLButtonElement | null>;
  onSelect: (personnelId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const listId = useId();

  const selected = people.find((p) => p.personnelId === value) ?? null;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q === '') return people;
    return people.filter((p) => p.label.toLowerCase().includes(q) || p.personnelId.toLowerCase().includes(q));
  }, [people, search]);

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setSearch('');
      }}
    >
      <PopoverTrigger asChild>
        <Button
          ref={triggerRef}
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-invalid={ariaInvalid}
          aria-describedby={describedBy}
          disabled={disabled}
          className={cn(
            'h-10 w-full justify-between px-3 font-normal',
            selected === null && 'text-muted-foreground',
            ariaInvalid && 'border-destructive ring-destructive/20',
          )}
        >
          <span className="truncate">
            {disabled
              ? 'Bỏ trống khi chọn toàn bộ công ty'
              : selected !== null
                ? selected.label
                : 'Chọn nhân viên cần chấm hộ...'}
          </span>
          <ChevronsUpDownIcon className="ml-2 size-4 shrink-0 opacity-60" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[var(--radix-popover-trigger-width)] p-0">
        <div className="flex items-center border-b px-3 py-2">
          <SearchIcon className="mr-2 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm theo mã NV hoặc họ tên..."
            aria-label="Tìm kiếm nhân viên"
            className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
        </div>
        <ScrollArea className="max-h-60">
          <div id={listId} role="listbox" aria-label="Danh sách nhân viên" className="p-1">
            {filtered.length === 0 ? (
              <p className="px-3 py-6 text-center text-xs text-muted-foreground">Không tìm thấy nhân viên phù hợp.</p>
            ) : (
              filtered.map((person) => {
                const isSelected = person.personnelId === value;
                return (
                  <button
                    key={person.personnelId}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      onSelect(person.personnelId);
                      setOpen(false);
                      setSearch('');
                    }}
                    className={cn(
                      'flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-sm transition-colors hover:bg-accent hover:text-accent-foreground',
                      isSelected && 'bg-primary-soft/60 font-medium text-primary-soft-foreground',
                    )}
                  >
                    <span className="truncate">{person.label}</span>
                    {isSelected && <CheckIcon className="size-4 shrink-0 text-primary" aria-hidden="true" />}
                  </button>
                );
              })
            )}
          </div>
        </ScrollArea>
      </PopoverContent>
    </Popover>
  );
}

function ProxyForm({ people }: { people: AdminEmployeeOptionDto[] }) {
  const [mode, setMode] = useState<Mode>('one');
  const [personnelId, setPersonnelId] = useState('');
  const [slot, setSlot] = useState<SlotKey>('inMorning');
  const [workDate, setWorkDate] = useState(todayVn);
  const [time, setTime] = useState(() => formatTime(new Date().toISOString()));
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [confirmBulkOpen, setConfirmBulkOpen] = useState(false);
  const [outcome, setOutcome] = useState<
    { round: number; result: ActionResultDto } | { round: number; error: string } | null
  >(null);
  const [round, setRound] = useState(0);

  const employeeTriggerRef = useRef<HTMLButtonElement>(null);
  const reasonRef = useRef<HTMLTextAreaElement>(null);

  const selectedPerson = people.find((p) => p.personnelId === personnelId) ?? null;

  const executeSubmit = () => {
    if (busy) return;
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
        (result) => {
          setOutcome({ round: next, result });
          if (result.kind === 'view') toast.success('Đã ghi nhận thao tác chấm hộ.');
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

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const found: Errors = {};
    if (mode === 'one' && personnelId === '') found.personnelId = 'Chọn một nhân viên.';
    if (reason.trim() === '') found.reason = 'Lý do là bắt buộc.';
    setErrors(found);
    if (found.personnelId !== undefined) {
      employeeTriggerRef.current?.focus();
      return;
    }
    if (found.reason !== undefined) {
      reasonRef.current?.focus();
      return;
    }
    if (mode === 'all') {
      setConfirmBulkOpen(true);
      return;
    }
    executeSubmit();
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <Card className="gap-5 py-5 shadow-2xs lg:col-span-7">
        <CardHeader className="px-5">
          <CardTitle className="text-base">Thiết lập thông tin chấm hộ</CardTitle>
          <CardDescription className="text-xs">
            Mọi lượt chấm hộ đều được lưu vết kiểm toán cùng lý do và tài khoản thực hiện.
          </CardDescription>
        </CardHeader>
        <CardContent className="px-5">
          <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
            <FieldSet>
              <FieldLegend variant="label" className="mb-2 text-sm font-medium text-foreground">
                Phạm vi áp dụng
              </FieldLegend>
              <RadioGroup
                value={mode}
                onValueChange={(v) => {
                  setMode(v as Mode);
                  setErrors((prev) => ({ ...prev, personnelId: undefined }));
                }}
                aria-label="Phạm vi áp dụng"
                className="grid gap-2.5 sm:grid-cols-2"
              >
                <ChoiceRow
                  label="1 nhân viên (ghi đè mốc đã có)"
                  description="Ghi trực tiếp cho một nhân sự cụ thể."
                  selected={mode === 'one'}
                >
                  <RadioGroupItem value="one" />
                </ChoiceRow>
                <ChoiceRow
                  label="Toàn bộ công ty (chỉ điền mốc còn trống)"
                  description="Bổ sung hàng loạt khi xảy ra sự cố diện rộng."
                  selected={mode === 'all'}
                >
                  <RadioGroupItem value="all" />
                </ChoiceRow>
              </RadioGroup>
            </FieldSet>

            {mode === 'all' && (
              <Alert variant="warning" role="status">
                <AlertTriangleIcon aria-hidden="true" />
                <AlertTitle>Thao tác tác động toàn công ty</AlertTitle>
                <AlertDescription>
                  <p>
                    Hệ thống sẽ chỉ điền cho những nhân sự chưa có mốc <strong>{SLOT_LABELS[slot]}</strong> trong ngày{' '}
                    <span className="tabular-nums">{formatDate(workDate)}</span>. Mốc đã ghi trước đó được giữ nguyên.
                  </p>
                </AlertDescription>
              </Alert>
            )}

            <FormField label="Nhân viên" required={mode === 'one'} error={errors.personnelId}>
              <EmployeeCombobox
                people={people}
                value={mode === 'one' ? personnelId : ''}
                disabled={mode === 'all'}
                triggerRef={employeeTriggerRef}
                onSelect={(id) => {
                  setPersonnelId(id);
                  setErrors((prev) => ({ ...prev, personnelId: undefined }));
                }}
              />
            </FormField>

            <FieldSet>
              <FieldLegend variant="label" className="mb-2 text-sm font-medium text-foreground">
                Mốc chấm công
              </FieldLegend>
              <RadioGroup
                value={slot}
                onValueChange={(v) => setSlot(v as SlotKey)}
                aria-label="Mốc chấm công"
                className="grid grid-cols-2 gap-2.5"
              >
                {(Object.entries(SLOT_LABELS) as [SlotKey, string][]).map(([value, title]) => (
                  <ChoiceRow
                    key={value}
                    label={title}
                    description={SLOT_HINTS[value]}
                    selected={slot === value}
                    className="p-3"
                  >
                    <RadioGroupItem value={value} />
                  </ChoiceRow>
                ))}
              </RadioGroup>
            </FieldSet>

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Ngày" required>
                <Input
                  type="date"
                  name="workDate"
                  required
                  value={workDate}
                  onChange={(e) => setWorkDate(e.target.value)}
                  className="tabular-nums"
                />
              </FormField>
              <FormField label="Giờ ghi nhận" required>
                <Input
                  type="time"
                  name="time"
                  required
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  className="tabular-nums"
                />
              </FormField>
            </div>

            <FormField
              label="Lý do (bắt buộc)"
              required
              counter={`${reason.length}/500`}
              error={errors.reason}
            >
              <Textarea
                ref={reasonRef}
                name="reason"
                maxLength={500}
                rows={3}
                placeholder="Ví dụ: Thiết bị lỗi mạng nội bộ, mất điện văn phòng..."
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  setErrors((prev) => ({ ...prev, reason: undefined }));
                }}
              />
            </FormField>

            <div className="flex justify-end pt-1">
              <Button type="submit" size="lg" loading={busy} className="w-full sm:w-auto">
                <UserCheckIcon aria-hidden="true" />
                Chấm hộ
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <div className="flex flex-col gap-4 lg:col-span-5">
        <Card className="gap-4 py-5 shadow-2xs lg:sticky lg:top-20">
          <CardHeader className="px-5">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                <ShieldCheckIcon className="size-4 text-primary" aria-hidden="true" />
                Tóm tắt thao tác
              </CardTitle>
              <Badge variant={mode === 'all' ? 'warning' : 'primary'}>
                {mode === 'all' ? 'Toàn công ty' : 'Cá nhân'}
              </Badge>
            </div>
            <CardDescription className="text-xs">Kiểm tra lại trước khi ghi vào bảng công</CardDescription>
          </CardHeader>
          <Separator />
          <CardContent className="px-5">
            <dl className="flex flex-col gap-3 text-sm">
              <div className="flex items-start justify-between gap-3">
                <dt className="flex items-center gap-1.5 text-muted-foreground">
                  {mode === 'all' ? (
                    <Building2Icon className="size-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <UsersIcon className="size-3.5 shrink-0" aria-hidden="true" />
                  )}
                  Đối tượng
                </dt>
                <dd className="text-right font-medium text-foreground">
                  {mode === 'all' ? `Toàn bộ (${people.length} nhân sự)` : selectedPerson?.label ?? 'Chưa chọn'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">Mốc giờ</dt>
                <dd>
                  <Badge variant="outline">{SLOT_LABELS[slot]}</Badge>
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">Thời điểm</dt>
                <dd className="font-semibold text-foreground tabular-nums">
                  {time || '—'} · {formatDate(workDate)}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-muted-foreground">Quy tắc ghi</dt>
                <dd className="text-right text-xs font-medium text-muted-foreground">
                  {mode === 'all' ? 'Chỉ điền mốc còn trống' : 'Ghi đè mốc đã có'}
                </dd>
              </div>
            </dl>
          </CardContent>
        </Card>

        {outcome !== null && 'error' in outcome && (
          <Alert variant="destructive">
            <AlertTriangleIcon aria-hidden="true" />
            <AlertDescription>
              <p>{outcome.error}</p>
            </AlertDescription>
          </Alert>
        )}
        {outcome !== null && 'result' in outcome && outcome.result.kind === 'message' && (
          <Alert variant="destructive">
            <AlertTriangleIcon aria-hidden="true" />
            <AlertDescription>
              <p>{outcome.result.text}</p>
            </AlertDescription>
          </Alert>
        )}
        {outcome !== null && 'result' in outcome && outcome.result.kind === 'view' && (
          <ViewCard key={outcome.round} view={outcome.result.view} returnTo="/admin/cham-ho" onResult={noop} />
        )}
      </div>

      <AlertDialog open={confirmBulkOpen} onOpenChange={setConfirmBulkOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Xác nhận chấm hộ toàn bộ công ty?</AlertDialogTitle>
            <AlertDialogDescription>
              Hệ thống sẽ điền mốc <strong>{SLOT_LABELS[slot]}</strong> lúc{' '}
              <strong className="tabular-nums">{time}</strong> ngày{' '}
              <strong className="tabular-nums">{formatDate(workDate)}</strong> cho tất cả nhân sự còn trống mốc này.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Hủy</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmBulkOpen(false);
                executeSubmit();
              }}
            >
              Xác nhận chấm hộ
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** `/admin/cham-ho`: chỉ Admin; server trả 403 cho người khác. Kết quả hiện ngay trên trang, không tải lại. */
export function AdminProxyPage() {
  const { state, retry } = useApi<AdminEmployeeOptionDto[]>('/api/admin/employees');
  if (state.status === 'error' && state.error instanceof ApiHttpError && state.error.status === 403) {
    return <Forbidden message={state.error.message} />;
  }
  return (
    <section>
      <PageHeader
        title="Chấm hộ"
        badge={<Badge variant="primary">HR Admin</Badge>}
        description="Ghi nhận hoặc bổ sung mốc giờ chấm công thay mặt nhân viên hoặc toàn công ty"
      />
      {state.status === 'loading' && <LoadingState variant="form" />}
      {state.status === 'error' && <ErrorState onRetry={retry}>{state.error.message}</ErrorState>}
      {state.status === 'ready' && <ProxyForm people={state.data} />}
    </section>
  );
}
