import React, { useState } from 'react';
import { Search } from 'lucide-react';
import { api } from '../../services/apiClient';
import { usePolling } from '../../hooks/usePolling';
import { useAuth } from '../../context/AuthContext';
import { StatusBadge } from '../../components/common/StatusBadge';
import { ErrorBanner } from '../../components/parking/SessionPicker';
import { PageHeader, DataTable, Kpi, card, inputCls, btn } from '../../components/admin/AdminUi';
import { useNotifications } from '../../context/NotificationContext';
import { fmtDateTime } from '../../utils/format';

export const AdminUsers = () => {
  const { user: me } = useAuth();
  const { data, error, reload } = usePolling(() => api.getAdminUsers(), 30000);
  const { showToast } = useNotifications();
  const [search, setSearch] = useState('');
  const [msg, setMsg] = useState('');

  const update = async (u, changes, confirmText) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setMsg('');
    try {
      await api.updateAdminUser(u.id, changes);
      showToast(`${u.full_name} updated`, 'success');
      reload();
    } catch (err) {
      setMsg(err.message);
    }
  };

  const q = search.trim().toLowerCase();
  const rows = (data || []).filter((u) => !q || [u.full_name, u.email, u.phone].some((x) => x?.toLowerCase().includes(q)));

  return (
    <div className="space-y-6">
      <PageHeader title="Users" subtitle="Driver and operator accounts. Disabled accounts cannot sign in. New registrations are always drivers." />
      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
        <Kpi label="Drivers" value={(data || []).filter((u) => u.role === 'user').length} />
        <Kpi label="Operators" value={(data || []).filter((u) => u.role === 'admin').length} tone="blue" />
        <Kpi label="Disabled" value={(data || []).filter((u) => !u.is_active).length} tone="red" />
      </div>
      <ErrorBanner error={error} onRetry={reload} />
      {msg && <div role="alert" className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl">{msg}</div>}
      <div className={card}>
        <div className="relative mb-4 max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, email, phone" aria-label="Search users" className={`${inputCls} w-full pl-9`} />
        </div>
        <DataTable rows={data ? rows : null} empty="No users match." columns={[
          { key: 'full_name', label: 'Name', render: (u) => <><strong>{u.full_name}</strong>{u.id === me?.id && <span className="text-blue-600"> (you)</span>}<br /><span className="text-slate-400">{u.email}</span></> },
          { key: 'phone', label: 'Mobile' },
          { key: 'role', label: 'Role', render: (u) => (u.role === 'admin' ? 'Operator' : 'Driver') },
          { key: 'counts', label: 'Vehicles / sessions', render: (u) => `${u.vehicle_count} / ${u.session_count}` },
          { key: 'created_at', label: 'Joined', render: (u) => fmtDateTime(u.created_at) },
          { key: 'is_active', label: 'Status', render: (u) => <StatusBadge status={u.is_active ? 'ACTIVE' : 'REVOKED'} /> },
          {
            key: 'act', label: '', className: 'text-right whitespace-nowrap', render: (u) => u.id === me?.id ? null : (
              <div className="flex gap-1.5 justify-end">
                <button onClick={() => update(u, { is_active: !u.is_active }, u.is_active ? `Disable ${u.full_name}? They will be signed out.` : null)} className={u.is_active ? btn.danger : btn.success}>
                  {u.is_active ? 'Disable' : 'Enable'}
                </button>
                <button onClick={() => update(u, { role: u.role === 'admin' ? 'user' : 'admin' }, `Make ${u.full_name} ${u.role === 'admin' ? 'a driver' : 'an operator with full admin access'}?`)} className={btn.ghost}>
                  {u.role === 'admin' ? 'Make driver' : 'Make operator'}
                </button>
              </div>
            ),
          },
        ]} />
      </div>
    </div>
  );
};
