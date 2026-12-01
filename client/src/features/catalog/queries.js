import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
  getCategories,
  getProduct,
  getStoreInfo,
  listProducts,
} from '../../services/catalogApi.js';

export const catalogKeys = {
  categories: ['categories'],
  products: (params) => ['products', params],
  product: (slug) => ['product', slug],
};

export function useCategories() {
  return useQuery({
    queryKey: catalogKeys.categories,
    queryFn: ({ signal }) => getCategories({ signal }),
    staleTime: 60_000,
  });
}

export function useProducts(params) {
  return useQuery({
    queryKey: catalogKeys.products(params),
    queryFn: ({ signal }) => listProducts(params, { signal }),
    // Keep the current page on screen while the next one loads.
    placeholderData: keepPreviousData,
  });
}

export function useProduct(slug) {
  return useQuery({
    queryKey: catalogKeys.product(slug),
    queryFn: ({ signal }) => getProduct(slug, { signal }),
  });
}

/** Public store details; rarely change, so cached for 10 minutes. */
export function useStoreInfo() {
  return useQuery({
    queryKey: ['store-info'],
    queryFn: ({ signal }) => getStoreInfo({ signal }),
    staleTime: 10 * 60_000,
  });
}
