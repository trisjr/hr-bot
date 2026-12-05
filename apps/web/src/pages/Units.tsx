import type { UnitDto } from '@hr-portal/contract';
import { Building2Icon, PlusIcon } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';

import { api } from '@/api';
import { FormField } from '@/components/FormField';
import { Alert, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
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

function UnitsContent() {
  const { state, retry, refresh } = useApi<UnitDto[]>(API);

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
            columns={['Name', 'Status']}
            rowHeader
            stack
            rows={state.data.map((u) => [
              u.name,
              u.active ? <Badge variant="success">Active</Badge> : <Badge variant="outline">Inactive</Badge>,
            ])}
          />
        ))}
    </section>
  );
}

export function UnitsPage() {
  const me = useMe();
  if (!me.isOwner && me.employee?.role !== 'Admin') return <Forbidden message={EMPLOYEES_FORBIDDEN} />;
  return <UnitsContent />;
}
