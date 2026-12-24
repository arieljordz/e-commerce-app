import { useState } from 'react';
import { Link } from 'react-router';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { listAdminReviews, moderateReview } from '../../services/adminOpsApi.js';
import { useListParams } from '../../features/admin-ops/useListParams.js';
import { formatDateTime } from '../../features/orders/orderStatus.js';
import { SelectField } from '../../components/ui/Fields.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { FormAlert } from '../../components/ui/FormAlert.jsx';
import { Pagination } from '../../components/ui/Pagination.jsx';
import { EmptyState, QueryState } from '../../components/ui/QueryState.jsx';
import { Stars } from '../../features/reviews/Stars.jsx';
import { PublishIcon } from '../../components/ui/icons.js';

const STATUS_LABELS = { pending: 'Waiting', published: 'Published', rejected: 'Rejected' };

function ReviewCard({ review, notify }) {
  const queryClient = useQueryClient();
  const [reason, setReason] = useState('');
  const moderate = useMutation({
    mutationFn: (status) =>
      moderateReview(review.id, { status, reason: reason.trim() || undefined }),
    onMutate: () => notify(null),
    onSuccess: (_result, status) => {
      notify(
        `Review of ${review.product.name} ${status === 'published' ? 'published' : 'rejected'}.`,
      );
      queryClient.invalidateQueries({ queryKey: ['admin', 'reviews'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'dashboard'] });
    },
  });
  return (
    <li className="space-y-2 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <div>
          <Stars rating={review.rating} />
          {review.title && <p className="font-medium">{review.title}</p>}
        </div>
        <span className="text-xs text-slate-500">{STATUS_LABELS[review.status]}</span>
      </div>
      {/* Customer text is rendered as plain text, never as HTML. */}
      {review.body && <p className="text-sm whitespace-pre-line text-slate-700">{review.body}</p>}
      <p className="text-xs text-slate-500">
        {review.customer.name} ({review.customer.email}) on{' '}
        {review.product.slug ? (
          <Link to={`/products/${review.product.slug}`} className="underline">
            {review.product.name}
          </Link>
        ) : (
          review.product.name
        )}
        {review.orderNumber && ` · ${review.orderNumber}`} · {formatDateTime(review.createdAt)}
      </p>
      {review.moderation?.reason && (
        <p className="text-xs text-slate-500">Reason: {review.moderation.reason}</p>
      )}
      <FormAlert>{moderate.error?.message}</FormAlert>
      <div className="flex flex-wrap items-end gap-2">
        {review.status !== 'published' && (
          <Button
            icon={PublishIcon}
            loading={moderate.isPending}
            onClick={() => moderate.mutate('published')}
          >
            Publish
          </Button>
        )}
        {review.status !== 'rejected' && (
          <>
            <label className="text-sm">
              <span className="sr-only">Reason for rejecting</span>
              <input
                className="min-h-11 rounded-md border border-field px-2 py-1.5 text-sm sm:min-h-0"
                placeholder="Reason (optional)"
                maxLength={300}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            <Button
              variant="secondary"
              disabled={moderate.isPending}
              onClick={() => moderate.mutate('rejected')}
            >
              {review.status === 'published' ? 'Take down' : 'Reject'}
            </Button>
          </>
        )}
      </div>
    </li>
  );
}

export function AdminReviewsPage() {
  const [filters, update] = useListParams({ status: ['pending', 'published', 'rejected', 'all'] });
  const [notice, setNotice] = useState(null);
  const status = filters.status || 'pending';
  const params = { status: status === 'all' ? undefined : status, page: filters.page, limit: 20 };
  const reviews = useQuery({
    queryKey: ['admin', 'reviews', params],
    queryFn: () => listAdminReviews(params),
    placeholderData: keepPreviousData,
  });

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold tracking-tight">Reviews</h1>
      <SelectField
        label="Show"
        className="max-w-xs"
        value={status}
        onChange={(e) => update({ status: e.target.value })}
      >
        <option value="pending">Waiting for approval</option>
        <option value="published">Published</option>
        <option value="rejected">Rejected</option>
        <option value="all">All reviews</option>
      </SelectField>
      <FormAlert tone="success">{notice}</FormAlert>
      <QueryState query={reviews} loadingLabel="Loading reviews…">
        {({ data, meta }) =>
          data.length ? (
            <div className="space-y-3">
              <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
                {data.map((review) => (
                  <ReviewCard key={review.id} review={review} notify={setNotice} />
                ))}
              </ul>
              <Pagination
                page={meta.page}
                totalPages={meta.totalPages}
                onChange={(page) => update({ page })}
                label="Review pages"
              />
            </div>
          ) : (
            <EmptyState title="No reviews here" />
          )
        }
      </QueryState>
    </div>
  );
}
