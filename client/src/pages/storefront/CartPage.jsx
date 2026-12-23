import { Link } from 'react-router';
import { useAuth } from '../../features/auth/AuthContext.js';
import {
  useCart,
  useClearCart,
  useIsCustomer,
  useRemoveCartItem,
  useUpdateCartItem,
} from '../../features/cart/queries.js';
import { useStoreInfo } from '../../features/catalog/queries.js';
import { QuantityInput } from '../../features/cart/AddToCart.jsx';
import { FormAlert } from '../../components/ui/FormAlert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { buttonClass } from '../../components/ui/buttonClass.js';
import { useConfirm } from '../../components/ui/useConfirm.jsx';
import { EmptyState, QueryState } from '../../components/ui/QueryState.jsx';
import { formatPHP } from '../../utils/money.js';
import { imageUrl } from '../../utils/imageUrl.js';
import {
  CartIcon,
  CheckoutIcon,
  DeleteIcon,
  ICON_MD,
  ICON_SM,
  ShippedIcon,
} from '../../components/ui/icons.js';

const STATUS_TEXT = {
  out_of_stock: 'Out of stock — remove it to continue',
  unavailable: 'No longer available — remove it to continue',
};

function CartLine({ line }) {
  const update = useUpdateCartItem();
  const remove = useRemoveCartItem();
  const options = line.optionValues.map((o) => `${o.name}: ${o.value}`).join(', ');
  const buyable = line.status === 'ok';

  return (
    <li className="flex gap-3 p-3 sm:gap-5 sm:p-5">
      <div className="h-20 w-20 shrink-0 overflow-hidden rounded-lg sm:h-28 sm:w-28 bg-slate-100">
        {line.image && (
          <img
            src={imageUrl(line.image.url, { width: 160 })}
            alt=""
            className="h-full w-full object-cover"
          />
        )}
      </div>
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap justify-between gap-x-4 gap-y-1">
          <div className="min-w-0">
            <h2 className="font-semibold break-words">
              {line.productSlug ? (
                <Link to={`/products/${line.productSlug}`} className="hover:underline">
                  {line.productName}
                </Link>
              ) : (
                line.productName
              )}
            </h2>
            {options && <p className="text-xs text-slate-600">{options}</p>}
            {line.sku && <p className="text-xs text-slate-500">SKU {line.sku}</p>}
          </div>
          <p className="font-semibold tabular-nums">
            {buyable ? formatPHP(line.lineTotalCentavos) : '—'}
          </p>
        </div>
        {buyable ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <QuantityInput
              label={<span className="sr-only">Quantity of {line.productName}</span>}
              value={line.quantity}
              max={line.maxQuantity}
              disabled={update.isPending}
              onChange={(quantity) => update.mutate({ variantId: line.variantId, quantity })}
            />
            <span className="text-xs text-slate-600">{formatPHP(line.unitPriceCentavos)} each</span>
            {line.lowStock && (
              <span className="text-xs font-medium text-amber-700">Only a few left</span>
            )}
          </div>
        ) : (
          <p className="text-sm font-medium text-red-700">{STATUS_TEXT[line.status]}</p>
        )}
        <Button
          icon={DeleteIcon}
          variant="link"
          className="text-xs"
          loading={remove.isPending}
          onClick={() => remove.mutate(line.variantId)}
        >
          Remove<span className="sr-only"> {line.productName}</span>
        </Button>
        <FormAlert>{(update.error ?? remove.error)?.message}</FormAlert>
      </div>
    </li>
  );
}

export function CartPage() {
  const { user } = useAuth();
  const isCustomer = useIsCustomer();
  const cart = useCart();
  const clear = useClearCart();
  const [confirm, confirmDialog] = useConfirm();
  const free = useStoreInfo().data?.freeShippingThresholdCentavos;

  if (!isCustomer) {
    return (
      <div className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Cart</h1>
        <p className="text-slate-600">
          You are signed in as {user?.role === 'admin' ? 'an admin' : 'a non-customer'}. Use a
          customer account to shop.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Cart</h1>
      <QueryState query={cart} loadingLabel="Loading your cart…">
        {(data) =>
          data.items.length ? (
            <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
              <section aria-label="Items in your cart" className="space-y-3">
                {data.warnings.length > 0 && (
                  <div
                    role="status"
                    className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900"
                  >
                    <p className="font-medium">Your cart was updated:</p>
                    <ul className="mt-1 list-disc pl-5">
                      {data.warnings.map((warning, i) => (
                        <li key={`${warning.code}-${warning.variantId}-${i}`}>
                          {warning.message}
                          {warning.code === 'PRICE_CHANGED' &&
                            ` (was ${formatPHP(warning.previousPriceCentavos)}, now ${formatPHP(warning.priceCentavos)})`}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200">
                  {data.items.map((line) => (
                    <CartLine key={line.variantId} line={line} />
                  ))}
                </ul>
                <Button
                  icon={DeleteIcon}
                  variant="link"
                  className="text-sm"
                  loading={clear.isPending}
                  onClick={async () => {
                    const ok = await confirm({
                      title: 'Clear your cart?',
                      description: 'Every item will be removed from your cart.',
                      confirmLabel: 'Clear cart',
                      cancelLabel: 'Keep items',
                      confirmIcon: DeleteIcon,
                      tone: 'danger',
                    });
                    if (ok) clear.mutate();
                  }}
                >
                  Clear cart
                </Button>
                {confirmDialog}
              </section>

              <aside
                aria-label="Order summary"
                className="h-fit space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-5 lg:sticky lg:top-24"
              >
                <h2 className="text-lg font-semibold">Summary</h2>
                <dl className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <dt>
                      Subtotal ({data.itemCount} {data.itemCount === 1 ? 'item' : 'items'})
                    </dt>
                    <dd className="font-semibold">{formatPHP(data.subtotalCentavos)}</dd>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <dt>Shipping</dt>
                    <dd>Calculated at checkout</dd>
                  </div>
                </dl>
                {free != null && (
                  <p className="flex gap-2 text-sm text-slate-700">
                    <ShippedIcon size={ICON_MD} className="shrink-0 text-fern" />
                    Free shipping on orders of {formatPHP(free)} or more.
                  </p>
                )}
                {data.items.every((line) => line.status === 'ok') ? (
                  <Link to="/checkout" className={buttonClass({ size: 'lg', className: 'w-full' })}>
                    <CheckoutIcon size={ICON_SM} className="shrink-0" />
                    Checkout
                  </Link>
                ) : (
                  <button
                    type="button"
                    disabled
                    aria-describedby="checkout-note"
                    className={buttonClass({ size: 'lg', className: 'w-full' })}
                  >
                    <CheckoutIcon size={ICON_SM} className="shrink-0" />
                    Checkout
                  </button>
                )}
                <p id="checkout-note" className="text-xs text-slate-500">
                  {data.items.every((line) => line.status === 'ok')
                    ? 'Prices and stock are confirmed when you place your order.'
                    : 'Remove unavailable items to continue.'}
                </p>
              </aside>
            </div>
          ) : (
            <EmptyState icon={CartIcon} title="Your cart is empty">
              <Link to="/products" className={buttonClass({ className: 'mt-3' })}>
                Browse products
              </Link>
            </EmptyState>
          )
        }
      </QueryState>
    </div>
  );
}
