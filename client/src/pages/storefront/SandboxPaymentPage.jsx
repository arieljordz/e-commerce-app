import { Link, useNavigate, useSearchParams } from 'react-router';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useAuth } from '../../features/auth/AuthContext.js';
import { completeSandboxCheckout, getSandboxCheckout } from '../../services/ordersApi.js';
import { Button } from '../../components/ui/Button.jsx';
import { FormAlert } from '../../components/ui/FormAlert.jsx';
import { PageLoading } from '../../components/ui/PageLoading.jsx';
import { NotFoundPage } from '../NotFoundPage.jsx';
import { formatPHP } from '../../utils/money.js';
import { CHANNEL_LABELS } from '../../features/orders/orderStatus.js';
import { PaymentFailedIcon, SuccessIcon } from '../../components/ui/icons.js';

/**
 * Stand-in for the gateway's hosted payment page in development
 * (PAYMENT_PROVIDER=sandbox). The API refuses this provider in production, so
 * there this page only ever shows "not found".
 */
export function SandboxPaymentPage() {
  const [params] = useSearchParams();
  const sessionId = params.get('session') ?? '';
  const { user } = useAuth();
  const navigate = useNavigate();
  const checkout = useQuery({
    queryKey: ['sandbox-checkout', user?.id, sessionId],
    queryFn: () => getSandboxCheckout(sessionId),
    enabled: Boolean(sessionId),
    retry: false,
  });
  const complete = useMutation({
    mutationFn: (outcome) => completeSandboxCheckout(sessionId, outcome),
    onSuccess: ({ orderNumber }, outcome) =>
      navigate(
        `/account/orders/${orderNumber}?payment=${outcome === 'paid' ? 'return' : 'failed'}`,
      ),
  });

  if (!sessionId) return <NotFoundPage />;
  if (checkout.isPending) return <PageLoading label="Loading payment…" />;
  if (checkout.isError) {
    if ([400, 404].includes(checkout.error.status)) return <NotFoundPage />;
    return <FormAlert>{checkout.error.message}</FormAlert>;
  }
  const data = checkout.data;
  const channel = CHANNEL_LABELS[data.channel] ?? data.channel;

  return (
    <div className="mx-auto max-w-md space-y-6">
      <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
        Test payment page. No real money moves. In production customers see the {channel} page of
        the payment gateway here.
      </p>
      <div className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight">Pay with {channel}</h1>
        <p className="text-sm text-slate-600">Order {data.orderNumber}</p>
      </div>
      <p className="text-3xl font-semibold">{formatPHP(data.amountCentavos)}</p>
      {data.status !== 'pending' ? (
        <p className="text-sm text-slate-700">This payment is no longer open ({data.status}).</p>
      ) : (
        <div className="space-y-3">
          <FormAlert>{complete.error?.message}</FormAlert>
          <Button
            icon={SuccessIcon}
            className="w-full py-3"
            loading={complete.isPending && complete.variables === 'paid'}
            loadingText="Paying…"
            disabled={complete.isPending}
            onClick={() => complete.mutate('paid')}
          >
            Simulate successful payment
          </Button>
          <Button
            icon={PaymentFailedIcon}
            variant="secondary"
            className="w-full"
            disabled={complete.isPending}
            onClick={() => complete.mutate('failed')}
          >
            Simulate failed payment
          </Button>
        </div>
      )}
      <Link
        to={`/account/orders/${data.orderNumber}?payment=cancelled`}
        className="block text-sm underline"
      >
        Back to the store
      </Link>
    </div>
  );
}
