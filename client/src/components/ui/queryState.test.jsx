import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryError } from './QueryState.jsx';

const failed = { error: new Error('Could not reach the store.'), isFetching: false };

describe('QueryError', () => {
  it('announces the problem and retries on request', () => {
    const refetch = vi.fn();
    render(<QueryError query={{ ...failed, refetch }} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Could not reach the store.');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(refetch).toHaveBeenCalledOnce();
  });

  it('shows that a retry is running and blocks a second one', () => {
    render(<QueryError query={{ ...failed, isFetching: true, refetch: vi.fn() }} />);
    expect(screen.getByRole('button', { name: 'Trying again…' })).toBeDisabled();
  });
});
