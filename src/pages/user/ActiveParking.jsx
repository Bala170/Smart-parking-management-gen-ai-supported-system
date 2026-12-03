import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { QrCode, UserCheck, ParkingSquare, Car } from 'lucide-react';
import { api } from '../../services/apiClient';
import { usePolling } from '../../hooks/usePolling';
import { useActiveSession } from '../../hooks/useActiveSession';
import { useNotifications } from '../../context/NotificationContext';
import { ParkingSlotGrid } from '../../components/parking/ParkingSlotGrid';
import { SessionPicker, ErrorBanner } from '../../components/parking/SessionPicker';
import { PageSkeleton } from '../../components/common/PageSkeleton';
import { StatusBadge } from '../../components/common/StatusBadge';
import { fmtDateTime, fmtDuration, inr, minutesSince } from '../../utils/format';

const card = 'bg-white rounded-3xl border border-slate-200/90 p-6 sm:p-7 shadow-[0_2px_12px_-3px_rgba(15,23,42,0.04),0_8px_24px_-4px_rgba(15,23,42,0.02)]';

// Must mirror backend COMPATIBLE_SLOTS (app/services/parking.py).
const COMPATIBLE = {
  'Two-Wheeler': ['Two-Wheeler'],
  'Four-Wheeler': ['Four-Wheeler', 'Standard'],
  'Four-Wheeler (EV)': ['EV Charging', 'Four-Wheeler', 'Standard'],
};

