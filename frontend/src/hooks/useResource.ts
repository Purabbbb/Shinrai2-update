import { useCallback, useEffect, useState } from 'react';
import { api } from '../services/api';

export function useResource<T>(path: string, { pollMs = 0 }: { pollMs?: number } = {}) {
  const [saved, setSaved] = useState<{ path: string; value: T } | null>(null);
  const [error, setError] = useState('');
  const [fetching, setFetching] = useState(true);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(value => value + 1), []);
  useEffect(() => {
    let active = true; let pending = false;
    async function fetchData() {
      if (pending) return;
      pending = true; setFetching(true);
      try { const value = await api<T>(path); if (active) { setSaved({ path, value }); setUpdatedAt(new Date()); setError(''); } }
      catch (failure) { if (active) setError((failure as Error).message); }
      finally { pending = false; if (active) setFetching(false); }
    }
    setError(''); void fetchData();
    const visibleRefresh = () => { if (document.visibilityState === 'visible') void fetchData(); };
    window.addEventListener('shinrai:data-changed', visibleRefresh);
    const timer = pollMs ? window.setInterval(visibleRefresh, pollMs) : undefined;
    if (pollMs) { document.addEventListener('visibilitychange', visibleRefresh); window.addEventListener('focus', visibleRefresh); }
    return () => { active = false; window.removeEventListener('shinrai:data-changed', visibleRefresh); window.clearInterval(timer); document.removeEventListener('visibilitychange', visibleRefresh); window.removeEventListener('focus', visibleRefresh); };
  }, [path, revision, pollMs]);
  const data = saved?.path === path ? saved.value : null;
  return { data, error, loading: !data && fetching, fetching, updatedAt, refresh };
}
