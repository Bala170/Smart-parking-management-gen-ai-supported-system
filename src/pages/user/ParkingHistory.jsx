import React, { useMemo, useState } from 'react';
import { Search, FileSpreadsheet } from 'lucide-react';
import { api } from '../../services/apiClient';
import { usePolling } from '../../hooks/usePolling';
import { StatusBadge } from '../../components/common/StatusBadge';
import { ErrorBanner } from '../../components/parking/SessionPicker';
import { PageSkeleton } from '../../components/common/PageSkeleton';
import { useNotifications } from '../../context/NotificationContext';
import { inr, fmtDateTime, fmtDuration, methodLabel, METHOD_LABELS, downloadCsv } from '../../utils/format';

const card = 'bg-white rounded-3xl border border-slate-200/90 p-6 sm:p-7 shadow-[0_2px_12px_-3px_rgba(15,23,42,0.04)]';
const input = 'text-xs px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-1 focus:ring-blue-600 outline-none';

export const ParkingHistory = () => {
  const { data, error, loading, reload } = usePolling(() => api.getMySessions(), 60000);
  const { showToast } = useNotifications();
  const [search, setSearch] = useState('');
  const [method, setMethod] = useState('');
  const [status, setStatus] = useState('');

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data || []).filter((s) =>
      (!q || [s.session_code, s.vehicle_number, s.slot_code].some((v) => v?.toLowerCase().includes(q))) &&
      (!method || s.retrieval_method === method) &&
      (!status || s.status === status));
  }, [data, search, method, status]);

  const exportCsv = () => {
    downloadCsv(`parking_history_${new Date().toISOString().slice(0, 10)}.csv`,
      ['Session', 'Vehicle', 'Bay', 'Entry', 'Exit', 'Duration (min)', 'Fee (INR)', 'Paid (INR)', 'Retrieval', 'Status', 'Payment'],
      rows.map((s) => [s.session_code, s.vehicle_number, s.slot_code, s.entry_time, s.exit_time || '', s.duration_minutes,
        s.current_fee, s.amount_paid, methodLabel(s.retrieval_method), s.status, s.payment_status]));
    showToast(`Exported ${rows.length} sessions`, 'success');
  };

  if (loading && !data) return <PageSkeleton label="Loading history" />;

  const completed = (data || []).filter((s) => s.status === 'COMPLETED');
  const spent = (data || []).reduce((t, s) => t + (s.amount_paid || 0), 0);

  return (
    <div className="space-y-6">
      <div className={`${card} flex flex-col sm:flex-row sm:items-center justify-between gap-4`}>
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">Parking history</h1>
          <p className="text-xs text-slate-500 mt-0.5">{completed.length} completed sessions · {inr(spent)} paid in total</p>
        </div>
        <button onClick={exportCsv} disabled={!rows.length} className="py-2.5 px-4 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white rounded-2xl text-xs font-bold flex items-center gap-2">
          <FileSpreadsheet className="w-4 h-4" /> Export CSV
        </button>
      </div>

      <ErrorBanner error={error} onRetry={reload} />

      <div className={card}>
        <div className="flex flex-col sm:flex-row gap-3 mb-5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search session, vehicle or bay" className={`${input} w-full pl-9`} aria-label="Search history" />
          </div>
          <select value={method} onChange={(e) => setMethod(e.target.value)} className={input} aria-label="Retrieval method">
            <option value="">All exit methods</option>
            {Object.entries(METHOD_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <select value={status} onChange={(e) => setStatus(e.target.value)} className={input} aria-label="Status">
            <option value="">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="COMPLETED">Completed</option>
          </select>
        </div>

        {rows.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">No sessions match.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-left text-slate-400 border-b border-slate-100">
                <tr>
                  <th className="py-2 pr-3">Session</th><th className="pr-3">Vehicle</th><th className="pr-3">Bay</th><th className="pr-3">Entry</th>
                  <th className="pr-3">Exit</th><th className="pr-3">Duration</th><th className="pr-3 text-right">Fee</th><th className="pr-3">Exit method</th><th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.id} className="border-b border-slate-50">
                    <td className="py-2.5 pr-3 font-mono font-bold">{s.session_code}</td>
                    <td className="pr-3 font-mono">{s.vehicle_number}</td>
                    <td className="pr-3">{s.slot_code}</td>
                    <td className="pr-3">{fmtDateTime(s.entry_time)}</td>
                    <td className="pr-3">{s.exit_time ? fmtDateTime(s.exit_time) : '—'}</td>
                    <td className="pr-3">{fmtDuration(s.duration_minutes)}</td>
                    <td className="pr-3 text-right font-bold">{inr(s.current_fee)}</td>
                    <td className="pr-3">{s.retrieval_method ? methodLabel(s.retrieval_method) : '—'}</td>
                    <td className="space-x-1 whitespace-nowrap"><StatusBadge status={s.status} /> <StatusBadge status={s.payment_status} showDot={false} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
