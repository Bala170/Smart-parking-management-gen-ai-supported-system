import React, { useState } from 'react';
import { Search, ShieldCheck, Ban } from 'lucide-react';
import { api } from '../../services/apiClient';
import { usePolling } from '../../hooks/usePolling';
import { StatusBadge } from '../../components/common/StatusBadge';
import { ErrorBanner } from '../../components/parking/SessionPicker';
import { PageHeader, DataTable, Kpi, card, inputCls, btn } from '../../components/admin/AdminUi';
import { useNotifications } from '../../context/NotificationContext';

export const AdminVehicles = () => {
  const { data, error, reload } = usePolling(() => api.getAdminVehicles(), 20000);
  const { showToast } = useNotifications();
  const [search, setSearch] = useState('');
  const [rfidFilter, setRfidFilter] = useState('');
  const [msg, setMsg] = useState('');

  const update = async (v, changes, label) => {
    setMsg('');
    try {
      await api.updateAdminVehicle(v.id, changes);
      showToast(`${v.vehicle_number}: ${label}`, 'success');
      reload();
    } catch (err) {
      setMsg(err.message);
    }
  };

  const reassign = (v) => {
    const tag = window.prompt(`New RFID tag for ${v.vehicle_number}`, v.rfid_tag || '');
    if (tag && tag.trim()) update(v, { rfid_tag: tag.trim(), rfid_status: 'Pending Verification' }, 'tag reassigned');
  };

  const q = search.trim().toLowerCase();
  const rows = (data || []).filter((v) =>
    (!q || [v.vehicle_number, v.owner_name, v.rfid_tag, v.model].some((x) => x?.toLowerCase().includes(q))) &&
    (!rfidFilter || v.rfid_status === rfidFilter));

  return (
    <div className="space-y-6">
      <PageHeader title="Vehicles & RFID tags" subtitle="Verify a tag after checking the physical sticker and RC book. Only Active tags open the gates." />
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Kpi label="Registered" value={(data || []).length} />
        <Kpi label="Parked now" value={(data || []).filter((v) => v.parking_status === 'Parked').length} tone="blue" />
        <Kpi label="Awaiting verification" value={(data || []).filter((v) => v.rfid_status === 'Pending Verification').length} tone="amber" />
        <Kpi label="Inactive tags" value={(data || []).filter((v) => v.rfid_status === 'Inactive').length} tone="red" />
      </div>
      <ErrorBanner error={error} onRetry={reload} />
      {msg && <div role="alert" className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl">{msg}</div>}
      <div className={card}>
        <div className="flex flex-col sm:flex-row gap-3 mb-4">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search plate, owner, tag" aria-label="Search vehicles" className={`${inputCls} w-full pl-9`} />
          </div>
          <select value={rfidFilter} onChange={(e) => setRfidFilter(e.target.value)} aria-label="RFID status" className={inputCls}>
            <option value="">All tag states</option><option>Active</option><option>Pending Verification</option><option>Inactive</option>
          </select>
        </div>
        <DataTable rows={data ? rows : null} empty="No vehicles match." columns={[
          { key: 'vehicle_number', label: 'Vehicle', render: (v) => <><span className="font-mono font-bold">{v.vehicle_number}</span><br /><span className="text-slate-400">{v.model} · {v.type}</span></> },
          { key: 'owner', label: 'Owner', render: (v) => <>{v.owner_name}<br /><span className="text-slate-400">{v.owner_phone}</span></> },
          { key: 'rfid_tag', label: 'RFID tag', render: (v) => <span className="font-mono">{v.rfid_tag || '—'}</span> },
          { key: 'rfid_status', label: 'Tag status', render: (v) => <StatusBadge status={v.rfid_status} /> },
          { key: 'parking', label: 'Parking', render: (v) => <>{<StatusBadge status={v.parking_status} showDot={false} />} {v.slot_code && <span className="text-slate-500">{v.slot_code}</span>}</> },
          {
            key: 'act', label: '', className: 'text-right whitespace-nowrap', render: (v) => (
              <div className="flex gap-1.5 justify-end">
                {v.rfid_status !== 'Active' && <button onClick={() => update(v, { rfid_status: 'Active' }, 'tag verified')} className={`${btn.success} flex items-center gap-1`}><ShieldCheck className="w-3.5 h-3.5" /> Verify</button>}
                {v.rfid_status === 'Active' && <button onClick={() => window.confirm(`Deactivate ${v.rfid_tag}? It will stop opening gates.`) && update(v, { rfid_status: 'Inactive' }, 'tag deactivated')} className={`${btn.danger} flex items-center gap-1`}><Ban className="w-3.5 h-3.5" /> Deactivate</button>}
                <button onClick={() => reassign(v)} className={btn.ghost}>Reassign tag</button>
              </div>
            ),
          },
        ]} />
      </div>
    </div>
  );
};
