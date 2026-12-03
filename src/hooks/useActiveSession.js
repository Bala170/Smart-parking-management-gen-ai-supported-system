import { useEffect, useState } from 'react';
import { api } from '../services/apiClient';
import { usePolling } from './usePolling';

const KEY = 'parkwise_selected_session';

/** The signed-in driver's ACTIVE sessions (one per parked vehicle), refreshed every 15 s. */
export function useActiveSession(intervalMs = 15000) {
  const { data, error, loading, reload } = usePolling(() => api.getActiveSessions(), intervalMs);
  const sessions = data || [];
  const [selectedId, setSelectedId] = useState(() => {
    try {
      return Number(localStorage.getItem(KEY)) || null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    if (!sessions.length) return;
    if (!sessions.some((s) => s.id === selectedId)) setSelectedId(sessions[0].id);
  }, [sessions, selectedId]);

  const select = (id) => {
    setSelectedId(id);
    try {
      localStorage.setItem(KEY, String(id));
    } catch {
      /* ignore */
    }
  };

  const session = sessions.find((s) => s.id === selectedId) || sessions[0] || null;
  return { sessions, session, select, error, loading, reload };
}
