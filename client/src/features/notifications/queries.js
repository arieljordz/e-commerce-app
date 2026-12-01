import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../auth/AuthContext.js';
import {
  getUnreadCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../../services/engagementApi.js';

// Badge refresh while the tab is open; notifications are not pushed in v1.
export const UNREAD_POLL_MS = 60_000;

export const notificationKeys = {
  all: (userId) => ['notifications', userId],
  unread: (userId) => ['notifications', userId, 'unread-count'],
  list: (userId, params) => ['notifications', userId, 'list', params],
};

export function useUnreadCount() {
  const { user } = useAuth();
  return useQuery({
    queryKey: notificationKeys.unread(user?.id),
    queryFn: getUnreadCount,
    enabled: Boolean(user),
    refetchInterval: UNREAD_POLL_MS,
  });
}

export function useNotifications(params) {
  const { user } = useAuth();
  return useQuery({
    queryKey: notificationKeys.list(user?.id, params),
    queryFn: () => listNotifications(params),
    enabled: Boolean(user),
  });
}

export function useMarkRead() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id) => (id ? markNotificationRead(id) : markAllNotificationsRead()),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: notificationKeys.all(user?.id) }),
  });
}