export const ActiveParking = () => {
  const { sessions, session, select, loading, error, reload } = useActiveSession(10000);
  const { data: slots, reload: reloadSlots } = usePolling(() => api.getSlots(), 10000);
  const { data: vehicles, reload: reloadVehicles } = usePolling(() => api.getVehicles(), 0);
  const { addNotification } = useNotifications();
  const [vehicleId, setVehicleId] = useState('');
  const [slot, setSlot] = useState(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  if (loading && !slots) return <PageSkeleton label="Loading parking session" />;

  const idle = (vehicles || []).filter((v) => v.parking_status !== 'Parked');
  const chosen = idle.find((v) => String(v.id) === String(vehicleId)) || idle[0];
  const allowed = chosen ? COMPATIBLE[chosen.type] || [] : [];

  const pickSlot = (s) => {
    if (s.status !== 'AVAILABLE' || !allowed.includes(s.type)) {
      setFormError(`Bay ${s.slot_code} is ${s.status !== 'AVAILABLE' ? s.status.toLowerCase() : `a ${s.type} bay, not suitable for a ${chosen?.type}`}.`);
      return;
    }
    setFormError('');
    setSlot(s);
  };

  const park = async () => {
    if (!chosen) return;
    setBusy(true);
    setFormError('');
    try {
      const s = await api.startSession({ vehicle_id: chosen.id, slot_id: slot?.id ?? null, entry_gate: 'Portal check-in' });
      addNotification({ title: `${s.vehicle_number} parked in bay ${s.slot_code}`, severity: 'success' });
      setSlot(null);
      await Promise.all([reload(), reloadSlots(), reloadVehicles()]);
      select(s.id);
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <ErrorBanner error={error} onRetry={reload} />
      <SessionPicker sessions={sessions} session={session} onSelect={select} />

      {session && (
        <div className={card}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2.5">
                <span className="inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
                <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">Active parking session</h1>
                <StatusBadge status="ACTIVE" />
              </div>
              <p className="text-xs text-slate-500 mt-1">
                {session.vehicle_number} is in <strong>bay {session.slot_code}</strong>. Show your exit QR at {session.exit_gate_assigned}.
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              <Link to="/user/token" className="py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl text-xs font-bold flex items-center gap-2">
                <QrCode className="w-4 h-4" /> <span>Exit QR</span>
              </Link>
              <Link to="/user/delegation" className="py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-2xl text-xs font-bold flex items-center gap-2">
                <UserCheck className="w-4 h-4" /> <span>Delegate</span>
              </Link>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-6 pt-5 border-t border-slate-100 text-xs">
            <Tile label="Vehicle" value={session.vehicle_number} sub={session.vehicle_model} mono />
            <Tile label="Bay" value={session.slot_code} sub={`Zone ${session.zone}`} accent />
            <Tile label="Duration" value={fmtDuration(minutesSince(session.entry_time))} sub={`Since ${fmtDateTime(session.entry_time)}`} />
            <Tile label="Amount due" value={inr(session.amount_due)} sub={`${inr(session.hourly_rate)}/hr · paid ${inr(session.amount_paid)}`} />
          </div>
        </div>
      )}

      {/* Check-in */}
      <div className={card}>
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-2xl bg-blue-50 border border-blue-200 text-blue-600 flex items-center justify-center"><ParkingSquare className="w-5 h-5" /></div>
          <div>
            <h2 className="text-base font-extrabold text-slate-900 tracking-tight">Park a vehicle</h2>
            <p className="text-xs text-slate-500">At the gate your RFID tag checks you in automatically. Use this to check in from your phone.</p>
          </div>
        </div>
        {vehicles && idle.length === 0 ? (
          <p className="text-xs text-slate-500">
            {vehicles.length === 0 ? 'Register a vehicle first. ' : 'All your vehicles are already parked. '}
            <Link to="/user/vehicles" className="text-blue-600 font-bold">Manage vehicles →</Link>
          </p>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-end gap-3">
            <div className="flex-1">
              <label htmlFor="park-vehicle" className="block text-xs font-semibold text-slate-700 mb-1">Vehicle</label>
              <select
                id="park-vehicle"
                value={chosen?.id || ''}
                onChange={(e) => { setVehicleId(e.target.value); setSlot(null); }}
                className="w-full text-xs px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl"
              >
                {idle.map((v) => <option key={v.id} value={v.id}>{v.vehicle_number} · {v.model} ({v.type})</option>)}
              </select>
            </div>
            <div className="flex-1 text-xs">
              <span className="block font-semibold text-slate-700 mb-1">Bay</span>
              <div className="flex items-center gap-2 px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl">
                <Car className="w-3.5 h-3.5 text-slate-400" />
                {slot ? <span className="font-mono font-bold">{slot.slot_code} ({slot.type})</span> : <span className="text-slate-500">Auto-assign, or click a free bay below</span>}
                {slot && <button onClick={() => setSlot(null)} className="ml-auto text-blue-600 font-bold">Clear</button>}
              </div>
            </div>
            <button
              onClick={park}
              disabled={busy || !chosen}
              className="py-2.5 px-5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded-xl text-xs font-bold"
            >
              {busy ? 'Checking in...' : 'Check in'}
            </button>
          </div>
        )}
        {formError && <p role="alert" className="mt-3 text-xs text-red-600">{formError}</p>}
      </div>

      <div className={card}>
        <div className="mb-5">
          <h2 className="text-base font-extrabold text-slate-900 tracking-tight">Bay map</h2>
          <p className="text-xs text-slate-500 mt-0.5">Click a free bay to choose it for check-in.</p>
        </div>
        <ParkingSlotGrid slots={slots || []} showInteractive={false} onSelectSlot={pickSlot} selectedSlotId={slot?.id ?? session?.slot_id} />
      </div>
    </div>
  );
};

const Tile = ({ label, value, sub, mono, accent }) => (
  <div className={`p-3 rounded-2xl border ${accent ? 'bg-blue-50/60 border-blue-100' : 'bg-slate-50/80 border-slate-100'}`}>
    <span className="text-slate-400 block text-[11px] font-medium">{label}</span>
    <span className={`font-extrabold text-sm ${accent ? 'text-blue-700' : 'text-slate-900'} ${mono ? 'font-mono' : ''}`}>{value}</span>
    <span className="text-slate-500 block text-[11px] mt-0.5">{sub}</span>
  </div>
);
