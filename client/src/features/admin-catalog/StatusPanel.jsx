import { Link } from 'react-router';
import { setProductStatus } from '../../services/adminCatalogApi.js';
import { useProductMutation } from './useProductMutation.js';
import { Button } from '../../components/ui/Button.jsx';
import { FormAlert } from '../../components/ui/FormAlert.jsx';
import { Panel, StatusBadge } from '../../components/ui/Fields.jsx';

const ACTIONS = {
  draft: [
    { to: 'active', label: 'Publish' },
    { to: 'archived', label: 'Archive', secondary: true },
  ],
  active: [{ to: 'archived', label: 'Archive', secondary: true }],
  archived: [{ to: 'active', label: 'Reactivate' }],
};

const HELP = {
  draft:
    'Drafts are only visible here. Publishing needs at least one active variant and one image.',
  active: 'Visible in the store. Archive it to hide it without losing its history.',
  archived: 'Hidden from the store. Products are never deleted, so past orders keep their details.',
};

export function StatusPanel({ product }) {
  const change = useProductMutation(product.id, (status) => setProductStatus(product.id, status));
  const problems = change.error?.code === 'PRODUCT_INCOMPLETE' ? change.error.details : null;

  return (
    <Panel
      title="Status"
      actions={<StatusBadge status={product.status} />}
      description={HELP[product.status]}
    >
      {problems ? (
        <FormAlert>
          <p className="font-medium">Before publishing:</p>
          <ul className="mt-1 list-disc pl-5">
            {problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        </FormAlert>
      ) : (
        <FormAlert>{change.error?.message}</FormAlert>
      )}
      {change.isSuccess && (
        <FormAlert tone="success">
          {product.status === 'active' ? 'Product is now in the store.' : 'Product archived.'}
        </FormAlert>
      )}
      <div className="flex flex-wrap items-center gap-3">
        {ACTIONS[product.status].map((action) => (
          <Button
            key={action.to}
            variant={action.secondary ? 'secondary' : 'primary'}
            loading={change.isPending && change.variables === action.to}
            disabled={change.isPending}
            onClick={() => change.mutate(action.to)}
          >
            {action.label}
          </Button>
        ))}
        {product.status === 'active' && (
          <Link
            to={`/products/${product.slug}`}
            className="inline-flex min-h-11 items-center text-sm underline sm:min-h-0"
            target="_blank"
            rel="noreferrer"
          >
            View in store
          </Link>
        )}
      </div>
    </Panel>
  );
}
