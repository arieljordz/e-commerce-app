import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../auth/AuthContext.js';
import {
  cancelOrder,
  createAddress,
  deleteAddress,
  getOrder,
  listAddresses,
  listOrders,
  setDefaultAddress,
  updateAddress,
} from '../../services/ordersApi.js';

// Keys include the user id so one account never sees another's cached data.
export const orderKeys = {
  addresses: (userId) => ['addresses', userId],
  orders: (userId, params) => ['orders', userId, params],
  order: (userId, orderNumber) => ['order', userId, orderNumber],
};

export function useAddresses() {
  const { user } = useAuth();
  return useQuery({
    queryKey: orderKeys.addresses(user?.id),
    queryFn: listAddresses,
    enabled: user?.role === 'customer',
  });
}

/** Create, update, delete or set-default; refreshes the address list afterwards. */
export function useAddressMutation(mutationFn) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: orderKeys.addresses(user?.id) }),
  });
}

export const addressMutations = {
  create: createAddress,
  update: ({ id, ...body }) => updateAddress(id, body),
  remove: deleteAddress,
  setDefault: setDefaultAddress,
};

export function useOrders(params) {
  const { user } = useAuth();
  return useQuery({
    queryKey: orderKeys.orders(user?.id, params),
    queryFn: () => listOrders(params),
    placeholderData: keepPreviousData,
  });
}

// While an online payment is open, the webhook may confirm it at any moment.
export const PAYMENT_POLL_MS = 5000;

export function useOrder(orderNumber) {
  const { user } = useAuth();
  return useQuery({
    queryKey: orderKeys.order(user?.id, orderNumber),
    queryFn: () => getOrder(orderNumber),
    refetchInterval: (query) =>
      query.state.data?.status === 'pending_payment' ? PAYMENT_POLL_MS : false,
  });
}

export function useCancelOrder(orderNumber) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (reason) => cancelOrder(orderNumber, reason),
    onSuccess: (order) => {
      queryClient.setQueryData(orderKeys.order(user?.id, orderNumber), order);
      queryClient.invalidateQueries({ queryKey: ['orders', user?.id] });
    },
  });
}
