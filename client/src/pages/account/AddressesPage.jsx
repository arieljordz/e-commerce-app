import { useState } from 'react';
import {
  addressMutations,
  useAddressMutation,
  useAddresses,
} from '../../features/orders/queries.js';
import { AddressForm, AddressLines } from '../../features/orders/AddressForm.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { useConfirm } from '../../components/ui/useConfirm.jsx';
import { FormAlert } from '../../components/ui/FormAlert.jsx';
import { EmptyState, QueryState } from '../../components/ui/QueryState.jsx';
import { AddIcon, AddressIcon, DeleteIcon, EditIcon } from '../../components/ui/icons.js';

const MAX_ADDRESSES = 10;

function AddressCard({ address, onEdit }) {
  const remove = useAddressMutation(addressMutations.remove);
  const setDefault = useAddressMutation(addressMutations.setDefault);
  const name = address.label || address.recipientName;
  const [confirm, confirmDialog] = useConfirm();
  return (
    <li className="flex flex-col gap-3 rounded-xl border border-slate-200 p-5">
      <div className="flex flex-wrap items-center gap-2">
        {address.label && <span className="text-sm font-semibold">{address.label}</span>}
        {address.isDefault && (
          <span className="rounded-full bg-volt px-2 py-0.5 text-xs font-semibold text-pine">
            Default
          </span>
        )}
      </div>
      <AddressLines address={address} />
      <div className="mt-auto flex flex-wrap gap-x-5 gap-y-2 border-t border-slate-200 pt-3">
        <Button icon={EditIcon} variant="link" className="text-sm" onClick={onEdit}>
          Edit<span className="sr-only"> {name}</span>
        </Button>
        {!address.isDefault && (
          <Button
            variant="link"
            className="text-sm"
            loading={setDefault.isPending}
            onClick={() => setDefault.mutate(address.id)}
          >
            Make default<span className="sr-only"> {name}</span>
          </Button>
        )}
        <Button
          icon={DeleteIcon}
          variant="link"
          className="text-sm text-red-700"
          loading={remove.isPending}
          onClick={async () => {
            const ok = await confirm({
              title: 'Delete this address?',
              description: 'Past orders keep their own copy of it.',
              confirmLabel: 'Delete address',
              confirmIcon: DeleteIcon,
              tone: 'danger',
            });
            if (ok) remove.mutate(address.id);
          }}
        >
          Delete<span className="sr-only"> {name}</span>
        </Button>
      </div>
      <FormAlert>{(remove.error ?? setDefault.error)?.message}</FormAlert>
      {confirmDialog}
    </li>
  );
}

export function AddressesPage() {
  const addresses = useAddresses();
  const create = useAddressMutation(addressMutations.create);
  const update = useAddressMutation(addressMutations.update);
  // null = list; 'new' = add form; an address = edit form.
  const [editing, setEditing] = useState(null);

  if (editing) {
    const isNew = editing === 'new';
    return (
      <div className="max-w-2xl space-y-6">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          {isNew ? 'Add an address' : 'Edit address'}
        </h1>
        <AddressForm
          key={isNew ? 'new' : editing.id}
          address={isNew ? null : editing}
          mutation={isNew ? create : update}
          onSaved={() => setEditing(null)}
          onCancel={() => setEditing(null)}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Addresses</h1>
        {addresses.data && addresses.data.length < MAX_ADDRESSES && (
          <Button
            icon={AddIcon}
            onClick={() => {
              create.reset();
              setEditing('new');
            }}
          >
            Add address
          </Button>
        )}
      </div>
      <QueryState query={addresses} loadingLabel="Loading your addresses…">
        {(list) =>
          list.length ? (
            <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {list.map((address) => (
                <AddressCard
                  key={address.id}
                  address={address}
                  onEdit={() => {
                    update.reset();
                    setEditing(address);
                  }}
                />
              ))}
            </ul>
          ) : (
            <EmptyState icon={AddressIcon} title="No saved addresses">
              Add one to check out faster. You can save up to {MAX_ADDRESSES}.
            </EmptyState>
          )
        }
      </QueryState>
    </div>
  );
}
