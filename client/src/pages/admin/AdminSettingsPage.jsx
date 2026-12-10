import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getStoreSettings, updateStoreSettings } from '../../services/ordersApi.js';
import { TextField } from '../../components/ui/TextField.jsx';
import { CheckboxField, Panel } from '../../components/ui/Fields.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { FormAlert } from '../../components/ui/FormAlert.jsx';
import { QueryState } from '../../components/ui/QueryState.jsx';
import { formErrorsOf } from '../../utils/formErrors.js';
import { catalogKeys } from '../../features/catalog/queries.js';
import { centavosToPesosInput, formatPHP, pesosToCentavos } from '../../utils/money.js';
import { RetryIcon, SaveIcon } from '../../components/ui/icons.js';

const settingsKey = ['admin', 'store-settings'];

function toForm(settings) {
  return {
    storeName: settings.storeName,
    contactEmail: settings.contactEmail ?? '',
    contactPhone: settings.contactPhone ?? '',
    shippingFee: centavosToPesosInput(settings.shippingFeeCentavos),
    freeShippingThreshold:
      settings.freeShippingThresholdCentavos == null
        ? ''
        : centavosToPesosInput(settings.freeShippingThresholdCentavos),
    codEnabled: settings.codEnabled,
    codMax: centavosToPesosInput(settings.codMaxOrderTotalCentavos),
    onlinePaymentEnabled: settings.onlinePaymentEnabled,
    onlinePaymentHoldMinutes: String(settings.onlinePaymentHoldMinutes),
  };
}

/** Peso inputs → centavos; returns { body } or { error: { field: message } }. */
function toBody(form, version) {
  const errors = {};
  const money = (field, value, { optional = false, min = 0 } = {}) => {
    if (optional && value.trim() === '') return null;
    const centavos = pesosToCentavos(value);
    if (!Number.isSafeInteger(centavos) || centavos < min) {
      errors[field] = 'Enter an amount in pesos, like 150 or 150.50';
      return undefined;
    }
    return centavos;
  };
  const body = {
    version,
    storeName: form.storeName.trim(),
    contactEmail: form.contactEmail.trim() || null,
    contactPhone: form.contactPhone.trim() || null,
    shippingFeeCentavos: money('shippingFeeCentavos', form.shippingFee),
    freeShippingThresholdCentavos: money(
      'freeShippingThresholdCentavos',
      form.freeShippingThreshold,
      {
        optional: true,
        min: 1,
      },
    ),
    codEnabled: form.codEnabled,
    codMaxOrderTotalCentavos: money('codMaxOrderTotalCentavos', form.codMax, { min: 1 }),
    onlinePaymentEnabled: form.onlinePaymentEnabled,
    onlinePaymentHoldMinutes: Number(form.onlinePaymentHoldMinutes),
  };
  const hold = body.onlinePaymentHoldMinutes;
  if (!Number.isInteger(hold) || hold < 10 || hold > 120) {
    errors.onlinePaymentHoldMinutes = 'Enter whole minutes from 10 to 120';
  }
  return Object.keys(errors).length ? { errors } : { body };
}

