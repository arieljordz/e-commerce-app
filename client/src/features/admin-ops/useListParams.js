import { useSearchParams } from 'react-router';

/**
 * List filters kept in the URL (shareable, survive reloads). `allowed` maps each
 * filter to its permitted values (array) or `true` for free text. `page` is always
 * a positive integer; changing any filter resets it to 1.
 */
export function useListParams(allowed) {
  const [params, setParams] = useSearchParams();
  const values = {};
  for (const [key, rule] of Object.entries(allowed)) {
    const raw = params.get(key) ?? '';
    values[key] = rule === true ? raw : rule.includes(raw) ? raw : '';
  }
  values.page = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1);

  function update(changes) {
    const next = { ...values, ...('page' in changes ? {} : { page: 1 }), ...changes };
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(next)) {
      if (value && !(key === 'page' && value === 1)) search.set(key, String(value));
    }
    setParams(search);
  }

  return [values, update];
}
