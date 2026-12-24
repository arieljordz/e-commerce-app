import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { updateProduct } from '../../services/adminCatalogApi.js';
import { useAdminProduct } from '../../features/admin-catalog/queries.js';
import { useProductMutation } from '../../features/admin-catalog/useProductMutation.js';
import { ProductDetailsForm } from '../../features/admin-catalog/ProductDetailsForm.jsx';
import { toDetailsBody } from '../../features/admin-catalog/productForm.js';
import { StatusPanel } from '../../features/admin-catalog/StatusPanel.jsx';
import { ImagesPanel } from '../../features/admin-catalog/ImagesPanel.jsx';
import { OptionsPanel } from '../../features/admin-catalog/OptionsPanel.jsx';
import { VariantsPanel } from '../../features/admin-catalog/VariantsPanel.jsx';
import { Panel } from '../../components/ui/Fields.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { FormAlert } from '../../components/ui/FormAlert.jsx';
import { PageLoading } from '../../components/ui/PageLoading.jsx';
import { QueryError } from '../../components/ui/QueryState.jsx';
import { NotFoundPage } from '../NotFoundPage.jsx';
import { BackIcon, ICON_SM, RetryIcon } from '../../components/ui/icons.js';

function DetailsPanel({ product, refetch }) {
  const [reloads, setReloads] = useState(0);
  const save = useProductMutation(product.id, (form) =>
    updateProduct(product.id, {
      version: product.version,
      ...toDetailsBody(form, { includeSlug: product.slugEditable }),
    }),
  );
  const conflict = save.error?.code === 'VERSION_CONFLICT';
  return (
    <Panel title="Details">
      {conflict && (
        <div className="space-y-2">
          <FormAlert>
            Someone else changed this product while you were editing. Reload to see their changes;
            your unsaved edits will be lost.
          </FormAlert>
          <Button
            icon={RetryIcon}
            variant="secondary"
            onClick={async () => {
              await refetch();
              save.reset();
              setReloads((n) => n + 1);
            }}
          >
            Reload product
          </Button>
        </div>
      )}
      <ProductDetailsForm
        // Remounted after a reload so the form shows the server's latest values.
        key={`${product.id}-${reloads}`}
        product={product}
        submitLabel="Save details"
        onSubmit={(form) => save.mutate(form)}
        pending={save.isPending}
        error={conflict ? null : save.error}
        success={save.isSuccess ? 'Details saved.' : null}
      />
    </Panel>
  );
}

export function AdminProductEditPage() {
  const { id } = useParams();
  const query = useAdminProduct(id);

  if (query.isPending) return <PageLoading label="Loading product…" />;
  if (query.isError && !query.data) {
    if ([400, 404].includes(query.error.status)) return <NotFoundPage />;
    return <QueryError query={query} />;
  }
  const product = query.data;

  return (
    <div className="space-y-6">
      <div>
        <Link
          to="/admin/products"
          className="inline-flex min-h-11 items-center gap-1 text-sm text-slate-600 md:min-h-0 hover:text-slate-900"
        >
          <BackIcon size={ICON_SM} className="shrink-0" />
          Products
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">{product.name}</h1>
      </div>
      {/* Desktop: details and options beside a status/images column (the two sides come
          out about the same height), then variants across the full width so the table has
          room to stay a table instead of collapsing into cards. Phones/tablets: one column
          in the same order. */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_380px] 2xl:grid-cols-[minmax(0,1fr)_440px]">
        <div className="min-w-0 space-y-6">
          <DetailsPanel product={product} refetch={query.refetch} />
          <OptionsPanel
            key={`options-${product.options.map((o) => o.values.join()).join('|')}`}
            product={product}
          />
        </div>
        <div className="min-w-0 space-y-6">
          <StatusPanel product={product} />
          <ImagesPanel product={product} />
        </div>
        <div className="min-w-0 lg:col-span-2">
          <VariantsPanel product={product} />
        </div>
      </div>
    </div>
  );
}
