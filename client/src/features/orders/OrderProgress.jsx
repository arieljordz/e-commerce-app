import { ORDER_STATUS_ICONS, orderStatusLabel } from './orderStatus.js';
import { ICON_SM } from '../../components/ui/icons.js';

const STEPS = ['placed', 'processing', 'packed', 'shipped', 'delivered'];

/** Where an order is on its normal path. Cancelled, returned and unpaid orders have no path. */
export function OrderProgress({ status }) {
  const current = STEPS.indexOf(status);
  if (current < 0) return null;
  return (
    <ol
      aria-label="Order progress"
      className="grid grid-cols-5 rounded-xl border border-slate-200 px-2 py-5 sm:px-6"
    >
      {STEPS.map((step, i) => {
        const Icon = ORDER_STATUS_ICONS[step];
        const done = i <= current;
        return (
          <li
            key={step}
            aria-current={i === current ? 'step' : undefined}
            className="relative flex flex-col items-center gap-2 text-center"
          >
            {i > 0 && (
              <span
                aria-hidden="true"
                className={`absolute top-[1.125rem] right-1/2 h-0.5 w-full ${done ? 'bg-fern' : 'bg-slate-200'}`}
              />
            )}
            <span
              className={`relative z-10 flex h-9 w-9 items-center justify-center rounded-full ${
                done ? 'bg-pine text-volt' : 'bg-slate-100 text-slate-500'
              } ${i === current ? 'ring-2 ring-volt ring-offset-2 ring-offset-white' : ''}`}
            >
              <Icon size={ICON_SM} />
            </span>
            <span
              className={`text-xs leading-tight sm:text-sm ${
                i === current ? 'font-semibold text-forest' : 'text-slate-600'
              }`}
            >
              {orderStatusLabel(step)}
              {done && i !== current && <span className="sr-only"> (done)</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
