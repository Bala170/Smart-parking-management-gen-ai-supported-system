import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldAlert, ShieldX, Activity, ListChecks } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { api } from '../../services/apiClient';
import { usePolling } from '../../hooks/usePolling';
import { StatusBadge } from '../../components/common/StatusBadge';
import { ErrorBanner } from '../../components/parking/SessionPicker';
import { PageHeader, DataTable, Kpi, card, btn } from '../../components/admin/AdminUi';
import { fmtDateTime } from '../../utils/format';

export const SecurityMonitoring = () => {
  const { data, error, reload } = usePolling(async () => {
    const [stats, rejected, failed] = await Promise.all([
      api.getAuditStats(), api.getAuditLogs({ status: 'REJECTED', limit: 50 }), api.getAuditLogs({ status: 'FAILED', limit: 50 }),
    ]);
    const incidents = [...rejected, ...failed].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp)).slice(0, 60);
    return { stats, incidents };
  }, 10000);

  const stats = data?.stats;
  return (
    <div className="space-y-6">
      <PageHeader title="Security monitoring" subtitle="Rejected credentials, failed OTPs, payment holds and replay attempts, refreshed every 10 seconds.">
        <Link to="/admin/audit-logs" className={btn.ghost}>Full audit log</Link>
      </PageHeader>
      <ErrorBanner error={error} onRetry={reload} />
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Kpi label="Rejected (24h)" value={stats?.rejected_24h ?? '—'} tone={stats?.rejected_24h ? 'red' : 'slate'} icon={ShieldX} />
        <Kpi label="Failed (24h)" value={stats?.failed_24h ?? '—'} tone={stats?.failed_24h ? 'amber' : 'slate'} icon={ShieldAlert} />
        <Kpi label="Events (24h)" value={stats?.last_24h ?? '—'} icon={Activity} />
        <Kpi label="Events (all time)" value={stats?.total_events ?? '—'} icon={ListChecks} />
      </div>
      {stats && stats.by_event_24h.length > 0 && (
        <div className={card}>
          <h2 className="text-sm font-bold text-slate-900 mb-4">Events by type, last 24 hours</h2>
          <div className="h-64">
            <ResponsiveContainer>
              <BarChart data={[...stats.by_event_24h].sort((a, b) => b.count - a.count)} layout="vertical" margin={{ left: 40 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="event" width={170} tick={{ fontSize: 10 }} />
                <Tooltip />
                <Bar dataKey="count" fill="#2563eb" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
      <div className={card}>
        <h2 className="text-sm font-bold text-slate-900 mb-4">Recent incidents</h2>
        <DataTable rows={data ? data.incidents : null} empty="No rejected or failed events. All clear." columns={[
          { key: 'timestamp', label: 'Time', render: (a) => <span className="whitespace-nowrap">{fmtDateTime(a.timestamp)}</span> },
          { key: 'event', label: 'Event', render: (a) => <span className="font-mono font-bold">{a.event}</span> },
          { key: 'status', label: 'Status', render: (a) => <StatusBadge status={a.status} /> },
          { key: 'vehicle_number', label: 'Vehicle', render: (a) => <span className="font-mono">{a.vehicle_number || '—'}</span> },
          { key: 'gate_node', label: 'Gate / IP', render: (a) => <>{a.gate_node || '—'}<br /><span className="font-mono text-slate-400">{a.ip_address}</span></> },
          { key: 'details', label: 'Details', render: (a) => <span className="text-slate-600">{a.details}</span> },
        ]} rowKey="id" />
      </div>
    </div>
  );
};
