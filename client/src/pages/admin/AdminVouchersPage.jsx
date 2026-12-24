import { useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createVoucher, listVouchers, updateVoucher } from '../../services/adminOpsApi.js';
import { useListParams } from '../../features/admin-ops/useListParams.js';
import { formatDateTime } from '../../features/orders/orderStatus.js';
import { CheckboxField, Panel, SelectField } from '../../components/ui/Fields.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { useFocusInvalid } from '../../components/ui/useFocusInvalid.js';
import { FormAlert } from '../../components/ui/FormAlert.jsx';
import { Pagination } from '../../components/ui/Pagination.jsx';
import { EmptyState, QueryState } from '../../components/ui/QueryState.jsx';
import { formErrorsOf } from '../../utils/formErrors.js';
import { centavosToPesosInput, formatPHP, pesosToCentavos } from '../../utils/money.js';
import { AddIcon, EditIcon, SaveIcon } from '../../components/ui/icons.js';

const blank = {
  code: '',
  description: '',
  type: 'fixed',
  amount: '',
  percent: '',
  maxDiscount: '',
  minSubtotal: '',
  startsAt: '',
  endsAt: '',
  usageLimit: '',
  perUserLimit: '1',
  isActive: true,
};

// <input type="datetime-local"> works in the browser's local time.
const toLocalInput = (value) => {
  if (!value) return '';
  const d = new Date(value);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

function toForm(v) {
  return {
    code: v.code,
    description: v.description ?? '',
    type: v.type,
    amount: centavosToPesosInput(v.amountCentavos),
    percent: v.percentBasisPoints == null ? '' : String(v.percentBasisPoints / 100),
    maxDiscount: centavosToPesosInput(v.maxDiscountCentavos),
    minSubtotal: centavosToPesosInput(v.minSubtotalCentavos),
    startsAt: toLocalInput(v.startsAt),
    endsAt: toLocalInput(v.endsAt),
    usageLimit: v.usageLimit == null ? '' : String(v.usageLimit),
    perUserLimit: String(v.perUserLimit),
    isActive: v.isActive,
  };
}

/** Form → request body; returns { body } or { errors }. */
function toBody(form, { editing }) {
  const errors = {};
  const money = (field, value, { optional = true } = {}) => {
    if (value.trim() === '') {
      if (!optional) errors[field] = 'Required';
      return null;
    }
    const centavos = pesosToCentavos(value);
    if (!Number.isSafeInteger(centavos) || centavos < 1) {
      errors[field] = 'Enter an amount in pesos, like 50 or 99.50';
      return undefined;
    }
    return centavos;
  };
  const int = (field, value, { optional = true } = {}) => {
    if (value.trim() === '') return optional ? null : undefined;
    const n = Number(value);
    if (!Number.isInteger(n) || n < 1) errors[field] = 'Enter a whole number';
    return n;
  };
  const body = {
    code: form.code.trim().toUpperCase(),
    description: form.description.trim() || null,
    ...(editing ? {} : { type: form.type }),
    amountCentavos:
      form.type === 'fixed' ? money('amountCentavos', form.amount, { optional: false }) : null,
    percentBasisPoints: null,
    maxDiscountCentavos:
      form.type === 'percentage' ? money('maxDiscountCentavos', form.maxDiscount) : null,
    minSubtotalCentavos: money('minSubtotalCentavos', form.minSubtotal),
    startsAt: form.startsAt ? new Date(form.startsAt).toISOString() : null,
    endsAt: form.endsAt ? new Date(form.endsAt).toISOString() : null,
    usageLimit: int('usageLimit', form.usageLimit),
    perUserLimit: int('perUserLimit', form.perUserLimit, { optional: false }),
    isActive: form.isActive,
  };
  if (form.type === 'percentage') {
    // Percent with up to two decimals → basis points (12.5% = 1250).
    const match = /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec(form.percent.trim());
    const bp = match ? Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0')) : NaN;
    if (!(bp >= 1 && bp <= 10_000))
      errors.percentBasisPoints = 'Enter a percentage from 0.01 to 100';
    else body.percentBasisPoints = bp;
  }
  return Object.keys(errors).length ? { errors } : { body };
}

function VoucherForm({ voucher, onDone, onSaved }) {
  const queryClient = useQueryClient();
  const editing = Boolean(voucher);
  const [form, setForm] = useState(() => (voucher ? toForm(voucher) : blank));
  const [localErrors, setLocalErrors] = useState({});
  const save = useMutation({
    mutationFn: (body) => (editing ? updateVoucher(voucher.id, body) : createVoucher(body)),
    onSuccess: (saved) => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'vouchers'] });
      onSaved(`Voucher ${saved.code} ${editing ? 'saved' : 'created'}.`);
      onDone();
    },
  });
  const { fieldErrors, formError } = formErrorsOf(save.error);
  const errors = { ...fieldErrors, ...localErrors };
  const formRef = useFocusInvalid(save.error, localErrors);
  const set = (key) => (e) =>
    setForm((f) => ({
      ...f,
      [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value,
    }));
  const locked = editing && voucher.hasBeenUsed;

  return (
    <form
      ref={formRef}
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const { body, errors: found } = toBody(form, { editing });
        setLocalErrors(found ?? {});
        if (body) save.mutate(body);
      }}
    >
      <FormAlert>{formError}</FormAlert>
      {locked && (
        <p className="text-sm text-amber-800">
          This voucher has been used, so its code and discount are locked.
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="Code"
          maxLength={20}
          disabled={locked}
          value={form.code}
          onChange={set('code')}
          error={errors.code}
          hint="4–20 letters and numbers"
        />
        <SelectField label="Type" disabled={editing} value={form.type} onChange={set('type')}>
          <option value="fixed">Fixed amount</option>
          <option value="percentage">Percentage</option>
        </SelectField>
        {form.type === 'fixed' ? (
          <TextField
            label="Discount (₱)"
            inputMode="decimal"
            disabled={locked}
            value={form.amount}
            onChange={set('amount')}
            error={errors.amountCentavos}
          />
        ) : (
          <>
            <TextField
              label="Discount (%)"
              inputMode="decimal"
              disabled={locked}
              value={form.percent}
              onChange={set('percent')}
              error={errors.percentBasisPoints}
            />
            <TextField
              label="Maximum discount (₱, optional)"
              inputMode="decimal"
              value={form.maxDiscount}
              onChange={set('maxDiscount')}
              error={errors.maxDiscountCentavos}
            />
          </>
        )}
        <TextField
          label="Minimum items total (₱, optional)"
          inputMode="decimal"
          value={form.minSubtotal}
          onChange={set('minSubtotal')}
          error={errors.minSubtotalCentavos}
        />
        <TextField
          label="Starts (optional)"
          type="datetime-local"
          value={form.startsAt}
          onChange={set('startsAt')}
          error={errors.startsAt}
        />
        <TextField
          label="Ends (optional)"
          type="datetime-local"
          value={form.endsAt}
          onChange={set('endsAt')}
          error={errors.endsAt}
        />
        <TextField
          label="Total uses (optional)"
          inputMode="numeric"
          value={form.usageLimit}
          onChange={set('usageLimit')}
          error={errors.usageLimit}
        />
        <TextField
          label="Uses per customer"
          inputMode="numeric"
          value={form.perUserLimit}
          onChange={set('perUserLimit')}
          error={errors.perUserLimit}
        />
        <TextField
          label="Description (shown to customers)"
          className="sm:col-span-2"
          maxLength={200}
          value={form.description}
          onChange={set('description')}
          error={errors.description}
        />
      </div>
      <CheckboxField label="Active" checked={form.isActive} onChange={set('isActive')} />
      <div className="flex gap-2">
        <Button icon={SaveIcon} type="submit" loading={save.isPending} loadingText="Saving…">
          {editing ? 'Save voucher' : 'Create voucher'}
        </Button>
        <Button variant="secondary" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

const describe = (v) =>
  v.type === 'fixed'
    ? `${formatPHP(v.amountCentavos)} off`
    : `${v.percentBasisPoints / 100}% off${v.maxDiscountCentavos ? ` (max ${formatPHP(v.maxDiscountCentavos)})` : ''}`;

export function AdminVouchersPage() {
  const [filters, update] = useListParams({ status: ['active', 'inactive'] });
  const [editing, setEditing] = useState(null); // null | 'new' | voucher
  const [notice, setNotice] = useState(null);
  const open = (target) => {
    setNotice(null);
    setEditing(target);
  };
  const params = { ...filters, limit: 50 };
  const vouchers = useQuery({
    queryKey: ['admin', 'vouchers', params],
    queryFn: () => listVouchers(params),
    placeholderData: keepPreviousData,
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">Vouchers</h1>
        {!editing && (
          <Button icon={AddIcon} onClick={() => open('new')}>
            New voucher
          </Button>
        )}
      </div>
      <FormAlert tone="success">{notice}</FormAlert>
      {editing && (
        <Panel title={editing === 'new' ? 'New voucher' : `Edit ${editing.code}`}>
          <VoucherForm
            key={editing === 'new' ? 'new' : editing.id}
            voucher={editing === 'new' ? null : editing}
            onDone={() => setEditing(null)}
            onSaved={setNotice}
          />
        </Panel>
      )}
      <SelectField
        label="Show"
        className="max-w-xs"
        value={filters.status}
        onChange={(e) => update({ status: e.target.value })}
      >
        <option value="">All vouchers</option>
        <option value="active">Active</option>
        <option value="inactive">Inactive</option>
      </SelectField>
      <QueryState query={vouchers} loadingLabel="Loading vouchers…">
        {({ data, meta }) =>
          data.length ? (
            <div className="space-y-3">
              <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
                {data.map((v) => (
                  <li key={v.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                    <div className="text-sm">
                      <p className="font-mono font-semibold">
                        {v.code}{' '}
                        {!v.isActive && (
                          <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 font-sans text-xs text-slate-600">
                            Inactive
                          </span>
                        )}
                      </p>
                      <p>{describe(v)}</p>
                      <p className="text-xs text-slate-500">
                        Used {v.usageCount}
                        {v.usageLimit != null && ` of ${v.usageLimit}`} · {v.perUserLimit} per
                        customer
                        {v.minSubtotalCentavos && ` · min ${formatPHP(v.minSubtotalCentavos)}`}
                        {v.endsAt && ` · ends ${formatDateTime(v.endsAt)}`}
                      </p>
                    </div>
                    <Button icon={EditIcon} variant="secondary" onClick={() => open(v)}>
                      Edit<span className="sr-only"> {v.code}</span>
                    </Button>
                  </li>
                ))}
              </ul>
              <Pagination
                page={meta.page}
                totalPages={meta.totalPages}
                onChange={(page) => update({ page })}
                label="Voucher pages"
              />
            </div>
          ) : (
            <EmptyState title="No vouchers yet">
              Create one to offer a discount at checkout.
            </EmptyState>
          )
        }
      </QueryState>
    </div>
  );
}