function SettingsForm({ settings }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState(() => toForm(settings));
  const [localErrors, setLocalErrors] = useState({});
  const save = useMutation({
    mutationFn: updateStoreSettings,
    onSuccess: (updated) => {
      queryClient.setQueryData(settingsKey, updated);
      // Show the new public details (store name, contact, fees) right away. A refetch of
      // GET /store could be answered from the browser's 60-second HTTP cache, so copy
      // the saved values into the cached public fields instead.
      queryClient.setQueryData(catalogKeys.storeInfo, (old) =>
        old
          ? Object.fromEntries(Object.keys(old).map((k) => [k, k in updated ? updated[k] : old[k]]))
          : old,
      );
      setForm(toForm(updated));
    },
  });
  const { fieldErrors, formError } = formErrorsOf(save.error);
  const errors = { ...fieldErrors, ...localErrors };
  const set = (key) => (event) => {
    const value = event.target.type === 'checkbox' ? event.target.checked : event.target.value;
    setForm((f) => ({ ...f, [key]: value }));
  };

  function submit(event) {
    event.preventDefault();
    const { body, errors: found } = toBody(form, settings.version);
    setLocalErrors(found ?? {});
    if (body) save.mutate(body);
  }

  return (
    <form onSubmit={submit} className="space-y-6" noValidate>
      <FormAlert>{formError}</FormAlert>
      {save.error?.code === 'VERSION_CONFLICT' && (
        <Button
          icon={RetryIcon}
          variant="secondary"
          onClick={async () => {
            const fresh = await queryClient.fetchQuery({
              queryKey: settingsKey,
              queryFn: getStoreSettings,
              staleTime: 0,
            });
            save.reset();
            setLocalErrors({});
            setForm(toForm(fresh));
          }}
        >
          Reload the latest settings
        </Button>
      )}
      {save.isSuccess && <FormAlert tone="success">Settings saved.</FormAlert>}

      {/* Desktop: panels two by two (Shipping | COD, Store details | Online payment), each
          pair stretched to the same height. Phones/tablets: one column in the same order.
          Fields inside a panel pair up by the panel's own width (container query). */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Panel
          title="Shipping"
          description="One flat fee nationwide. Changes apply to new orders only."
        >
          <div className="@container">
            <div className="grid gap-4 @md:grid-cols-2">
              <TextField
                label="Shipping fee (₱)"
                inputMode="decimal"
                value={form.shippingFee}
                onChange={set('shippingFee')}
                error={errors.shippingFeeCentavos}
              />
              <TextField
                label="Free shipping from (₱)"
                inputMode="decimal"
                hint="Leave empty for no free shipping."
                value={form.freeShippingThreshold}
                onChange={set('freeShippingThreshold')}
                error={errors.freeShippingThresholdCentavos}
              />
            </div>
          </div>
        </Panel>

        <Panel title="Cash on delivery">
          <div className="space-y-4">
            <CheckboxField
              label="Offer cash on delivery"
              checked={form.codEnabled}
              onChange={set('codEnabled')}
            />
            <TextField
              label="Maximum COD order total (₱)"
              inputMode="decimal"
              hint={`Orders above this must be paid online. Currently ${formatPHP(settings.codMaxOrderTotalCentavos)}.`}
              value={form.codMax}
              onChange={set('codMax')}
              error={errors.codMaxOrderTotalCentavos}
            />
          </div>
        </Panel>

        <Panel
          title="Store details"
          description="The store name appears in the storefront and admin headers, footer, browser tab and policy pages; contact details appear on the policy pages. Customers may see changes after a few minutes."
        >
          <div className="@container">
            <div className="grid gap-4 @md:grid-cols-2">
              <TextField
                label="Store name"
                maxLength={100}
                value={form.storeName}
                onChange={set('storeName')}
                error={errors.storeName}
              />
              <TextField
                label="Contact email"
                type="email"
                value={form.contactEmail}
                onChange={set('contactEmail')}
                error={errors.contactEmail}
              />
              <TextField
                label="Contact phone"
                type="tel"
                maxLength={30}
                value={form.contactPhone}
                onChange={set('contactPhone')}
                error={errors.contactPhone}
              />
            </div>
          </div>
        </Panel>

        <Panel
          title="Online payment (GCash / Maya)"
          description="Customers pay on the gateway's page. Unpaid orders are cancelled and restocked when the hold ends."
        >
          <div className="space-y-4">
            {!settings.onlinePaymentConfigured && (
              <p className="text-sm text-amber-800">
                No payment gateway is configured on the server. Set the gateway keys in the API
                deployment's environment, then turn this on.
              </p>
            )}
            <CheckboxField
              label="Offer GCash and Maya"
              checked={form.onlinePaymentEnabled}
              disabled={!settings.onlinePaymentConfigured}
              onChange={set('onlinePaymentEnabled')}
            />
            <TextField
              label="Hold unpaid orders for (minutes)"
              inputMode="numeric"
              hint="Stock is reserved for this long while the customer pays (10–120)."
              value={form.onlinePaymentHoldMinutes}
              onChange={set('onlinePaymentHoldMinutes')}
              error={errors.onlinePaymentHoldMinutes}
            />
          </div>
        </Panel>
      </div>
      <Button icon={SaveIcon} type="submit" loading={save.isPending} loadingText="Saving…">
        Save settings
      </Button>
    </form>
  );
}

export function AdminSettingsPage() {
  const settings = useQuery({ queryKey: settingsKey, queryFn: getStoreSettings });
  return (
    <div className="max-w-6xl space-y-6">
      <h1 className="text-2xl font-bold tracking-tight">Store settings</h1>
      <QueryState query={settings} loadingLabel="Loading settings…">
        {(data) => <SettingsForm settings={data} />}
      </QueryState>
    </div>
  );
}
