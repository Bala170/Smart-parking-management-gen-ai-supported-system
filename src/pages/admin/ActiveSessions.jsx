import React, { useState } from 'react';
import { Search, Banknote, LogOut } from 'lucide-react';
import { api } from '../../services/apiClient';
import { usePolling } from '../../hooks/usePolling';
import { StatusBadge } from '../../components/common/StatusBadge';
import { ErrorBanner } from '../../components/parking/SessionPicker';
import { PageHeader, DataTable, Kpi, card, inputCls, btn } from '../../components/admin/AdminUi';
import { useNotifications } from '../../context/NotificationContext';
import { inr, fmtDateTime, fmtDuration } from '../../utils/format';

export const ActiveSessions = () => {
  const { data, error, reload } = usePolling(() => api.getAdminActiveSessions(), 10000);
  const { showToast } = useNotifications();
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [msg, setMsg] = useState('');

  const cash = async (s) => {
    if (!window.confirm(`Record cash payment of ${inr(s.amount_due)} for ${s.vehicle_number}?`)) return;
    setBusyId(s.id);
    setMsg('');
    try {
      const p = await api.recordCashPayment(s.id);
      showToast(`Cash ${inr(p.amount)} recorded (${p.receipt_no})`, 'success');
      reload();
    } catch (err) {
      setMsg(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const release = async (s) => {
    if (!window.confirm(`Open the exit gate for ${s.vehicle_number} using its RFID tag ${s.rfid_tag}?`)) return;
    setBusyId(s.id);
    setMsg('');
    try {
      const r = await api.gateExit({ method: 'RFID', rfid_tag: s.rfid_tag, gate: 'Operator console' });
      if (r.granted) showToast(`Gate opened for ${s.vehicle_number}`, 'success');
      else setMsg(`Gate held: ${r.reason}`);
      reload();
    } catch (err) {
      setMsg(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const q = search.trim().toLowerCase();
  const rows = (data || []).filter((s) => !q || [s.vehicle_number, s.session_code, s.slot_code, s.owner_name].some((v) => v?.toLowerCase().includes(q)));
  const due = (data || []).reduce((t, s) => t + (s.amount_due || 0), 0);

  return (
    <div className="space-y-6">
      <PageHeader title="Active sessions" subtitle="Every vehicle currently inside, with live fees. Refreshes every 10 seconds." />
      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
        <Kpi label="Vehicles inside" value={(data || []).length} tone="blue" />
        <Kpi label="Outstanding fees" value={inr(due)} tone="amber" />
        <Kpi label="Unpaid sessions" value={(data || []).filter((s) => s.amount_due > 0).length} />
      </div>
      <ErrorBanner error={error} onRetry={reload} />
      {msg && <div role="alert" className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl">{msg}</div>}
      <div className={card}>
        <div className="relative mb-4 max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search vehicle, session, bay, owner" aria-label="Search sessions" className={`${inputCls} w-full pl-9`} />
        </div>
        <DataTable
          rows={data ? rows : null}
          empty="No vehicles parked."
          columns={[
            { key: 'session_code', label: 'Session', render: (s) => <span className="font-mono font-bold">{s.session_code}</span> },
            { key: 'vehicle', label: 'Vehicle', render: (s) => <><span className="font-mono font-bold">{s.vehicle_number}</span><br /><span className="text-slate-400">{s.vehicle_model} · {s.vehicle_type}</span></> },
            { key: 'owner', label: 'Owner', render: (s) => <>{s.owner_name}<br /><span className="text-slate-400">{s.owner_phone}</span></> },
            { key: 'slot_code', label: 'Bay' },
            { key: 'entry', label: 'Entry', render: (s) => <>{fmtDateTime(s.entry_time)}<br /><span className="text-slate-400">{s.entry_gate}</span></> },
            { key: 'dur', label: 'Duration', render: (s) => fmtDuration(s.duration_minutes) },
            { key: 'fee', label: 'Fee / due', className: 'text-right', render: (s) => <>{inr(s.current_fee)}<br /><strong className={s.amount_due > 0 ? 'text-amber-700' : 'text-emerald-700'}>{inr(s.amount_due)} due</strong></> },
            { key: 'pay', label: 'Payment', render: (s) => <StatusBadge status={s.payment_status} /> },
            {
              key: 'act', label: '', className: 'text-right whitespace-nowrap', render: (s) => (
                <div className="flex gap-1.5 justify-end">
                  {s.amount_due > 0 && <button disabled={busyId === s.id} onClick={() => cash(s)} className={`${btn.success} flex items-center gap-1`}><Banknote className="w-3.5 h-3.5" /> Cash</button>}
                  {s.amount_due === 0 && s.rfid_status === 'Active' && <button disabled={busyId === s.id} onClick={() => release(s)} className={`${btn.ghost} flex items-center gap-1`}><LogOut className="w-3.5 h-3.5" /> Release</button>}
                </div>
              ),
            },
          ]}
        />
      </div>
    </div>
  );
};
