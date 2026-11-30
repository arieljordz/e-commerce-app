import { useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';

/** Header product search; submits to /products?q=… */
export function SearchForm() {
  const location = useLocation();
  const [params] = useSearchParams();
  const currentQuery = location.pathname === '/products' ? (params.get('q') ?? '') : '';
  // Remounting on a new query keeps the box in sync with the URL.
  return <SearchBox key={currentQuery} initialText={currentQuery} />;
}

function SearchBox({ initialText }) {
  const navigate = useNavigate();
  const [text, setText] = useState(initialText);

  return (
    <form
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        const q = text.trim().slice(0, 100);
        navigate(q ? `/products?q=${encodeURIComponent(q)}` : '/products');
      }}
      className="order-last flex w-full gap-2 sm:order-none sm:w-auto"
    >
      <label htmlFor="site-search" className="sr-only">
        Search products
      </label>
      <input
        id="site-search"
        type="search"
        value={text}
        maxLength={100}
        onChange={(e) => setText(e.target.value)}
        placeholder="Search products"
        className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm sm:w-56"
      />
      <button
        type="submit"
        className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50"
      >
        Search
      </button>
    </form>
  );
}
