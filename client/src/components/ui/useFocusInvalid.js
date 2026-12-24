import { useEffect, useRef } from 'react';

/**
 * Returns a ref for a <form>. When its errors change, focus moves to the first field marked
 * invalid, so keyboard users land on it and screen readers read its message. Pass values
 * that keep their identity between renders (state, or a mutation's `error`).
 */
export function useFocusInvalid(errors, moreErrors) {
  const formRef = useRef(null);
  useEffect(() => {
    formRef.current?.querySelector('[aria-invalid="true"]')?.focus();
  }, [errors, moreErrors]);
  return formRef;
}
