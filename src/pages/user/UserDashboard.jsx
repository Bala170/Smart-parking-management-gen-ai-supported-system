import React from 'react';
import { Link } from 'react-router-dom';
import {
  Car, Clock, CreditCard, Radio, QrCode, KeyRound, UserCheck, History, ShieldCheck, ChevronRight, CheckCircle2,
  ParkingSquare, Bell,
} from 'lucide-react';
import { StatCard } from '../../components/common/StatCard';
import { StatusBadge } from '../../components/common/StatusBadge';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import { api } from '../../services/apiClient';
import { usePolling } from '../../hooks/usePolling';
import { useActiveSession } from '../../hooks/useActiveSession';
import { ParkingSlotGrid } from '../../components/parking/ParkingSlotGrid';
import { SessionPicker, ErrorBanner } from '../../components/parking/SessionPicker';
import { PageSkeleton } from '../../components/common/PageSkeleton';
import { fmtDateTime, fmtDuration, inr, minutesSince, timeAgo } from '../../utils/format';

const card = 'bg-white rounded-3xl border border-slate-200/90 p-6 sm:p-7 shadow-[0_2px_12px_-3px_rgba(15,23,42,0.04),0_8px_24px_-4px_rgba(15,23,42,0.02)]';

const QuickLink = ({ to, icon: Icon, label, tone }) => (
  <Link
    to={to}
    className={`w-full flex items-center justify-between p-3.5 rounded-2xl border border-slate-200/80 hover:border-${tone}-300 hover:bg-${tone}-50/30 transition-all text-xs font-semibold text-slate-800 group`}
  >
    <div className="flex items-center gap-3">
      <div className={`w-8 h-8 rounded-xl bg-${tone}-50 text-${tone}-600 flex items-center justify-center`}>
        <Icon className="w-4 h-4" />
      </div>
      <span>{label}</span>
    </div>
    <ChevronRight className="w-4 h-4 text-slate-400 group-hover:translate-x-0.5 transition-all" />
  </Link>
);

