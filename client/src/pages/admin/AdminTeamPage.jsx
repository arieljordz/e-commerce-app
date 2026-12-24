import { useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createAdmin, listAdmins, listAuditLogs } from '../../services/adminOpsApi.js';
import { useListParams } from '../../features/admin-ops/useListParams.js';
import { formatDateTime } from '../../features/orders/orderStatus.js';
import { Panel, SelectField } from '../../components/ui/Fields.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { PasswordField } from '../../components/ui/PasswordField.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { useFocusInvalid } from '../../components/ui/useFocusInvalid.js';
import { FormAlert } from '../../components/ui/FormAlert.jsx';
import { Pagination } from '../../components/ui/Pagination.jsx';
import { EmptyState, QueryState } from '../../components/ui/QueryState.jsx';
import { formErrorsOf } from '../../utils/formErrors.js';
import { InviteIcon } from '../../components/ui/icons.js';

function NewAdminForm() {
  const queryClient = useQueryClient();
  const empty = { name: '', email: '', password: '' };
  const [form, setForm] = useState(empty);
  const create = useMutation({
    mutationFn: createAdmin,
    onSuccess: () => {
      setForm(empty);
      queryClient.invalidateQueries({ queryKey: ['admin', 'admins'] });
    },
  });
  const { fieldErrors, formError } = formErrorsOf(create.error);
  const formRef = useFocusInvalid(create.error);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  return (
    <form
      ref={formRef}
      noValidate
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        create.mutate({ ...form, email: form.email.trim(), name: form.name.trim() });
      }}
    >
      <FormAlert>{formError}</FormAlert>
      {create.isSuccess && <FormAlert tone="success">Admin account created.</FormAlert>}
      <div className="grid gap-3 sm:grid-cols-3">
        <TextField label="Name" value={form.name} onChange={set('name')} error={fieldErrors.name} />
        <TextField
          label="Email"
          type="email"
          placeholder="you@example.com"
          value={form.email}
          onChange={set('email')}
          error={fieldErrors.email}
        />
        <PasswordField
          label="Temporary password"
          autoComplete="new-password"
          value={form.password}
          onChange={set('password')}
          error={fieldErrors.password}
          hint="At least 8 characters. Ask them to change it."
        />
      </div>
      <Button icon={InviteIcon} type="submit" loading={create.isPending} loadingText="Creating…">
        Create admin
      </Button>
    </form>
  );
}

const ENTITY_TYPES = [
  'order',
  'product',
  'productVariant',
  'category',
  'voucher',
  'review',
  'user',
  'storeSettings',
];

function AuditLog() {
  const [filters, update] = useListParams({ entityType: ENTITY_TYPES });
  const params = { ...filters, limit: 50 };
  const entries = useQuery({
    queryKey: ['admin', 'audit-logs', params],
    queryFn: () => listAuditLogs(params),
    placeholderData: keepPreviousData,
  });
  return (
    <Panel title="Audit log" description="Every admin change, newest first.">
      <SelectField
        label="Record type"
        className="max-w-xs"
        value={filters.entityType}
        onChange={(e) => update({ entityType: e.target.value })}
      >
        <option value="">Everything</option>
        {ENTITY_TYPES.map((t) => (
          <option key={t} value={t}>
            {t}
          </option>
        ))}
      </SelectField>
      <QueryState query={entries} loadingLabel="Loading audit log…">
        {({ data, meta }) =>
          data.length ? (
            <div className="space-y-3">
              <ul className="divide-y divide-slate-100 text-sm">
                {data.map((e) => (
                  <li key={e.id} className="py-2">
                    <span className="font-mono text-xs text-slate-500">{e.action}</span> {e.summary}
                    <span className="block text-xs text-slate-500">
                      {formatDateTime(e.createdAt)} · {e.actorEmail ?? e.actorType}
                    </span>
                  </li>
                ))}
              </ul>
              <Pagination
                page={meta.page}
                totalPages={meta.totalPages}
                onChange={(page) => update({ page })}
                label="Audit log pages"
              />
            </div>
          ) : (
            <EmptyState title="No entries" />
          )
        }
      </QueryState>
    </Panel>
  );
}

export function AdminTeamPage() {
  const admins = useQuery({ queryKey: ['admin', 'admins'], queryFn: listAdmins });
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold tracking-tight">Team and audit log</h1>
      <Panel title="Admins">
        <QueryState query={admins} loadingLabel="Loading admins…">
          {(list) => (
            <ul className="divide-y divide-slate-100 text-sm">
              {list.map((a) => (
                <li key={a.id} className="py-2">
                  <span className="font-medium">{a.name}</span> · {a.email}
                  {!a.isActive && ' · deactivated'}
                  <span className="block text-xs text-slate-500">
                    Last sign-in {a.lastLoginAt ? formatDateTime(a.lastLoginAt) : 'never'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </QueryState>
        <NewAdminForm />
      </Panel>
      <AuditLog />
    </div>
  );
}
