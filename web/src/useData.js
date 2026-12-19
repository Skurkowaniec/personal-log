import { useCallback, useEffect, useState } from 'react';
// Loads data and reloads when anything is saved anywhere in the app.
export function useData(loader, deps) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const load = useCallback(() => loader().then(d => { setData(d); setError(null); }).catch(setError), deps);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { window.addEventListener('pl-changed', load); return () => window.removeEventListener('pl-changed', load); }, [load]);
  return { data, error, reload: load };
}
export const changed = () => window.dispatchEvent(new Event('pl-changed'));
