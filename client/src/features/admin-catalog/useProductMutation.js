import { useMutation, useQueryClient } from '@tanstack/react-query';
import { adminKeys } from './queries.js';

/**
 * A mutation on one product. Calls that return the updated product replace the
 * cached copy (including its new `version`); others (variants) refetch it.
 */
export function useProductMutation(
  productId,
  mutationFn,
  { returnsProduct = true, onSuccess } = {},
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: async (result, variables) => {
      if (returnsProduct) queryClient.setQueryData(adminKeys.product(productId), result);
      else await queryClient.invalidateQueries({ queryKey: adminKeys.product(productId) });
      queryClient.invalidateQueries({ queryKey: ['admin', 'products'] });
      // Storefront caches may now be out of date.
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['product'] });
      onSuccess?.(result, variables);
    },
  });
}
