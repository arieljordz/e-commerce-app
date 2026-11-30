import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
  getAdminCategories,
  getAdminProduct,
  listAdminProducts,
} from '../../services/adminCatalogApi.js';

export const adminKeys = {
  categories: ['admin', 'categories'],
  products: (params) => ['admin', 'products', params],
  product: (id) => ['admin', 'product', id],
};

export function useAdminCategories() {
  return useQuery({ queryKey: adminKeys.categories, queryFn: getAdminCategories });
}

export function useAdminProducts(params) {
  return useQuery({
    queryKey: adminKeys.products(params),
    queryFn: () => listAdminProducts(params),
    placeholderData: keepPreviousData,
  });
}

export function useAdminProduct(id) {
  return useQuery({ queryKey: adminKeys.product(id), queryFn: () => getAdminProduct(id) });
}

/** [{ id, name, label, depth }] for selects and checkbox lists ("Clothing › Shirts"). */
export function flattenCategories(tree = []) {
  const out = [];
  for (const node of tree) {
    out.push({ id: node.id, name: node.name, label: node.name, depth: 0, isActive: node.isActive });
    for (const child of node.children) {
      out.push({
        id: child.id,
        name: child.name,
        label: `${node.name} › ${child.name}`,
        depth: 1,
        isActive: child.isActive,
      });
    }
  }
  return out;
}
