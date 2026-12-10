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
  storeInfo: ['store-info'],
};

/** Build-time name, shown until the saved store name loads (or if it cannot be loaded). */
export const FALLBACK_STORE_NAME = import.meta.env.VITE_APP_NAME || 'My Online Store';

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
    queryKey: catalogKeys.storeInfo,
    queryFn: ({ signal }) => getStoreInfo({ signal }),
    staleTime: 10 * 60_000,
  });
}

/** The store name the admin saved in Store settings, falling back to VITE_APP_NAME. */
export function useStoreName() {
  return useStoreInfo().data?.storeName || FALLBACK_STORE_NAME;
}
