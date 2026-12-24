import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../features/auth/AuthContext.js';
import { cartKeys, useIsCustomer } from '../../features/cart/queries.js';
import {
  addressMutations,
  useAddressMutation,
  useAddresses,
} from '../../features/orders/queries.js';
import { AddressForm, AddressLines } from '../../features/orders/AddressForm.jsx';
import { goToCheckout, placeOrder, previewCheckout } from '../../services/ordersApi.js';
import { FormAlert } from '../../components/ui/FormAlert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { PhoneBar } from '../../components/ui/PhoneBar.jsx';
import { PHONE, useMediaQuery } from '../../components/ui/useMediaQuery.js';
import { TextAreaField } from '../../components/ui/Fields.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { QueryState } from '../../components/ui/QueryState.jsx';
import { CHANNEL_LABELS } from '../../features/orders/orderStatus.js';
import { formatPHP } from '../../utils/money.js';
import { imageUrl } from '../../utils/imageUrl.js';
import { AddIcon, CheckoutIcon, ClearIcon, VoucherIcon } from '../../components/ui/icons.js';

const PAYMENT_LABELS = {
  cod: { title: 'Cash on delivery', detail: 'Pay the rider when your order arrives.' },
  online: {
    title: 'GCash / Maya',
    detail:
      'You’ll go to a secure payment page to pay with GCash or Maya. We ship after payment is confirmed.',
  },
};

