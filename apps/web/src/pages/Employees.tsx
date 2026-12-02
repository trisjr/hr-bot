import type { EmployeeDto, EmployeeImportResultDto, NewEmployeeDto, Role } from '@hr-bot/contract';
import { DownloadIcon, FileUpIcon, UserPlusIcon, UsersIcon } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { toast } from 'sonner';

import { api, ApiHttpError } from '@/api';
import { ChoiceRow, FormField } from '@/components/FormField';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DataTable } from '@/components/ui/data-table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { formatDate, todayVn } from '@/lib/format';
import { ROLE_LABELS } from '@/lib/labels';
import { useApi } from '@/lib/use-api';
import { useMe } from '@/session';
import { Forbidden } from './Forbidden';

/** Câu 403 của trang (khớp `EMPLOYEES_FORBIDDEN` của API). */
export const EMPLOYEES_FORBIDDEN = 'Chỉ owner và Admin dùng được trang này.';

const ROLES: Role[] = ['Member', 'Head', 'Admin', 'CEO'];

/** File mẫu: cột như `import:hr`; ô true/false nhận cả có/không/1/0, ô trống là true. */
const TEMPLATE = [
  'PersonnelID,FullName,Email,Unit,Role,ClickUpUserId,AttendanceRequired,LogworkRequired,Active,StartDate,EndDate',
  'TNM001,Nguyễn Văn A,a@tenomad.vn,Ocean,Member,,true,true,true,2026-01-01,',
].join('\r\n');
// BOM để Excel mở đúng tiếng Việt.
const TEMPLATE_HREF = `data:text/csv;charset=utf-8,${encodeURIComponent(String.fromCharCode(0xfeff) + TEMPLATE)}`;

type ServerError = { message: string; errors: string[] };

const serverErrorOf = (err: unknown): ServerError =>
  err instanceof ApiHttpError
    ? { message: err.message, errors: err.errors.length > 1 ? err.errors : [] }
    : { message: err instanceof Error ? err.message : String(err), errors: [] };

/** Lỗi server trả: câu chính, kèm danh sách khi có nhiều lỗi. */
function ServerErrors({ message, errors }: ServerError) {
  return (
    <Alert variant="destructive">
      <AlertTitle>{message}</AlertTitle>
      {errors.length > 0 && (
        <AlertDescription>
          <ul className="max-h-48 list-disc overflow-y-auto pl-4">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </AlertDescription>
      )}
    </Alert>
  );
}

type FieldErrors = Partial<Record<'personnelId' | 'fullName' | 'email' | 'startDate', string>>;

const emptyForm = (): NewEmployeeDto => ({
  personnelId: '',
  fullName: '',
  email: '',
  unit: '',
  role: 'Member',
  clickUpUserId: '',
  attendanceRequired: true,
  logworkRequired: true,
  active: true,
  startDate: todayVn(),
  endDate: '',
});

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}

