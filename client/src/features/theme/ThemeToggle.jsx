import { setThemePreference, useThemePreference } from './theme.js';
import { DarkIcon, ICON_SM, LightIcon, SystemIcon } from '../../components/ui/icons.js';

const ICONS = { light: LightIcon, dark: DarkIcon, system: SystemIcon };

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
        const Icon = ICONS[value];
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
            <Icon size={ICON_SM} />
            <span className="sr-only">{label}</span>
          </button>
        );
      })}
    </div>
  );
}
