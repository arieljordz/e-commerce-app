import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  adminCancelOrder,
  changeShippingFee,
  getAdminOrder,
  recordRefund,
  setAdminNote,
  transitionOrder,
} from '../../services/adminOpsApi.js';
import {
  CHANNEL_LABELS,
  PAYMENT_ATTEMPT_LABELS,
  formatDateTime,
  orderStatusLabel,
  paymentStatusLabel,
} from '../../features/orders/orderStatus.js';
import { AddressLines } from '../../features/orders/AddressForm.jsx';
import { StatusPill } from '../account/OrdersPage.jsx';
import { Panel, TextAreaField } from '../../components/ui/Fields.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { FormAlert } from '../../components/ui/FormAlert.jsx';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog.jsx';
import { PageLoading } from '../../components/ui/PageLoading.jsx';
import { QueryError } from '../../components/ui/QueryState.jsx';
import { NotFoundPage } from '../NotFoundPage.jsx';
import { centavosToPesosInput, formatPHP, pesosToCentavos } from '../../utils/money.js';
import {
  BackIcon,
  CancelledIcon,
  DeliveredIcon,
  DeliveryFailedIcon,
  ICON_SM,
  PackedIcon,
  ProcessingIcon,
  ReturnedIcon,
  SaveIcon,
  ShippedIcon,
} from '../../components/ui/icons.js';

const ADMIN_CANCELLABLE = ['pending_payment', 'placed', 'processing', 'packed'];
const FEE_EDITABLE = ['placed', 'processing', 'packed'];
const orderKey = (orderNumber) => ['admin', 'order', orderNumber];

/**
 * Runs an order action and swaps in the updated order the API returns. Many panels go away
 * once their action succeeds, so the page shows the confirmation: `notify` receives the
 * text from `message(order)`, or null when a new action starts.
 */
function useOrderAction(orderNumber, action, { notify, message } = {}) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: action,
    onMutate: () => notify?.(null),
    onSuccess: (order) => {
      notify?.(message(order));
      queryClient.setQueryData(orderKey(orderNumber), order);
      queryClient.invalidateQueries({ queryKey: ['admin', 'orders'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'dashboard'] });
    },
  });
}

const money = (value) => {
  const centavos = pesosToCentavos(value);
  return Number.isSafeInteger(centavos) ? centavos : null;
};

/** The next fulfilment steps an admin can take from the current status. */
function FulfilmentActions({ order, notify }) {
  const step = useOrderAction(
    order.orderNumber,
    (body) => transitionOrder(order.orderNumber, body),
    { notify, message: (updated) => `Order updated: ${orderStatusLabel(updated.status)}.` },
  );
  const [courierName, setCourier] = useState(order.shipment?.courierName ?? '');
  const [trackingReference, setTracking] = useState(order.shipment?.trackingReference ?? '');
  const [collected, setCollected] = useState('');
  const cod = order.paymentMethod === 'cod';
  const go = (body) => step.mutate(body);
  // The pressed button shows progress; the others wait, so a step can't be sent twice.
  const progress = (to) => ({
    loading: step.isPending && step.variables.to === to,
    disabled: step.isPending,
  });

  let content;
  switch (order.status) {
    case 'placed':
      content = (
        <Button
          icon={ProcessingIcon}
          {...progress('processing')}
          onClick={() => go({ to: 'processing' })}
        >
          Start processing
        </Button>
      );
      break;
    case 'processing':
      content = (
        <Button icon={PackedIcon} {...progress('packed')} onClick={() => go({ to: 'packed' })}>
          Mark packed
        </Button>
      );
      break;
    case 'packed':
    case 'delivery_failed':
      content = (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            go({ to: 'shipped', courierName, trackingReference });
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField
              label="Courier (optional)"
              maxLength={100}
              value={courierName}
              onChange={(e) => setCourier(e.target.value)}
            />
            <TextField
              label="Tracking number (optional)"
              maxLength={100}
              value={trackingReference}
              onChange={(e) => setTracking(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button icon={ShippedIcon} type="submit" {...progress('shipped')}>
              {order.status === 'packed' ? 'Mark shipped' : 'Ship again'}
            </Button>
            {order.status === 'delivery_failed' && (
              <Button
                icon={ReturnedIcon}
                variant="secondary"
                {...progress('returned')}
                onClick={() => go({ to: 'returned' })}
              >
                Parcel returned (restock)
              </Button>
            )}
          </div>
        </form>
      );
      break;
    case 'shipped':
      content = (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            go(
              cod
                ? { to: 'delivered', collectedAmountCentavos: money(collected) ?? -1 }
                : { to: 'delivered' },
            );
          }}
        >
          {cod && (
            <TextField
              label="Cash collected (₱)"
              inputMode="decimal"
              hint={`Due on delivery: ${formatPHP(order.totalCentavos)}`}
              value={collected}
              onChange={(e) => setCollected(e.target.value)}
            />
          )}
          <div className="flex flex-wrap gap-2">
            <Button icon={DeliveredIcon} type="submit" {...progress('delivered')}>
              Mark delivered
            </Button>
            <Button
              icon={DeliveryFailedIcon}
              variant="secondary"
              {...progress('delivery_failed')}
              onClick={() => go({ to: 'delivery_failed' })}
            >
              Delivery failed
            </Button>
          </div>
        </form>
      );
      break;
    default:
      return null;
  }
  return (
    <Panel title="Fulfilment">
      <div className="space-y-3" aria-busy={step.isPending || undefined}>
        <FormAlert>{step.error?.message}</FormAlert>
        {content}
      </div>
    </Panel>
  );
}

