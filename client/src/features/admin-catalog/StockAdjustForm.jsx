import { useId, useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { adjustStock } from '../../services/adminInventoryApi.js';
import { adminKeys } from './queries.js';
import { Button } from '../../components/ui/Button.jsx';
import { FormAlert } from '../../components/ui/FormAlert.jsx';
import { formErrorsOf } from '../../utils/formErrors.js';
import { SaveIcon } from '../../components/ui/icons.js';

/** Restock or correct one variant's stock. The API applies it atomically and records why. */
export function StockAdjustForm({ productId, variant, label, onDone, onSaved }) {
  const queryClient = useQueryClient();
  const id = useId();
  const [type, setType] = useState('restock');
  const [amount, setAmount] = useState('');
  const [direction, setDirection] = useState('remove');
  const [reason, setReason] = useState('');
  const [localError, setLocalError] = useState(null);
  // One key per adjustment: resubmitting after a lost response or a double click is
  // applied once by the API. A new key is made after each saved adjustment.
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const mutation = useMutation({
    mutationFn: (body) => adjustStock(body, idempotencyKey),
    onSuccess: () => {
      setIdempotencyKey(crypto.randomUUID());
      queryClient.invalidateQueries({ queryKey: adminKeys.product(productId) });
      queryClient.invalidateQueries({ queryKey: ['admin', 'inventory'] });
      onSaved?.();
      onDone?.();
    },
  });
  const { fieldErrors, formError } = formErrorsOf(mutation.error);

  function submit(event) {
    event.preventDefault();
    const quantity = Number(amount);
    if (!Number.isInteger(quantity) || quantity <= 0) {
      return setLocalError('Enter a whole number greater than zero.');
    }
    if (reason.trim().length < 3) return setLocalError('Give a short reason.');
    const quantityDelta = type === 'restock' || direction === 'add' ? quantity : -quantity;
    if (quantityDelta < 0 && -quantityDelta > variant.stockOnHand) {
      return setLocalError(`Only ${variant.stockOnHand} in stock.`);
    }
    setLocalError(null);
    mutation.mutate({ variantId: variant.id, type, quantityDelta, reason: reason.trim() });
  }

  const input =
    'mt-1 block min-h-11 w-full rounded-md border border-field px-2 py-1.5 text-sm sm:min-h-0';
  return (
    <form
      onSubmit={submit}
      className="space-y-3 rounded-md bg-slate-50 p-3"
      aria-label={`Adjust stock for ${label}`}
    >
      <FormAlert>{localError ?? formError ?? Object.values(fieldErrors)[0]}</FormAlert>
      <div className="grid gap-3 sm:grid-cols-4">
        <div>
          <label htmlFor={`${id}-type`} className="block text-xs font-medium">
            Type
          </label>
          <select
            id={`${id}-type`}
            value={type}
            onChange={(e) => setType(e.target.value)}
            className={input}
          >
            <option value="restock">Restock (add)</option>
            <option value="adjustment">Correction</option>
          </select>
        </div>
        {type === 'adjustment' && (
          <div>
            <label htmlFor={`${id}-direction`} className="block text-xs font-medium">
              Direction
            </label>
            <select
              id={`${id}-direction`}
              value={direction}
              onChange={(e) => setDirection(e.target.value)}
              className={input}
            >
              <option value="remove">Remove stock</option>
              <option value="add">Add stock</option>
            </select>
          </div>
        )}
        <div>
          <label htmlFor={`${id}-amount`} className="block text-xs font-medium">
            Quantity
          </label>
          <input
            id={`${id}-amount`}
            inputMode="numeric"
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 7))}
            className={input}
          />
        </div>
        <div className={type === 'adjustment' ? '' : 'sm:col-span-2'}>
          <label htmlFor={`${id}-reason`} className="block text-xs font-medium">
            Reason
          </label>
          <input
            id={`${id}-reason`}
            value={reason}
            maxLength={300}
            placeholder={type === 'restock' ? 'Supplier delivery' : 'Damaged, recount…'}
            onChange={(e) => setReason(e.target.value)}
            className={input}
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          icon={SaveIcon}
          type="submit"
          className="px-3 py-1.5"
          loading={mutation.isPending}
          loadingText="Saving…"
        >
          Save stock change
        </Button>
        <Button variant="link" className="text-sm" onClick={onDone}>
          Cancel
        </Button>
        <Link to={`/admin/inventory?variantId=${variant.id}`} className="text-sm underline">
          Stock history
        </Link>
      </div>
    </form>
  );
}