function AddEmployeeDialog({ open, onOpenChange, onSaved }: DialogProps) {
  const [form, setForm] = useState(emptyForm);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<ServerError | null>(null);
  const [busy, setBusy] = useState(false);

  const set = <K extends keyof NewEmployeeDto>(key: K, value: NewEmployeeDto[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setFieldErrors((e) => ({ ...e, [key]: undefined }));
  };

  const changeOpen = (next: boolean) => {
    if (!next) {
      setForm(emptyForm());
      setFieldErrors({});
      setServerError(null);
    }
    onOpenChange(next);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const found: FieldErrors = {};
    if (form.personnelId.trim() === '') found.personnelId = 'Nhập mã nhân viên.';
    if (form.fullName.trim() === '') found.fullName = 'Nhập họ tên.';
    if (!/^[^\s@]+@[^\s@]+$/.test(form.email.trim())) found.email = 'Nhập email đăng nhập hợp lệ.';
    if (form.startDate === '') found.startDate = 'Chọn ngày bắt đầu.';
    setFieldErrors(found);
    if (Object.keys(found).length > 0) return;
    setServerError(null);
    setBusy(true);
    api
      .post<EmployeeDto>('/api/employees', form)
      .then(
        (saved) => {
          toast.success(`Đã thêm ${saved.fullName} (${saved.personnelId}).`);
          onSaved();
          changeOpen(false);
        },
        (err: unknown) => setServerError(serverErrorOf(err)),
      )
      .finally(() => setBusy(false));
  };

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Thêm nhân viên</DialogTitle>
          <DialogDescription>Email là địa chỉ nhân viên dùng để đăng nhập HR Portal.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          {serverError !== null && <ServerErrors {...serverError} />}
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Mã nhân viên" required error={fieldErrors.personnelId}>
              <Input value={form.personnelId} onChange={(e) => set('personnelId', e.target.value)} placeholder="TNM001" />
            </FormField>
            <FormField label="Họ tên" required error={fieldErrors.fullName}>
              <Input value={form.fullName} onChange={(e) => set('fullName', e.target.value)} />
            </FormField>
            <FormField label="Email" required error={fieldErrors.email}>
              <Input type="email" value={form.email} onChange={(e) => set('email', e.target.value)} />
            </FormField>
            <FormField label="Đơn vị" hint="Bỏ trống với Admin, CEO không thuộc đơn vị nào.">
              <Input value={form.unit} onChange={(e) => set('unit', e.target.value)} />
            </FormField>
            <FormField label="Vai trò" required>
              <Select value={form.role} onValueChange={(v) => set('role', v as Role)}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ROLES.map((r) => (
                    <SelectItem key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField label="ClickUp user ID">
              <Input value={form.clickUpUserId} onChange={(e) => set('clickUpUserId', e.target.value)} />
            </FormField>
            <FormField label="Ngày bắt đầu" required error={fieldErrors.startDate}>
              <Input type="date" value={form.startDate} onChange={(e) => set('startDate', e.target.value)} className="tabular-nums" />
            </FormField>
            <FormField label="Ngày kết thúc">
              <Input type="date" value={form.endDate} onChange={(e) => set('endDate', e.target.value)} className="tabular-nums" />
            </FormField>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-3">
            <ChoiceRow label="Cần chấm công">
              <Checkbox checked={form.attendanceRequired} onCheckedChange={(v) => set('attendanceRequired', v === true)} />
            </ChoiceRow>
            <ChoiceRow label="Cần logwork">
              <Checkbox checked={form.logworkRequired} onCheckedChange={(v) => set('logworkRequired', v === true)} />
            </ChoiceRow>
            <ChoiceRow label="Đang làm việc">
              <Checkbox checked={form.active} onCheckedChange={(v) => set('active', v === true)} />
            </ChoiceRow>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => changeOpen(false)}>
              Hủy
            </Button>
            <Button type="submit" loading={busy}>
              <UserPlusIcon aria-hidden="true" />
              Lưu nhân viên
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ImportDialog({ open, onOpenChange, onSaved }: DialogProps) {
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<ServerError | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const changeOpen = (next: boolean) => {
    if (!next) {
      setFile(null);
      setFileError(null);
      setServerError(null);
    }
    onOpenChange(next);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (file === null) {
      setFileError('Chọn file .csv hoặc .xlsx.');
      inputRef.current?.focus();
      return;
    }
    setServerError(null);
    setBusy(true);
    const form = new FormData();
    form.set('file', file);
    api
      .postForm<EmployeeImportResultDto>('/api/employees/import', form)
      .then(
        ({ created, updated }) => {
          toast.success(`Đã thêm ${created} và cập nhật ${updated} nhân viên.`);
          onSaved();
          changeOpen(false);
        },
        (err: unknown) => setServerError(serverErrorOf(err)),
      )
      .finally(() => setBusy(false));
  };

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Import nhân viên</DialogTitle>
          <DialogDescription>
            File .csv (UTF-8) hoặc .xlsx (đọc sheet đầu tiên), hàng đầu là tên cột như file mẫu. File có lỗi thì không
            dòng nào được ghi.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <Alert variant="warning" role="note">
            <AlertTitle>Người đã có mã sẽ được ghi đè theo file</AlertTitle>
            <AlertDescription>
              Ô để trống được hiểu là xóa (Unit, ClickUpUserId, EndDate) hoặc là &quot;có&quot; (AttendanceRequired,
              LogworkRequired, Active). Cột nào không có trong file thì giữ nguyên giá trị cũ.
            </AlertDescription>
          </Alert>
          {serverError !== null && <ServerErrors {...serverError} />}
          <FormField
            label="File nhân viên"
            required
            error={fileError}
            hint="Cột bắt buộc: PersonnelID, FullName, Email, Role, StartDate (YYYY-MM-DD). Tối đa 2 MB."
          >
            <Input
              ref={inputRef}
              type="file"
              accept=".csv,.xlsx"
              onChange={(e) => {
                setFile(e.target.files?.[0] ?? null);
                setFileError(null);
                setServerError(null);
              }}
            />
          </FormField>
          <DialogFooter className="sm:justify-between">
            <Button asChild variant="link" className="px-0">
              <a href={TEMPLATE_HREF} download="nhan-vien-mau.csv">
                <DownloadIcon aria-hidden="true" />
                Tải file mẫu
              </a>
            </Button>
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <Button type="button" variant="outline" onClick={() => changeOpen(false)}>
                Hủy
              </Button>
              <Button type="submit" loading={busy}>
                <FileUpIcon aria-hidden="true" />
                Import file
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EmployeeTable({ people }: { people: EmployeeDto[] }) {
  return (
    <DataTable
      caption="Danh sách nhân viên"
      columns={['Mã NV', 'Họ tên', 'Email', 'Đơn vị', 'Vai trò', 'Ngày bắt đầu', 'Trạng thái']}
      rowHeader
      stack
      rows={people.map((p) => [
        <span className="font-mono text-xs">{p.personnelId}</span>,
        p.fullName,
        p.email,
        p.unit ?? '—',
        ROLE_LABELS[p.role],
        <span className="tabular-nums">{formatDate(p.startDate)}</span>,
        p.active ? <Badge variant="success">Đang làm</Badge> : <Badge variant="outline">Đã nghỉ</Badge>,
      ])}
    />
  );
}

function EmployeesContent() {
  const { state, retry, refresh } = useApi<EmployeeDto[]>('/api/employees');
  const [dialog, setDialog] = useState<'add' | 'import' | null>(null);

  return (
    <section>
      <PageHeader
        title="Nhân viên"
        badge={state.status === 'ready' ? <Badge variant="primary">{state.data.length} người</Badge> : undefined}
        description="Danh sách nhân viên dùng cho chấm công, báo cáo và đăng nhập"
        actions={
          <>
            <Button variant="outline" onClick={() => setDialog('import')}>
              <FileUpIcon aria-hidden="true" />
              Import CSV/Excel
            </Button>
            <Button onClick={() => setDialog('add')}>
              <UserPlusIcon aria-hidden="true" />
              Thêm nhân viên
            </Button>
          </>
        }
      />
      {state.status === 'loading' && <LoadingState variant="table" />}
      {state.status === 'error' && <ErrorState onRetry={retry}>{state.error.message}</ErrorState>}
      {state.status === 'ready' &&
        (state.data.length === 0 ? (
          <EmptyState title="Chưa có nhân viên nào" icon={<UsersIcon className="size-5" aria-hidden="true" />}>
            Thêm từng người hoặc import danh sách từ file CSV/Excel.
          </EmptyState>
        ) : (
          <EmployeeTable people={state.data} />
        ))}
      <AddEmployeeDialog open={dialog === 'add'} onOpenChange={(o) => setDialog(o ? 'add' : null)} onSaved={refresh} />
      <ImportDialog open={dialog === 'import'} onOpenChange={(o) => setDialog(o ? 'import' : null)} onSaved={refresh} />
    </section>
  );
}

export function EmployeesPage() {
  const me = useMe();
  if (!me.isOwner && me.employee?.role !== 'Admin') return <Forbidden message={EMPLOYEES_FORBIDDEN} />;
  return <EmployeesContent />;
}
