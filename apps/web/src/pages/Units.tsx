import type { UnitDto } from '@hr-portal/contract';
import { Building2Icon, PencilIcon, PlusIcon, SaveIcon } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';

import { api } from '@/api';
import { FormField } from '@/components/FormField';
import { Alert, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { useApi } from '@/lib/use-api';
import { useMe } from '@/session';
import { EMPLOYEES_FORBIDDEN } from './Employees';
import { Forbidden } from './Forbidden';

const API = '/api/units';

const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Form thêm một Unit theo tên; lỗi 400 của server (tên rỗng hoặc trùng) hiện ngay trên form. */
function AddUnitForm({ onSaved }: { onSaved: () => void }) {
  const [name, setName] = useState('');
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setServerError(null);
    setBusy(true);
    api
      .post<UnitDto>(API, { name })
      .then(
        (saved) => {
          toast.success(`Added ${saved.name}.`);
          setName('');
          onSaved();
        },
        (err: unknown) => setServerError(messageOf(err)),
      )
      .finally(() => setBusy(false));
  };

  return (
    <form onSubmit={submit} noValidate className="mb-6 flex max-w-md flex-col gap-4">
      {serverError !== null && (
        <Alert variant="destructive">
          <AlertTitle>{serverError}</AlertTitle>
        </Alert>
      )}
      <FormField label="Unit name">
        <Input
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setServerError(null);
          }}
        />
      </FormField>
      <div>
        <Button type="submit" loading={busy}>
          <PlusIcon aria-hidden="true" />
          Add Unit
        </Button>
      </div>
    </form>
  );
}

/** Dialog đổi tên một Unit; lỗi 400 của server (tên rỗng hoặc trùng) hiện trong dialog. */
function RenameDialog({ target, onClose, onSaved }: { target: UnitDto | null; onClose: () => void; onSaved: () => void }) {
  // Giữ Unit vừa mở để nội dung không đổi trong lúc dialog chạy hiệu ứng đóng.
  const [shown, setShown] = useState(target);
  const [name, setName] = useState('');
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (target !== null && target !== shown) {
    setShown(target);
    setName(target.name);
    setServerError(null);
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (busy || shown === null) return;
    setServerError(null);
    setBusy(true);
    api
      .put<UnitDto>(`${API}/${encodeURIComponent(shown.id)}`, { name })
      .then(
        (saved) => {
          toast.success(`Renamed to ${saved.name}.`);
          onSaved();
          onClose();
        },
        (err: unknown) => setServerError(messageOf(err)),
      )
      .finally(() => setBusy(false));
  };

  return (
    <Dialog open={target !== null} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Rename Unit</DialogTitle>
          <DialogDescription>The new name shows everywhere, including past reports and the timesheet export.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          {serverError !== null && (
            <Alert variant="destructive">
              <AlertTitle>{serverError}</AlertTitle>
            </Alert>
          )}
          <FormField label="Name">
            <Input
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setServerError(null);
              }}
            />
          </FormField>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={busy}>
              <SaveIcon aria-hidden="true" />
              Save changes
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function UnitsContent() {
  const { state, retry, refresh } = useApi<UnitDto[]>(API);
  const [renaming, setRenaming] = useState<UnitDto | null>(null);

  return (
    <section>
      <PageHeader
        title="Units"
        badge={state.status === 'ready' ? <Badge variant="secondary">{state.data.filter((u) => u.active).length} active</Badge> : undefined}
        description="Units that employees can be assigned to. Inactive Units cannot be assigned to anyone new."
      />
      <AddUnitForm onSaved={refresh} />
      {state.status === 'loading' && <LoadingState variant="table" />}
      {state.status === 'error' && <ErrorState onRetry={retry}>{state.error.message}</ErrorState>}
      {state.status === 'ready' &&
        (state.data.length === 0 ? (
          <EmptyState title="No Units yet" icon={<Building2Icon className="size-5" aria-hidden="true" />}>
            Add a Unit so employees can be assigned to it.
          </EmptyState>
        ) : (
          <DataTable
            caption="Unit list"
            columns={['Name', 'Status', '']}
            rowHeader
            stack
            rows={state.data.map((u) => [
              u.name,
              u.active ? <Badge variant="success">Active</Badge> : <Badge variant="outline">Inactive</Badge>,
              <div className="flex justify-end">
                <Button variant="ghost" size="icon" aria-label={`Rename ${u.name}`} onClick={() => setRenaming(u)}>
                  <PencilIcon aria-hidden="true" />
                </Button>
              </div>,
            ])}
          />
        ))}
      <RenameDialog target={renaming} onClose={() => setRenaming(null)} onSaved={refresh} />
    </section>
  );
}

export function UnitsPage() {
  const me = useMe();
  if (!me.isOwner && me.employee?.role !== 'Admin') return <Forbidden message={EMPLOYEES_FORBIDDEN} />;
  return <UnitsContent />;
}