function ReasonForm({ label, submitLabel, onSubmit, mutation, children }) {
  const [reason, setReason] = useState('');
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(reason.trim());
      }}
    >
      <FormAlert>{mutation.error?.message}</FormAlert>
      {children}
      <TextField
        label={label}
        required
        minLength={3}
        maxLength={300}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <Button type="submit" variant="secondary" loading={mutation.isPending}>
        {submitLabel}
      </Button>
    </form>
  );
}

function CancelPanel({ order, notify }) {
  const cancel = useOrderAction(
    order.orderNumber,
    (reason) => adminCancelOrder(order.orderNumber, reason),
    { notify, message: () => 'Order cancelled.' },
  );
  // The reason typed in the panel, held while the confirmation modal is open.
  const [pendingReason, setPendingReason] = useState(null);
  const effect =
    order.paymentStatus === 'paid'
      ? 'Stock is returned. The payment becomes a refund to issue in the gateway dashboard.'
      : 'Stock is returned and the customer is notified.';
  return (
    <Panel title="Cancel order" description={effect}>
      <ReasonForm
        label="Reason (shown to the customer)"
        submitLabel="Cancel order"
        // Errors show in the modal while it is open; it resets them when dismissed.
        mutation={pendingReason === null ? cancel : { isPending: false, error: null }}
        onSubmit={(reason) => {
          cancel.reset();
          setPendingReason(reason);
        }}
      />
      <ConfirmDialog
        open={pendingReason !== null}
        title={`Cancel order ${order.orderNumber}?`}
        description={`This can’t be undone. ${effect}`}
        confirmLabel="Cancel order"
        cancelLabel="Keep order"
        confirmIcon={CancelledIcon}
        tone="danger"
        pending={cancel.isPending}
        pendingLabel="Cancelling…"
        error={cancel.error?.message}
        onConfirm={() => cancel.mutate(pendingReason, { onSuccess: () => setPendingReason(null) })}
        onCancel={() => {
          setPendingReason(null);
          cancel.reset();
        }}
      >
        <p className="rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-700">
          <span className="font-medium">Reason shown to the customer:</span> {pendingReason}
        </p>
      </ConfirmDialog>
    </Panel>
  );
}

function ShippingFeePanel({ order, notify }) {
  const [fee, setFee] = useState(centavosToPesosInput(order.shippingFeeCentavos));
  const change = useOrderAction(
    order.orderNumber,
    (body) => changeShippingFee(order.orderNumber, body),
    { notify, message: () => 'Shipping fee updated.' },
  );
  return (
    <Panel title="Shipping fee" description="Unpaid cash-on-delivery orders only, before shipping.">
      <ReasonForm
        label="Reason"
        submitLabel="Update shipping fee"
        mutation={change}
        onSubmit={(reason) => change.mutate({ shippingFeeCentavos: money(fee) ?? -1, reason })}
      >
        <TextField
          label="New shipping fee (₱)"
          inputMode="decimal"
          value={fee}
          onChange={(e) => setFee(e.target.value)}
        />
      </ReasonForm>
    </Panel>
  );
}

