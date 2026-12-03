import React from 'react';
import { Link } from 'react-router-dom';
import { Activity, Car, Users, ParkingSquare, IndianRupee, UserCheck, KeyRound, ShieldAlert, Camera, Clock } from 'lucide-react';
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid, BarChart, Bar, PieChart, Pie, Cell, Legend,
} from 'recharts';
import { api } from '../../services/apiClient';
import { usePolling } from '../../hooks/usePolling';
import { ParkingSlotGrid } from '../../components/parking/ParkingSlotGrid';
import { PageSkeleton } from '../../components/common/PageSkeleton';
import { ErrorBanner } from '../../components/parking/SessionPicker';
import { PageHeader, Kpi, card, btn } from '../../components/admin/AdminUi';
import { inr, fmtTime, methodLabel } from '../../utils/format';

const PIE_COLORS = ['#2563eb', '#059669', '#d97706', '#7c3aed', '#64748b'];

export const AdminDashboard = () => {
  const { data, error, reload } = usePolling(async () => {
    const [kpis, occupancy, revenue, retrieval, slots] = await Promise.all([
      api.getAdminStats(), api.getOccupancyTrend(12), api.getRevenueTrend(7), api.getRetrievalStats(), api.getSlots(),
    ]);
    return { kpis, occupancy, revenue, retrieval, slots };
  }, 10000);

  if (!data) return error ? <ErrorBanner error={error} onRetry={reload} /> : <PageSkeleton label="Loading operations dashboard" />;
  const { kpis: k, occupancy, revenue, retrieval, slots } = data;
  const occPct = k.total_slots ? Math.round((k.occupied_slots / k.total_slots) * 100) : 0;

  return (
    <div className="space-y-6">
      <PageHeader title="Operations dashboard" subtitle="Live figures from the parking database. Refreshes every 10 seconds.">
        <Link to="/admin/retrievals" className={`${btn.primary} flex items-center gap-1.5`}><Activity className="w-4 h-4" /> Gate console</Link>
        <Link to="/admin/audit-logs" className={btn.ghost}>Audit log</Link>
      </PageHeader>
      <ErrorBanner error={error} onRetry={reload} />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Kpi label="Occupancy" value={`${occPct}%`} sub={`${k.occupied_slots}/${k.total_slots} bays · ${k.available_slots} free`} tone="blue" icon={ParkingSquare} />
        <Kpi label="Active sessions" value={k.active_parking_sessions} sub={`${k.pending_retrievals} exits held`} icon={Clock} />
        <Kpi label="Revenue today" value={inr(k.today_revenue)} tone="green" icon={IndianRupee} />
        <Kpi label="Security alerts (24h)" value={k.security_alerts_active} tone={k.security_alerts_active ? 'red' : 'slate'} icon={ShieldAlert} />
        <Kpi label="Registered vehicles" value={k.total_vehicles_registered} sub={`${k.total_users} user accounts`} icon={Car} />
        <Kpi label="Active delegations" value={k.active_delegations} icon={UserCheck} />
        <Kpi label="Recoveries today" value={k.recovery_requests_today} icon={KeyRound} />
        <Kpi label="Cameras online" value={`${k.online_cameras}/${k.total_cameras}`} sub={`${k.reserved_slots} reserved · ${k.maintenance_slots} maintenance`} icon={Camera} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className={`${card} lg:col-span-2`}>
          <h2 className="text-sm font-bold text-slate-900 mb-4">Occupancy, last 12 hours</h2>
          <div className="h-64">
            <ResponsiveContainer>
              <AreaChart data={occupancy.map((p) => ({ ...p, label: fmtTime(p.time) }))}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Area type="monotone" dataKey="occupied" name="Occupied" stroke="#2563eb" fill="#2563eb33" />
                <Area type="monotone" dataKey="available" name="Free" stroke="#059669" fill="#05966922" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className={card}>
          <h2 className="text-sm font-bold text-slate-900 mb-4">Exit methods (completed)</h2>
          <div className="h-64">
            {retrieval.length === 0 ? <p className="text-xs text-slate-500">No completed sessions yet.</p> : (
              <ResponsiveContainer>
                <PieChart>
                  <Pie data={retrieval.map((r) => ({ name: methodLabel(r.method), value: r.count }))} dataKey="value" nameKey="name" innerRadius={50} outerRadius={80}>
                    {retrieval.map((r, i) => <Cell key={r.method} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                  </Pie>
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      <div className={card}>
        <h2 className="text-sm font-bold text-slate-900 mb-4">Revenue, last 7 days</h2>
        <div className="h-56">
          <ResponsiveContainer>
            <BarChart data={revenue}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="date" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip formatter={(v) => inr(v)} />
              <Bar dataKey="revenue" name="Revenue" fill="#059669" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className={card}>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-bold text-slate-900">Live bay map</h2>
          <Link to="/admin/parking-slots" className="text-xs text-blue-600 font-bold">Manage bays →</Link>
        </div>
        <ParkingSlotGrid slots={slots} showInteractive={false} />
      </div>
    </div>
  );
};
