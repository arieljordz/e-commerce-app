import { setThemePreference, useThemePreference } from './theme.js';

const icon = {
  light: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </>
  ),
  dark: <path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5Z" />,
  system: (
    <>
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M8 20h8M12 16v4" />
    </>
  ),
};

const OPTIONS = [
  ['light', 'Light'],
  ['dark', 'Dark'],
  ['system', 'Match device'],
];

/** Three-way theme switch. Each button says what it does and shows whether it is on. */
export function ThemeToggle({ className = '' }) {
  const preference = useThemePreference();
  return (
    <div
      role="group"
      aria-label="Colour theme"
      className={`inline-flex rounded-full border border-slate-200 p-0.5 ${className}`}
    >
      {OPTIONS.map(([value, label]) => {
        const on = preference === value;
        return (
          <button
            key={value}
            type="button"
            title={label}
            aria-pressed={on}
            onClick={() => setThemePreference(value)}
            className={`rounded-full p-1.5 ${
              on ? 'bg-pine text-volt' : 'text-slate-500 hover:bg-mint hover:text-forest'
            }`}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="h-4 w-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {icon[value]}
            </svg>
            <span className="sr-only">{label}</span>
          </button>
        );
      })}
    </div>
  );
}