export const UserDashboard = () => {
  const { user } = useAuth();
  const { notifications } = useNotifications();
  const { sessions, session, select, loading: sessionLoading, error: sessionError, reload } = useActiveSession();
  const { data: slots, error: slotError } = usePolling(() => api.getSlots(), 15000);

  if (sessionLoading && !slots) {
    return <PageSkeleton label="Loading parking availability and session details" />;
  }

  const all = slots || [];
  const stats = {
    total: all.length,
    available: all.filter((s) => s.status === 'AVAILABLE').length,
    occupied: all.filter((s) => s.status === 'OCCUPIED').length,
    reserved: all.filter((s) => s.status === 'RESERVED').length,
  };
  const occupancyPct = stats.total ? Math.round((stats.occupied / stats.total) * 100) : 0;
  const byType = Object.entries(
    all.reduce((acc, s) => {
      const t = acc[s.type] || { free: 0, total: 0, rate: s.hourly_rate };
      t.total += 1;
      if (s.status === 'AVAILABLE') t.free += 1;
      acc[s.type] = t;
      return acc;
    }, {})
  );
  const elapsed = session ? minutesSince(session.entry_time) : 0;

  return (
    <div className="space-y-6">
      <div className={`${card} flex flex-col sm:flex-row sm:items-center justify-between gap-4`}>
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900">Welcome back, {user.name}</h1>
          <p className="text-xs text-slate-500 mt-1">
            {session ? `${session.vehicle_number} is parked in bay ${session.slot_code}.` : 'No vehicle parked right now.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {session ? (
            <Link to="/user/token" className="flex items-center gap-2 py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl text-xs font-bold shadow-md shadow-blue-500/20 transition-all active:scale-95">
              <QrCode className="w-4 h-4" /> <span>Exit QR Token</span>
            </Link>
          ) : (
            <Link to="/user/parking" className="flex items-center gap-2 py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl text-xs font-bold shadow-md shadow-blue-500/20 transition-all active:scale-95">
              <ParkingSquare className="w-4 h-4" /> <span>Park a vehicle</span>
            </Link>
          )}
          <Link to="/user/recovery" className="flex items-center gap-2 py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-2xl text-xs font-bold transition-all active:scale-95">
            <KeyRound className="w-4 h-4" /> <span>Recover Token</span>
          </Link>
        </div>
      </div>

      <ErrorBanner error={sessionError || slotError} onRetry={reload} />
      <SessionPicker sessions={sessions} session={session} onSelect={select} />

      {/* Live availability by bay type */}
      <section className="grid overflow-hidden rounded-3xl border border-slate-200 bg-white lg:grid-cols-12">
        <div className="bg-blue-700 px-6 py-7 text-white sm:px-8 lg:col-span-4">
          <div className="mb-3 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.17em] text-blue-100">
            <span className="h-2 w-2 rounded-full bg-emerald-300" /> Live availability
          </div>
          <div className="text-5xl font-extrabold tracking-tight">{stats.available}</div>
          <p className="mt-1 text-sm text-blue-100">of {stats.total} bays free right now</p>
          <div className="mt-5 h-2 w-full overflow-hidden rounded-full bg-white/20">
            <div className="h-full rounded-full bg-white" style={{ width: `${occupancyPct}%` }} />
          </div>
          <p className="mt-2 text-[11px] text-blue-100">{occupancyPct}% occupied · refreshes every 15 seconds</p>
        </div>
        <div className="px-5 py-5 sm:px-7 lg:col-span-8">
          <div className="mb-2 border-b border-slate-200 pb-3">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Bay types</p>
            <h3 className="mt-1 text-base font-bold text-slate-900">Free bays and tariffs</h3>
          </div>
          <div className="divide-y divide-slate-200">
            {byType.map(([type, t]) => (
              <div key={type} className="flex items-center justify-between gap-4 py-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-700"><Car className="h-4 w-4" /></div>
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">{type}</h4>
                    <p className="text-[11px] text-slate-500">{t.total} bays · {inr(t.rate)} per hour</p>
                  </div>
                </div>
                <div className="min-w-[105px] text-right">
                  <span className="text-xl font-extrabold text-slate-900">{t.free}</span>
                  <span className="text-[11px] text-slate-500"> free</span>
                  <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-emerald-500" style={{ width: `${t.total ? (t.free / t.total) * 100 : 0}%` }} />
                  </div>
                </div>
              </div>
            ))}
            {byType.length === 0 && <p className="py-8 text-center text-sm text-slate-500">No bays configured yet.</p>}
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard title="Parking Bay" value={session ? `Bay ${session.slot_code}` : 'None'}
          subtitle={session ? `Zone ${session.zone}` : 'No ongoing session'} icon={Radio}
          badgeText={session ? 'Active' : 'Idle'} className={session ? 'border-blue-200/90 bg-blue-50/20' : ''} />
        <StatCard title="Vehicle" value={session?.vehicle_number || '—'} subtitle={session?.vehicle_model || 'Park a vehicle to start'} icon={Car} />
        <StatCard title="Duration" value={session ? fmtDuration(elapsed) : '0h 0m'}
          subtitle={session ? `Since ${fmtDateTime(session.entry_time)}` : '—'} icon={Clock} />
        <StatCard title="Amount Due" value={inr(session?.amount_due || 0)}
          subtitle={session ? `${inr(session.hourly_rate)}/hr · per started hour` : '—'} icon={CreditCard} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className={`lg:col-span-2 ${card} flex flex-col justify-between`}>
          {session ? (
            <>
              <div>
                <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-blue-50 border border-blue-200 text-blue-600 flex items-center justify-center"><Car className="w-5 h-5" /></div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 tracking-tight">Active parking session</h3>
                      <p className="text-xs text-slate-400 font-mono">{session.session_code}</p>
                    </div>
                  </div>
                  <StatusBadge status="ACTIVE" />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 py-6 text-xs">
                  <Field label="Vehicle" value={session.vehicle_number} mono />
                  <Field label="Model" value={session.vehicle_model} />
                  <Field label="Bay" value={`${session.slot_code} (Zone ${session.zone})`} />
                  <Field label="RFID tag" value={`${session.rfid_tag || '—'} · ${session.rfid_status || ''}`} mono />
                  <Field label="Entry" value={`${fmtDateTime(session.entry_time)} · ${session.entry_gate}`} />
                  <div className="space-y-1">
                    <span className="text-slate-400 block text-[11px] font-medium">Exit token</span>
                    <span className="font-semibold text-emerald-700 flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {session.active_token_code || 'Generated when you open the token page'}
                    </span>
                  </div>
                </div>
              </div>
              <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <ShieldCheck className="w-4 h-4 text-blue-600" />
                  <span>Payment status: <strong>{session.payment_status}</strong></span>
                </div>
                <div className="flex items-center gap-2">
                  <Link to="/user/token" className="py-2 px-3.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold">View exit QR</Link>
                  <Link to="/user/payments" className="py-2 px-3.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold">
                    {session.amount_due > 0 ? `Pay ${inr(session.amount_due)}` : 'Payments'}
                  </Link>
                </div>
              </div>
            </>
          ) : (
            <div className="text-center py-10">
              <ParkingSquare className="w-10 h-10 text-slate-300 mx-auto mb-3" />
              <h3 className="text-sm font-bold text-slate-900">No active session</h3>
              <p className="text-xs text-slate-500 mt-1 mb-4">Tap your RFID tag at the entry gate, or check in from the portal.</p>
              <Link to="/user/parking" className="py-2 px-4 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold">Park a vehicle</Link>
            </div>
          )}
        </div>

        <div className={`${card} flex flex-col justify-between`}>
          <div>
            <h3 className="text-sm font-bold text-slate-900 pb-3 border-b border-slate-100 tracking-tight">Quick actions</h3>
            <div className="space-y-2.5 mt-4">
              <QuickLink to="/user/token" icon={QrCode} label="View digital token" tone="blue" />
              <QuickLink to="/user/recovery" icon={KeyRound} label="Recover lost token" tone="amber" />
              <QuickLink to="/user/delegation" icon={UserCheck} label="Delegate vehicle pickup" tone="emerald" />
              <QuickLink to="/user/payments" icon={CreditCard} label="Pay parking fee" tone="purple" />
            </div>
          </div>
          <div className="pt-4 border-t border-slate-100 mt-4">
            <Link to="/user/history" className="text-xs text-blue-600 font-bold hover:text-blue-800 flex items-center gap-1">
              <History className="w-3.5 h-3.5" /> <span>Full parking history →</span>
            </Link>
          </div>
        </div>
      </div>

      <div className={card}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 mb-4 border-b border-slate-100 gap-2">
          <div>
            <h3 className="text-base font-extrabold text-slate-900 tracking-tight">Bay map</h3>
            <p className="text-xs text-slate-500 mt-0.5">Live status of every bay in the facility</p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs font-bold">
            <span className="text-slate-600 bg-slate-100 px-2.5 py-1 rounded-full">Total: {stats.total}</span>
            <span className="text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">Available: {stats.available}</span>
            <span className="text-blue-800 bg-blue-50 px-2.5 py-1 rounded-full border border-blue-200">Occupied: {stats.occupied}</span>
            <span className="text-purple-800 bg-purple-50 px-2.5 py-1 rounded-full border border-purple-200">Reserved: {stats.reserved}</span>
          </div>
        </div>
        <ParkingSlotGrid slots={all} showInteractive selectedSlotId={session?.slot_id} />
      </div>

      <div className={card}>
        <div className="flex items-center justify-between pb-4 border-b border-slate-100 mb-5">
          <div>
            <h3 className="text-sm font-bold text-slate-900 tracking-tight">Recent activity</h3>
            <p className="text-xs text-slate-500 mt-0.5">Gate, payment and security events on your account</p>
          </div>
          <Link to="/user/notifications" className="text-xs font-bold text-blue-600 hover:text-blue-800">View all →</Link>
        </div>
        <div className="space-y-3">
          {notifications.slice(0, 4).map((n) => (
            <div key={n.id} className="flex items-start gap-3.5 text-xs p-3 rounded-2xl bg-slate-50/70 border border-slate-200/60">
              <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0 border border-blue-200"><Bell className="w-4 h-4" /></div>
              <div className="flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900">{n.title}</span>
                  <span className="text-slate-400 text-[10.5px] font-mono shrink-0">{timeAgo(n.createdAt)}</span>
                </div>
                <p className="text-slate-600 text-[11px] mt-0.5 leading-relaxed">{n.message}</p>
              </div>
            </div>
          ))}
          {notifications.length === 0 && <p className="text-xs text-slate-400 text-center py-4">No activity yet.</p>}
        </div>
      </div>
    </div>
  );
};

const Field = ({ label, value, mono }) => (
  <div className="space-y-1">
    <span className="text-slate-400 block text-[11px] font-medium">{label}</span>
    <span className={`font-semibold text-slate-900 ${mono ? 'font-mono' : ''}`}>{value || '—'}</span>
  </div>
);
