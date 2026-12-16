import { useState } from 'react';

/** Runs a save: `{ saving, error, submit(action) }`. `onSaving(bool)` (optional) tells when one is in flight. */
export function useSubmit(onSaving) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const submit = async (action) => {
    setSaving(true);
    onSaving?.(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(e);
    } finally {
      setSaving(false);
      onSaving?.(false);
    }
  };

  return { saving, error, submit };
}