/** One numbered part of the page. The number is visual; the heading is the section's name. */
function Step({ number, id, title, children }) {
  return (
    <section
      aria-labelledby={id}
      className="space-y-4 rounded-xl border border-slate-200 p-4 sm:p-6"
    >
      <h2 id={id} className="flex items-center gap-3 text-lg font-semibold">
        <span
          aria-hidden="true"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-pine text-sm font-bold text-volt"
        >
          {number}
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

const choiceClass = (selected) =>
  `rounded-lg border p-4 transition-colors ${
    selected ? 'border-fern bg-mint ring-1 ring-fern' : 'border-field'
  }`;

function ChannelChoice({ channels, channel, onSelect }) {
  return (
    <fieldset className="ml-7 flex flex-wrap gap-2">
      <legend className="mb-1 text-xs text-slate-600">Pay with</legend>
      {channels.map((value) => (
        <label
          key={value}
          className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-4 text-sm font-medium ${channel === value ? 'border-fern bg-mint ring-1 ring-fern' : 'border-field hover:border-fern'}`}
        >
          <input
            type="radio"
            name="channel"
            checked={channel === value}
            onChange={() => onSelect(value)}
          />
          {CHANNEL_LABELS[value] ?? value}
        </label>
      ))}
    </fieldset>
  );
}

function AddressStep({ addresses, addressId, onSelect }) {
  const create = useAddressMutation(addressMutations.create);
  const [adding, setAdding] = useState(addresses.length === 0);

  return (
    <Step number={1} id="ship-heading" title="Shipping address">
      {adding ? (
        <AddressForm
          mutation={create}
          submitLabel="Use this address"
          onSaved={(saved) => {
            onSelect(saved.id);
            setAdding(false);
          }}
          onCancel={addresses.length ? () => setAdding(false) : undefined}
        />
      ) : (
        <>
          <fieldset className="grid gap-3 md:grid-cols-2">
            <legend className="sr-only">Choose a shipping address</legend>
            {addresses.map((address) => (
              <label
                key={address.id}
                className={`flex cursor-pointer gap-3 hover:border-fern ${choiceClass(addressId === address.id)}`}
              >
                <input
                  type="radio"
                  name="address"
                  className="mt-1"
                  checked={addressId === address.id}
                  onChange={() => onSelect(address.id)}
                />
                <span className="space-y-1">
                  {address.label && (
                    <span className="block text-sm font-semibold">{address.label}</span>
                  )}
                  <AddressLines address={address} />
                </span>
              </label>
            ))}
          </fieldset>
          {addresses.length < 10 && (
            <Button
              icon={AddIcon}
              variant="link"
              className="text-sm"
              onClick={() => setAdding(true)}
            >
              Add a new address
            </Button>
          )}
        </>
      )}
    </Step>
  );
}

function Summary({ quote }) {
  return (
    <dl className="space-y-2 text-sm">
      <div className="flex justify-between">
        <dt>Subtotal</dt>
        <dd>{formatPHP(quote.subtotalCentavos)}</dd>
      </div>
      {quote.discountCentavos > 0 && (
        <div className="flex justify-between text-green-800">
          <dt>{quote.voucher ? `Voucher ${quote.voucher.code}` : 'Discount'}</dt>
          <dd>−{formatPHP(quote.discountCentavos)}</dd>
        </div>
      )}
      <div className="flex justify-between">
        <dt>Shipping</dt>
        <dd>{quote.shippingFeeCentavos === 0 ? 'Free' : formatPHP(quote.shippingFeeCentavos)}</dd>
      </div>
      {quote.freeShippingThresholdCentavos != null && quote.shippingFeeCentavos > 0 && (
        <p className="text-xs text-slate-600">
          Free shipping on orders of {formatPHP(quote.freeShippingThresholdCentavos)} or more.
        </p>
      )}
      <div className="flex justify-between border-t border-slate-200 pt-3 text-lg font-bold">
        <dt>Total</dt>
        <dd>{formatPHP(quote.totalCentavos)}</dd>
      </div>
      <p className="text-xs text-slate-500">Prices include VAT.</p>
    </dl>
  );
}

/** `short`: beside the total in the phone bar, so the amount is not repeated on the button. */
function PlaceOrderButton({ online, totalCentavos, short = false, ...props }) {
  return (
    <Button
      icon={CheckoutIcon}
      size="lg"
      className="w-full"
      loadingText={online ? 'Opening payment…' : 'Placing your order…'}
      {...props}
    >
      {online ? 'Place order and pay' : 'Place order'}
      {!short && ` · ${formatPHP(totalCentavos)}`}
    </Button>
  );
}

/** Why the order can't go through, next to the phone bar's button: the details may be off screen. */
function PlaceOrderNotice({ error, problems }) {
  if (problems.length > 0) {
    return (
      <a
        href="#checkout-problems"
        className="block py-1 text-sm font-medium text-red-700 underline underline-offset-4"
      >
        See what’s needed before you can order
      </a>
    );
  }
  return <FormAlert>{error?.message}</FormAlert>;
}

function CheckoutForm({ addresses }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const phone = useMediaQuery(PHONE);
  const [addressId, setAddressId] = useState(
    () => (addresses.find((a) => a.isDefault) ?? addresses[0])?.id ?? null,
  );
  const [paymentMethod, setPaymentMethod] = useState('cod');
  const [channel, setChannel] = useState(null);
  const [note, setNote] = useState('');
  // The code typed in the box, and the code applied to the quote.
  const [voucherInput, setVoucherInput] = useState('');
  const [voucherCode, setVoucherCode] = useState('');
  const paymentChannel = paymentMethod === 'online' ? (channel ?? undefined) : undefined;
  // One key per checkout visit: retries and double clicks can never create two orders.
  const [idempotencyKey] = useState(() => crypto.randomUUID());

  const preview = useQuery({
    queryKey: ['checkout', user.id, addressId, paymentMethod, paymentChannel, voucherCode],
    queryFn: () =>
      previewCheckout({
        addressId: addressId ?? undefined,
        paymentMethod,
        paymentChannel,
        voucherCode: voucherCode || undefined,
      }),
    staleTime: 0,
  });

  const place = useMutation({
    mutationFn: () =>
      placeOrder(
        {
          addressId,
          paymentMethod,
          ...(paymentChannel && { paymentChannel }),
          ...(voucherCode && { voucherCode }),
          customerNote: note.trim() || null,
          expectedTotalCentavos: preview.data.totalCentavos,
        },
        idempotencyKey,
      ),
    onSuccess: ({ order, payment }) => {
      queryClient.invalidateQueries({ queryKey: cartKeys.cart(user.id) });
      queryClient.invalidateQueries({ queryKey: ['orders', user.id] });
      // Online: continue on the gateway's page. If it could not be opened, the
      // order page offers "Pay now" until the payment window closes.
      if (payment?.checkoutUrl) return goToCheckout(payment.checkoutUrl);
      navigate(`/account/orders/${order.orderNumber}`, { state: { placed: true } });
    },
    // Prices, stock or the address may have changed: show the fresh quote.
    onError: () => preview.refetch(),
  });

  const placeProps = (quote) => ({
    online: paymentMethod === 'online',
    totalCentavos: quote.totalCentavos,
    disabled: !addressId || quote.problems.length > 0 || preview.isFetching,
    loading: place.isPending,
    onClick: () => place.mutate(),
  });

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-8">
      <div className="space-y-6">
        <AddressStep addresses={addresses} addressId={addressId} onSelect={setAddressId} />

        <Step number={2} id="pay-heading" title="Payment">
          <fieldset className="space-y-2">
            <legend className="sr-only">Choose a payment method</legend>
            {(preview.data?.availablePaymentMethods ?? []).map((option) => (
              <div key={option.method} className="space-y-2">
                <label
                  className={`flex gap-3 ${option.available ? 'cursor-pointer hover:border-fern' : 'cursor-not-allowed opacity-60'} ${choiceClass(paymentMethod === option.method)}`}
                >
                  <input
                    type="radio"
                    name="payment"
                    className="mt-1"
                    disabled={!option.available}
                    checked={paymentMethod === option.method}
                    onChange={() => setPaymentMethod(option.method)}
                  />
                  <span>
                    <span className="block text-sm font-medium">
                      {PAYMENT_LABELS[option.method]?.title ?? option.method}
                    </span>
                    <span className="block text-xs text-slate-600">
                      {option.available
                        ? PAYMENT_LABELS[option.method]?.detail
                        : option.code === 'COD_LIMIT_EXCEEDED'
                          ? `Not available for orders above ${formatPHP(option.limitCentavos)}.`
                          : option.code === 'ONLINE_LIMIT_EXCEEDED'
                            ? `Not available for orders above ${formatPHP(option.limitCentavos)}.`
                            : option.reason}
                    </span>
                  </span>
                </label>
                {option.method === 'online' && option.available && paymentMethod === 'online' && (
                  <ChannelChoice
                    channels={option.channels ?? ['gcash', 'maya']}
                    channel={channel}
                    onSelect={setChannel}
                  />
                )}
              </div>
            ))}
          </fieldset>
        </Step>

        <Step number={3} id="extras-heading" title="Voucher and note">
          {voucherCode ? (
            <p className="flex flex-wrap items-center gap-3 text-sm">
              <span>
                Code <span className="font-mono font-semibold">{voucherCode}</span>
                {preview.data?.voucher &&
                  ` applied: −${formatPHP(preview.data.voucher.discountCentavos)}`}
              </span>
              <Button
                icon={ClearIcon}
                variant="link"
                onClick={() => {
                  setVoucherCode('');
                  setVoucherInput('');
                }}
              >
                Remove voucher
              </Button>
            </p>
          ) : (
            <form
              className="flex items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                setVoucherCode(voucherInput.trim().toUpperCase());
              }}
            >
              <TextField
                label="Voucher code"
                className="min-w-0 flex-1 sm:max-w-xs"
                maxLength={20}
                autoCapitalize="characters"
                value={voucherInput}
                onChange={(e) => setVoucherInput(e.target.value)}
              />
              <Button
                icon={VoucherIcon}
                type="submit"
                variant="secondary"
                disabled={!voucherInput.trim()}
              >
                Apply
              </Button>
            </form>
          )}
          <TextAreaField
            label="Note for the store (optional)"
            rows={3}
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            hint="Delivery instructions, landmarks, preferred time."
          />
        </Step>
      </div>

      <aside
        aria-label="Order summary"
        className="h-fit space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-5 lg:sticky lg:top-24 lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto"
      >
        <h2 className="text-lg font-semibold">Order summary</h2>
        <QueryState query={preview} loadingLabel="Calculating your total…">
          {(quote) => (
            <div className="space-y-4">
              <ul className="space-y-3">
                {quote.lines.map((line) => (
                  <li key={line.variantId} className="flex gap-3 text-sm">
                    <div className="h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-slate-100">
                      {line.imageUrl && (
                        <img
                          src={imageUrl(line.imageUrl, { width: 96 })}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{line.productName}</p>
                      <p className="text-xs text-slate-600">
                        {[line.variantLabel, `Qty ${line.quantity}`].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                    <p className="font-medium">{formatPHP(line.lineTotalCentavos)}</p>
                  </li>
                ))}
              </ul>
              <Summary quote={quote} />
              {quote.problems.length > 0 && (
                <div
                  role="alert"
                  id="checkout-problems"
                  className="scroll-mt-36 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
                >
                  <p className="font-medium">Before you can place this order:</p>
                  <ul className="mt-1 list-disc pl-5">
                    {quote.problems.map((problem, i) => (
                      <li key={`${problem.code}-${i}`}>{problem.message}</li>
                    ))}
                  </ul>
                  {quote.problems.some((p) => p.variantId || p.code === 'CART_EMPTY') && (
                    <Link to="/cart" className="mt-2 inline-block font-medium underline">
                      Review your cart
                    </Link>
                  )}
                </div>
              )}
              {phone ? (
                <PhoneBar
                  summary={
                    <p>
                      <span className="block text-xs text-slate-600">Total</span>
                      <span className="font-bold tabular-nums">
                        {formatPHP(quote.totalCentavos)}
                      </span>
                    </p>
                  }
                  notice={<PlaceOrderNotice error={place.error} problems={quote.problems} />}
                >
                  <PlaceOrderButton {...placeProps(quote)} short />
                </PhoneBar>
              ) : (
                <>
                  <FormAlert>{place.error?.message}</FormAlert>
                  <PlaceOrderButton {...placeProps(quote)} />
                </>
              )}
              <p className="text-xs text-slate-500">
                {paymentMethod === 'online'
                  ? `You'll pay ${formatPHP(quote.totalCentavos)} with ${CHANNEL_LABELS[channel] ?? 'GCash or Maya'} on the payment page. Your items are held while you pay.`
                  : `By placing your order you agree to pay ${formatPHP(quote.totalCentavos)} on delivery.`}
              </p>
            </div>
          )}
        </QueryState>
      </aside>
    </div>
  );
}

export function CheckoutPage() {
  const isCustomer = useIsCustomer();
  const addresses = useAddresses();

  if (!isCustomer) {
    return (
      <div className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Checkout</h1>
        <p className="text-slate-600">Use a customer account to place orders.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Checkout</h1>
      <QueryState query={addresses} loadingLabel="Loading checkout…">
        {(list) => <CheckoutForm addresses={list} />}
      </QueryState>
    </div>
  );
}
