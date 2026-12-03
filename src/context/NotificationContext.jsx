import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api } from '../services/apiClient';
import { useAuth } from './AuthContext';

const NotificationContext = createContext(null);

const toUi = (n) => ({
  id: n.id,
  title: n.title,
  message: n.message,
  category: n.category,
  severity: n.severity,
  read: n.read,
  createdAt: n.created_at,
});

export const NotificationProvider = ({ children }) => {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [toast, setToast] = useState(null);
  const lastSeenId = useRef(null);
  const toastTimer = useRef(null);

  const showToast = useCallback((message, type = 'info') => {
    clearTimeout(toastTimer.current);
    setToast({ message, type, id: Date.now() });
    toastTimer.current = setTimeout(() => setToast(null), 4500);
  }, []);

  const refresh = useCallback(async () => {
    if (!user || user.role !== 'user') return;
    try {
      const list = (await api.getNotifications()).map(toUi);
      // Toast newly arrived server notifications (e.g. a gate event) after the first load.
      if (lastSeenId.current !== null) {
        const fresh = list.filter((n) => n.id > lastSeenId.current && !n.read);
        if (fresh.length) showToast(fresh[0].title, fresh[0].severity === 'security' ? 'warning' : fresh[0].severity);
      }
      lastSeenId.current = list.length ? list[0].id : 0;
      setNotifications(list);
    } catch {
      /* transient errors are ignored; next poll retries */
    }
  }, [user, showToast]);

  useEffect(() => {
    lastSeenId.current = null;
    setNotifications([]);
    if (!user || user.role !== 'user') return undefined;
    refresh();
    const id = setInterval(() => document.visibilityState === 'visible' && refresh(), 15000);
    return () => clearInterval(id);
  }, [user, refresh]);

  const markAsRead = async (id) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    await api.markNotificationRead(id).catch(() => refresh());
  };

  const markAllAsRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    await api.markAllNotificationsRead().catch(() => refresh());
  };

  // Pages call this after an action: show a toast and pull the server-side notification.
  const addNotification = (notif) => {
    showToast(notif.title, notif.severity || 'info');
    setTimeout(refresh, 500);
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <NotificationContext.Provider
      value={{ notifications, unreadCount, markAsRead, markAllAsRead, showToast, addNotification, refresh, toast }}
    >
      {children}
      {toast && (
        <div role="status" className="fixed bottom-6 right-6 z-50 flex items-center gap-3 px-4 py-3 bg-slate-900 text-white rounded-lg shadow-xl border border-slate-700 animate-slide-up text-sm max-w-md">
          <div className={`w-2.5 h-2.5 rounded-full ${toast.type === 'error' ? 'bg-red-500' : toast.type === 'warning' ? 'bg-amber-500' : toast.type === 'success' ? 'bg-emerald-500' : 'bg-blue-500'}`} />
          <span className="flex-1 font-medium">{toast.message}</span>
          <button onClick={() => setToast(null)} className="text-slate-400 hover:text-white text-xs ml-2 cursor-pointer" aria-label="Dismiss">✕</button>
        </div>
      )}
    </NotificationContext.Provider>
  );
};

export const useNotifications = () => {
  const context = useContext(NotificationContext);
  if (!context) throw new Error('useNotifications must be used within NotificationProvider');
  return context;
};
