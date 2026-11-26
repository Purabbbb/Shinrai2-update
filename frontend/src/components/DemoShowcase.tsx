import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Database } from 'lucide-react';
import { useResource } from '../hooks/useResource';
import { api } from '../services/api';
export function DemoShowcase() {
  const resource = useResource<{ enabled: boolean; total: number; target: number }>('/admin/demo'); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  if (!resource.data?.enabled) return null;
  return <div className="demo-banner"><Database size={23} /><div><strong>{resource.data.total >= 30 ? 'Your demonstration dataset is ready.' : 'Bring the complete workflow to life.'}</strong><p>{resource.data.total} of 30 synthetic reports loaded, with illustrated evidence, linked reports and varied stages. Existing reports are preserved.</p>{error && <p className="work-error" role="alert">{error}</p>}</div>{resource.data.total < 30 ? <button className="btn btn-secondary btn-small" disabled={busy} onClick={() => { setBusy(true); setError(''); void api('/admin/demo', { method: 'POST', body: '{}', timeoutMs: 120000 }).then(() => { resource.refresh(); window.dispatchEvent(new Event('shinrai:demo-loaded')); }).catch(failure => setError((failure as Error).message)).finally(() => setBusy(false)); }}>{busy ? 'Loading demo records…' : 'Load demo dataset'}</button> : <Link className="btn btn-secondary btn-small" to="/admin/map?demo=true">Explore demo map</Link>}</div>;
}
