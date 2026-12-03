import React, { useState } from 'react';
import { api } from '../../services/apiClient';
import { usePolling } from '../../hooks/usePolling';
import { StatusBadge } from '../../components/common/StatusBadge';
import { ErrorBanner } from '../../components/parking/SessionPicker';
import { PageHeader, DataTable, Kpi, card, inputCls, btn } from '../../components/admin/AdminUi';
import { useNotifications } from '../../context/NotificationContext';
import { fmtDateTime } from '../../utils/format';

export const DelegationManagement = () => {
  const { data, error, reload } = usePolling(() => api.getAdminDelegations(), 15000);
  const { showToast } = useNotifications();
  const [status, setStatus] = useState('');
  const [msg, setMsg] = useState('');

  const revoke = async (d) => {
    if (!window.confirm(`Revoke pass ${d.delegation_code} issued to ${d.delegatee_name}?`)) return;
    setMsg('');
    try {
      await api.adminRevokeDelegation(d.id);
      showToast(`Pass ${d.delegation_code} revoked`, 'success');
      reload();
    } catch (err) {
      setMsg(err.message);
    }
  };

  const count = (s) => (data || []).filter((d) => d.status === s).length;
  const rows = (data || []).filter((d) => !status || d.status === status);

  return (
    <div className="space-y-6">
      <PageHeader title="Delegated pickups" subtitle="Time-limited passes issued by owners. A pass locks after 5 wrong OTP attempts at the gate." />
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Kpi label="Active" value={count('ACTIVE')} tone="green" />
        <Kpi label="Used" value={count('COMPLETED')} />
        <Kpi label="Locked" value={count('LOCKED')} tone="red" />
        <Kpi label="Revoked / expired" value={count('REVOKED') + count('EXPIRED')} tone="amber" />
      </div>
      <ErrorBanner error={error} onRetry={reload} />
      {msg && <div role="alert" className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl">{msg}</div>}
      <div className={card}>
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status filter" className={`${inputCls} mb-4`}>
          <option value="">All statuses</option>
          {['ACTIVE', 'COMPLETED', 'LOCKED', 'REVOKED', 'EXPIRED'].map((s) => <option key={s}>{s}</option>)}
        </select>
        <DataTable rows={data ? rows : null} empty="No delegations." columns={[
          { key: 'delegation_code', label: 'Pass', render: (d) => <span className="font-mono font-bold">{d.delegation_code}</span> },
          { key: 'vehicle', label: 'Vehicle', render: (d) => <><span className="font-mono">{d.vehicle_number}</span><br /><span className="text-slate-400">{d.session_code} · {d.slot_code}</span></> },
          { key: 'owner', label: 'Owner', render: (d) => <>{d.owner_name}<br /><span className="text-slate-400">{d.owner_phone}</span></> },
          { key: 'delegate', label: 'Delegate', render: (d) => <>{d.delegatee_name} ({d.relation})<br /><span className="text-slate-400">{d.delegatee_phone}</span></> },
          { key: 'window', label: 'Valid', render: (d) => <>{fmtDateTime(d.valid_from)}<br />→ {fmtDateTime(d.valid_until)}</> },
          { key: 'failed_attempts', label: 'Bad OTPs', render: (d) => <span className={d.failed_attempts ? 'text-red-600 font-bold' : ''}>{d.failed_attempts}</span> },
          { key: 'status', label: 'Status', render: (d) => <StatusBadge status={d.status} /> },
          { key: 'act', label: '', className: 'text-right', render: (d) => d.status === 'ACTIVE' && <button onClick={() => revoke(d)} className={btn.danger}>Revoke</button> },
        ]} />
      </div>
    </div>
  );
};
