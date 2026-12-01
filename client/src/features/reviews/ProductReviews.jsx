import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { listProductReviews } from '../../services/engagementApi.js';
import { formatDateTime } from '../orders/orderStatus.js';
import { Pagination } from '../../components/ui/Pagination.jsx';
import { QueryState } from '../../components/ui/QueryState.jsx';
import { Stars } from './Stars.jsx';

/** Published reviews on a product page. */
export function ProductReviews({ slug, ratingAverage, ratingCount }) {
  const [page, setPage] = useState(1);
  const reviews = useQuery({
    queryKey: ['product-reviews', slug, page],
    queryFn: () => listProductReviews(slug, { page, limit: 10 }),
    placeholderData: keepPreviousData,
  });

  return (
    <section aria-labelledby="reviews-heading" className="space-y-4 border-t border-slate-200 pt-6">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="reviews-heading" className="text-lg font-semibold">
          Reviews
        </h2>
        {ratingCount > 0 && (
          <p className="flex items-center gap-2 text-sm text-slate-700">
            <Stars rating={ratingAverage} /> {ratingAverage.toFixed(1)} · {ratingCount}{' '}
            {ratingCount === 1 ? 'review' : 'reviews'}
          </p>
        )}
      </div>
      <QueryState query={reviews} loadingLabel="Loading reviews…">
        {({ data, meta }) =>
          data.length ? (
            <div className="space-y-4">
              <ul className="space-y-4">
                {data.map((r) => (
                  <li key={r.id} className="space-y-1">
                    <Stars rating={r.rating} />
                    {r.title && <p className="font-medium">{r.title}</p>}
                    {/* Plain text only: customer text is never rendered as HTML. */}
                    {r.body && (
                      <p className="text-sm whitespace-pre-line text-slate-700">{r.body}</p>
                    )}
                    <p className="text-xs text-slate-500">
                      {r.authorName} · {formatDateTime(r.createdAt)}
                    </p>
                  </li>
                ))}
              </ul>
              <Pagination
                page={meta.page}
                totalPages={meta.totalPages}
                onChange={setPage}
                label="Review pages"
              />
            </div>
          ) : (
            <p className="text-sm text-slate-600">
              No reviews yet. Customers can review a product after it is delivered.
            </p>
          )
        }
      </QueryState>
    </section>
  );
}
