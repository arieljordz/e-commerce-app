import { useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { ICON_MD, SearchIcon } from '../../components/ui/icons.js';

/** Header product search; submits to /products?q=… */
export function SearchForm({ className = '' }) {
  const location = useLocation();
  const [params] = useSearchParams();
  const currentQuery = location.pathname === '/products' ? (params.get('q') ?? '') : '';
  // Remounting on a new query keeps the box in sync with the URL.
  return <SearchBox key={currentQuery} initialText={currentQuery} className={className} />;
}

function SearchBox({ initialText, className }) {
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
      className={`relative ${className}`}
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
        className="min-h-11 w-full min-w-0 rounded-full border border-slate-300 bg-slate-50 pr-12 pl-4 text-sm transition-colors placeholder:text-slate-500 hover:border-slate-400 focus:bg-white"
      />
      <button
        type="submit"
        title="Search"
        className="absolute inset-y-0 right-0 inline-flex w-11 items-center justify-center rounded-full text-slate-600 hover:text-forest"
      >
        <SearchIcon size={ICON_MD} />
        <span className="sr-only">Search</span>
      </button>
    </form>
  );
}
