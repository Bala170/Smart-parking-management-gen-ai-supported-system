import React, { useState } from 'react';
import { Search, FileSpreadsheet } from 'lucide-react';
import { api } from '../../services/apiClient';
import { usePolling } from '../../hooks/usePolling';
import { StatusBadge } from '../../components/common/StatusBadge';
import { ErrorBanner } from '../../components/parking/SessionPicker';
import { PageHeader, DataTable, card, inputCls, btn } from '../../components/admin/AdminUi';
import { fmtDateTime, downloadCsv } from '../../utils/format';

const PAGE = 50;

export const AuditLogs = () => {
  const [filters, setFilters] = useState({ search: '', status: '', event: '', start_date: '', end_date: '' });
  const [applied, setApplied] = useState(filters);
  const [page, setPage] = useState(0);
  const params = {
    ...Object.fromEntries(Object.entries(applied).filter(([, v]) => v)),
    limit: PAGE + 1,
    offset: page * PAGE,
  };
  const { data, error, reload } = usePolling(() => api.getAuditLogs(params), 15000, [JSON.stringify(applied), page]);
  const set = (k) => (e) => setFilters({ ...filters, [k]: e.target.value });
  const rows = data ? data.slice(0, PAGE) : null;
  const hasNext = data && data.length > PAGE;

  const apply = (e) => {
    e.preventDefault();
    setPage(0);
    setApplied(filters);
  };

  const exportCsv = () => downloadCsv(`audit_${new Date().toISOString().slice(0, 10)}.csv`,
    ['Time', 'Event', 'Action', 'Status', 'User', 'Vehicle', 'Gate', 'IP', 'Details'],
    (rows || []).map((a) => [a.timestamp, a.event, a.action, a.status, a.user_name, a.vehicle_number, a.gate_node, a.ip_address, a.details]));

  return (
    <div className="space-y-6">
      <PageHeader title="Audit log" subtitle="Append-only record of every gate decision, credential, payment and admin change.">
        <button onClick={exportCsv} disabled={!rows?.length} className={`${btn.dark} flex items-center gap-1.5`}><FileSpreadsheet className="w-4 h-4" /> Export page</button>
      </PageHeader>
      <form onSubmit={apply} className={`${card} grid grid-cols-1 md:grid-cols-6 gap-3 items-end`}>
        <div className="relative md:col-span-2">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input value={filters.search} onChange={set('search')} placeholder="Search details, event, gate" aria-label="Search audit log" className={`${inputCls} w-full pl-9`} />
        </div>
        <select value={filters.status} onChange={set('status')} aria-label="Status" className={inputCls}>
          <option value="">All statuses</option><option>SUCCESS</option><option>FAILED</option><option>REJECTED</option>
        </select>
        <input type="date" value={filters.start_date} onChange={set('start_date')} aria-label="From date" className={inputCls} />
        <input type="date" value={filters.end_date} onChange={set('end_date')} aria-label="To date" className={inputCls} />
        <button type="submit" className={btn.primary}>Apply</button>
      </form>
      <ErrorBanner error={error} onRetry={reload} />
      <div className={card}>
        <DataTable rows={rows} empty="No events match." columns={[
          { key: 'timestamp', label: 'Time', render: (a) => <span className="whitespace-nowrap">{fmtDateTime(a.timestamp)}</span> },
          { key: 'event', label: 'Event', render: (a) => <><span className="font-mono font-bold">{a.event}</span><br /><span className="text-slate-400">{a.action}</span></> },
          { key: 'status', label: 'Status', render: (a) => <StatusBadge status={a.status} /> },
          { key: 'who', label: 'User / vehicle', render: (a) => <>{a.user_name || '—'}<br /><span className="font-mono text-slate-400">{a.vehicle_number || ''}</span></> },
          { key: 'gate_node', label: 'Gate / IP', render: (a) => <>{a.gate_node || '—'}<br /><span className="font-mono text-slate-400">{a.ip_address || ''}</span></> },
          { key: 'details', label: 'Details', render: (a) => <span className="text-slate-600 break-words">{a.details}</span> },
        ]} />
        <div className="flex items-center justify-between mt-4 text-xs">
          <button disabled={page === 0} onClick={() => setPage(page - 1)} className={btn.ghost}>← Newer</button>
          <span className="text-slate-500">Page {page + 1}</span>
          <button disabled={!hasNext} onClick={() => setPage(page + 1)} className={btn.ghost}>Older →</button>
        </div>
      </div>
    </div>
  );
};
