import { Link } from 'react-router';
import { buttonClass } from '../components/ui/buttonClass.js';
import { StoreMark } from '../components/StoreMark.jsx';

export function NotFoundPage() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-12 text-center">
      <StoreMark size={72} className="-rotate-6" />
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Page not found</h1>
      <p className="text-slate-600">The page you are looking for does not exist.</p>
      <Link to="/" className={buttonClass()}>
        Back to home
      </Link>
    </div>
  );
}