function RefundPanel({ order, notify }) {
  const [amount, setAmount] = useState(centavosToPesosInput(order.totalCentavos));
  const [reference, setReference] = useState('');
  const refund = useOrderAction(
    order.orderNumber,
    (body) => recordRefund(order.orderNumber, body),
    { notify, message: () => 'Refund recorded.' },
  );
  return (
    <Panel
      title="Record refund"
      description="Issue the refund in the payment gateway dashboard first, then record it here."
    >
      <ReasonForm
        label="Reason"
        submitLabel="Record refund"
        mutation={refund}
        onSubmit={(reason) =>
          refund.mutate({
            amountCentavos: money(amount) ?? -1,
            providerReference: reference.trim(),
            reason,
          })
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField
            label="Amount refunded (₱)"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
          <TextField
            label="Gateway refund reference"
            required
            maxLength={100}
            value={reference}
            onChange={(e) => setReference(e.target.value)}
          />
        </div>
      </ReasonForm>
    </Panel>
  );
}

function NotePanel({ order }) {
  const [note, setNote] = useState(order.adminNote ?? '');
  const save = useOrderAction(order.orderNumber, (value) => setAdminNote(order.orderNumber, value));
  return (
    <Panel title="Internal note" description="Only admins see this.">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate(note.trim() || null);
        }}
      >
        <FormAlert>{save.error?.message}</FormAlert>
        {save.isSuccess && <FormAlert tone="success">Note saved.</FormAlert>}
        <TextAreaField
          label="Note"
          rows={3}
          maxLength={2000}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <Button icon={SaveIcon} type="submit" variant="secondary" loading={save.isPending}>
          Save note
        </Button>
      </form>
    </Panel>
  );
}

function Row({ label, children, strong }) {
  return (
    <div className={`flex justify-between gap-4 ${strong ? 'font-semibold' : ''}`}>
      <dt>{label}</dt>
      <dd className="tabular-nums">{children}</dd>
    </div>
  );
}

