import { useRef, useState, type MouseEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../services/api';
import type { PersonalNotification } from '../types/notifications';

/** One shared read/navigation contract for dashboard panels and both existing inboxes. */
export function useNotificationActions(refresh: () => void, updatedAt: Date | null) {
  const navigate = useNavigate();
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  async function mark(id?: string) {
    if (saving.current) return false;
    saving.current = true; setBusy(true); setError('');
    try {
      await api(id ? `/notifications/${id}/read` : '/notifications/read-all', {
        method: id ? 'PATCH' : 'POST', body: JSON.stringify(id ? {} : { before: updatedAt?.toISOString() || new Date().toISOString() }),
      });
      refresh(); window.dispatchEvent(new Event('shinrai:notifications')); return true;
    } catch (failure) { setError((failure as Error).message); return false; }
    finally { saving.current = false; setBusy(false); }
  }
  async function open(event: MouseEvent<HTMLAnchorElement>, item: PersonalNotification) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) {
      if (!item.readAt) void mark(item.id);
      return;
    }
    event.preventDefault();
    // Do not navigate away from a failed read update or mark unrelated notices read.
    if (!saving.current && (item.readAt || await mark(item.id))) navigate(item.path);
  }
  return { error, busy, mark, open };
}
