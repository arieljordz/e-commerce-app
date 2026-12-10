import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import { createProduct } from '../../services/adminCatalogApi.js';
import { ProductDetailsForm } from '../../features/admin-catalog/ProductDetailsForm.jsx';
import { toDetailsBody } from '../../features/admin-catalog/productForm.js';
import { adminKeys } from '../../features/admin-catalog/queries.js';
import { Panel } from '../../components/ui/Fields.jsx';
import { BackIcon, ICON_SM } from '../../components/ui/icons.js';

export function AdminProductNewPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const create = useMutation({
    mutationFn: (form) => createProduct(toDetailsBody(form)),
    onSuccess: (product) => {
      queryClient.setQueryData(adminKeys.product(product.id), product);
      queryClient.invalidateQueries({ queryKey: ['admin', 'products'] });
      navigate(`/admin/products/${product.id}`);
    },
  });

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <Link
          to="/admin/products"
          className="inline-flex min-h-11 items-center gap-1 text-sm text-slate-600 md:min-h-0 hover:text-slate-900"
        >
          <BackIcon size={ICON_SM} className="shrink-0" />
          Products
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">New product</h1>
        <p className="text-sm text-slate-600">
          Products start as drafts. After saving you can add images, options, variants and stock.
        </p>
      </div>
      <Panel title="Details">
        <ProductDetailsForm
          submitLabel="Create draft"
          onSubmit={(form) => create.mutate(form)}
          pending={create.isPending}
          error={create.error}
        />
      </Panel>
    </div>
  );
}