export function AdminOrderDetailPage() {
  const { orderNumber } = useParams();
  // Confirmations, one per column so each shows close to the panel it came from.
  const [mainNotice, setMainNotice] = useState(null);
  const [sideNotice, setSideNotice] = useState(null);
  const query = useQuery({
    queryKey: orderKey(orderNumber),
    queryFn: () => getAdminOrder(orderNumber),
  });

  if (query.isPending) return <PageLoading label="Loading order…" />;
  if (query.isError && !query.data) {
    if ([400, 404].includes(query.error.status)) return <NotFoundPage />;
    return <QueryError query={query} />;
  }
  const o = query.data;
  const method =
    o.paymentMethod === 'cod'
      ? 'Cash on delivery'
      : (CHANNEL_LABELS[o.paymentChannel] ?? 'Online payment');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <Link
            to="/admin/orders"
            className="inline-flex min-h-11 items-center gap-1 text-sm text-slate-600 md:min-h-0 hover:underline"
          >
            <BackIcon size={ICON_SM} className="shrink-0" />
            Orders
          </Link>
          <h1 className="text-2xl font-bold tracking-tight">Order {o.orderNumber}</h1>
          <p className="text-sm text-slate-600">
            Placed {formatDateTime(o.placedAt)} · {method} · {paymentStatusLabel(o.paymentStatus)}
          </p>
        </div>
        <StatusPill status={o.status} />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-6">
          <FormAlert tone="success">{mainNotice}</FormAlert>
          <FulfilmentActions order={o} notify={setMainNotice} />
          {o.paymentStatus === 'refund_pending' && <RefundPanel order={o} notify={setMainNotice} />}

          <Panel title="Items">
            <ul className="divide-y divide-slate-100 text-sm">
              {o.items.map((item) => (
                <li key={item.variantId} className="flex justify-between gap-3 py-2">
                  <span>
                    <span className="font-medium">{item.productName}</span>
                    <span className="block text-xs text-slate-500">
                      {[item.variantLabel, `SKU ${item.sku}`].filter(Boolean).join(' · ')}
                    </span>
                    <span className="block text-xs text-slate-500">
                      {item.quantity} × {formatPHP(item.unitPriceCentavos)}
                    </span>
                  </span>
                  <span className="tabular-nums">{formatPHP(item.lineTotalCentavos)}</span>
                </li>
              ))}
            </ul>
            <dl className="space-y-1 border-t border-slate-200 pt-3 text-sm">
              <Row label="Subtotal">{formatPHP(o.subtotalCentavos)}</Row>
              {o.discountCentavos > 0 && (
                <Row label={`Voucher ${o.voucher?.code ?? ''}`}>
                  −{formatPHP(o.discountCentavos)}
                </Row>
              )}
              <Row label="Shipping">{formatPHP(o.shippingFeeCentavos)}</Row>
              <Row label="Total" strong>
                {formatPHP(o.totalCentavos)}
              </Row>
              {o.codCollection && (
                <Row label="Cash collected">{formatPHP(o.codCollection.amountCentavos)}</Row>
              )}
              {o.refunds.map((r) => (
                <Row key={r.at} label={`Refunded (${r.providerReference})`}>
                  −{formatPHP(r.amountCentavos)}
                </Row>
              ))}
            </dl>
            {o.shippingFeeAdjustments.length > 0 && (
              <ul className="text-xs text-slate-600">
                {o.shippingFeeAdjustments.map((a) => (
                  <li key={a.at}>
                    Shipping changed {formatPHP(a.fromCentavos)} → {formatPHP(a.toCentavos)} on{' '}
                    {formatDateTime(a.at)}: {a.reason}
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          {o.payments.length > 0 && (
            <Panel title="Payment attempts">
              <ul className="divide-y divide-slate-100 text-sm">
                {o.payments.map((p) => (
                  <li key={p.id} className="py-2">
                    <span className="font-medium">
                      {PAYMENT_ATTEMPT_LABELS[p.status] ?? 'Unknown'}
                    </span>{' '}
                    · {CHANNEL_LABELS[p.channel] ?? p.channel} · {formatPHP(p.amountCentavos)}
                    <span className="block text-xs text-slate-500">
                      Started {formatDateTime(p.createdAt)}
                      {p.paidAt && ` · paid ${formatDateTime(p.paidAt)}`}
                      {p.providerReference && ` · ref ${p.providerReference}`}
                      {p.failure && ` · ${p.failure}`}
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          <Panel title="History">
            <ol className="space-y-2 border-l border-slate-200 pl-4 text-sm">
              {o.timeline.map((entry, i) => (
                <li key={`${entry.status}-${i}`}>
                  <span className="font-medium">{orderStatusLabel(entry.status)}</span>
                  <span className="text-slate-600">
                    {' '}
                    · {paymentStatusLabel(entry.paymentStatus)} · {formatDateTime(entry.at)} ·{' '}
                    {entry.by}
                  </span>
                  {entry.note && <span className="block text-xs text-slate-600">{entry.note}</span>}
                </li>
              ))}
            </ol>
            {o.audit.length > 0 && (
              <details className="text-sm">
                <summary className="cursor-pointer text-slate-700">Audit entries</summary>
                <ul className="mt-2 space-y-1 text-xs text-slate-600">
                  {o.audit.map((a) => (
                    <li key={a.id}>
                      {formatDateTime(a.createdAt)} · {a.actorEmail ?? 'system'} · {a.summary}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </Panel>
        </div>

        <div className="space-y-6">
          <Panel title="Customer">
            <p className="text-sm">
              <Link
                to={`/admin/customers/${o.customer.id}`}
                className="inline-flex min-h-11 items-center font-medium hover:underline md:min-h-0"
              >
                {o.customer.name}
              </Link>
              <span className="block text-slate-600">{o.customer.email}</span>
              {o.customer.phone && <span className="block text-slate-600">{o.customer.phone}</span>}
            </p>
            <AddressLines address={o.shippingAddress} />
            {o.customerNote && (
              <p className="text-sm text-slate-700">Customer note: {o.customerNote}</p>
            )}
            {o.shipment?.trackingReference && (
              <p className="text-sm">
                Tracking: {o.shipment.courierName && `${o.shipment.courierName} · `}
                {o.shipment.trackingReference}
              </p>
            )}
          </Panel>
          <NotePanel order={o} />
          <FormAlert tone="success">{sideNotice}</FormAlert>
          {o.paymentMethod === 'cod' &&
            o.paymentStatus === 'unpaid' &&
            FEE_EDITABLE.includes(o.status) && (
              <ShippingFeePanel key={o.shippingFeeCentavos} order={o} notify={setSideNotice} />
            )}
          {ADMIN_CANCELLABLE.includes(o.status) && <CancelPanel order={o} notify={setSideNotice} />}
        </div>
      </div>
    </div>
  );
}
