import React, { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Car, Plus, Trash2, Edit, Radio, Info } from 'lucide-react';
import { api } from '../../services/apiClient';
import { usePolling } from '../../hooks/usePolling';
import { StatusBadge } from '../../components/common/StatusBadge';
import { Modal } from '../../components/common/Modal';
import { ErrorBanner } from '../../components/parking/SessionPicker';
import { PageSkeleton } from '../../components/common/PageSkeleton';
import { useNotifications } from '../../context/NotificationContext';

const card = 'bg-white rounded-3xl border border-slate-200/90 p-6 sm:p-7 shadow-[0_2px_12px_-3px_rgba(15,23,42,0.04)]';
const input = 'w-full text-xs px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-1 focus:ring-blue-600 outline-none';
const EMPTY = { vehicle_number: '', model: '', type: 'Two-Wheeler', color: '' };

export const VehicleManagement = () => {
  const location = useLocation();
  const { data: vehicles, error, loading, reload } = usePolling(() => api.getVehicles(), 30000);
  const { addNotification } = useNotifications();
  const [notice, setNotice] = useState(location.state?.notice || '');
  const [editing, setEditing] = useState(null); // null | 'new' | vehicle
  const [form, setForm] = useState(EMPTY);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const openNew = () => { setForm(EMPTY); setFormError(''); setEditing('new'); };
  const openEdit = (v) => { setForm({ vehicle_number: v.vehicle_number, model: v.model || '', type: v.type, color: v.color || '' }); setFormError(''); setEditing(v); };

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setFormError('');
    try {
      if (editing === 'new') {
        const v = await api.createVehicle({ vehicle_number: form.vehicle_number.trim(), model: form.model.trim(), type: form.type, color: form.color.trim() || null });
        addNotification({ title: `${v.vehicle_number} registered. RFID tag ${v.rfid_tag} awaits operator verification.`, severity: 'success' });
      } else {
        await api.updateVehicle(editing.id, { model: form.model.trim(), color: form.color.trim() || null });
        addNotification({ title: `${editing.vehicle_number} updated`, severity: 'success' });
      }
      setEditing(null);
      reload();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (v) => {
    if (!window.confirm(`Remove ${v.vehicle_number} from your account? Its parking history is kept.`)) return;
    try {
      await api.deleteVehicle(v.id);
      addNotification({ title: `${v.vehicle_number} removed`, severity: 'info' });
      reload();
    } catch (err) {
      setNotice(err.message);
    }
  };

  if (loading && !vehicles) return <PageSkeleton label="Loading vehicles" />;

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className={`${card} flex flex-col sm:flex-row sm:items-center justify-between gap-4`}>
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">My vehicles</h1>
          <p className="text-xs text-slate-500 mt-1">Each vehicle has an RFID tag for hands-free entry and exit once an operator verifies it.</p>
        </div>
        <button onClick={openNew} className="py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl text-xs font-bold flex items-center gap-2">
          <Plus className="w-4 h-4" /> Add vehicle
        </button>
      </div>

      {notice && (
        <div className="p-3 bg-amber-50 border border-amber-200 text-amber-900 text-xs rounded-xl flex justify-between gap-3">
          <span>{notice}</span>
          <button onClick={() => setNotice('')} className="font-bold">Dismiss</button>
        </div>
      )}
      <ErrorBanner error={error} onRetry={reload} />

      {vehicles && vehicles.length === 0 && (
        <div className={`${card} text-center text-xs text-slate-500`}>
          <Car className="w-8 h-8 mx-auto text-slate-300 mb-2" />
          No vehicles yet. Add one to start parking.
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {(vehicles || []).map((v) => (
          <div key={v.id} className={`${card} space-y-4`}>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-600"><Car className="w-5 h-5" /></div>
                <div>
                  <div className="font-mono font-extrabold text-slate-900">{v.vehicle_number}</div>
                  <div className="text-xs text-slate-500">{v.model} · {v.type}{v.color ? ` · ${v.color}` : ''}</div>
                </div>
              </div>
              <StatusBadge status={v.parking_status} />
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
                <span className="text-slate-400 block text-[11px] flex items-center gap-1"><Radio className="w-3 h-3" /> RFID tag</span>
                <span className="font-mono font-bold text-slate-900">{v.rfid_tag || '—'}</span>
                <div className="mt-1"><StatusBadge status={v.rfid_status} /></div>
              </div>
              <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
                <span className="text-slate-400 block text-[11px]">Current bay</span>
                <span className="font-bold text-slate-900">{v.slot_code || 'Not parked'}</span>
                {v.active_session_code && <span className="block font-mono text-[11px] text-slate-500 mt-1">{v.active_session_code}</span>}
              </div>
            </div>
            {v.rfid_status !== 'Active' && (
              <p className="text-[11px] text-amber-800 flex gap-1.5"><Info className="w-3.5 h-3.5 shrink-0" /> RFID is not yet active. Use the portal check-in or your QR token until an operator verifies the tag.</p>
            )}
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button onClick={() => openEdit(v)} className="py-1.5 px-3 bg-slate-100 hover:bg-slate-200 rounded-xl text-xs font-bold flex items-center gap-1"><Edit className="w-3.5 h-3.5" /> Edit</button>
              <button onClick={() => remove(v)} disabled={v.parking_status === 'Parked'} title={v.parking_status === 'Parked' ? 'Exit the car park first' : ''}
                className="py-1.5 px-3 bg-red-50 hover:bg-red-100 text-red-700 disabled:opacity-50 rounded-xl text-xs font-bold flex items-center gap-1"><Trash2 className="w-3.5 h-3.5" /> Remove</button>
            </div>
          </div>
        ))}
      </div>

      <Modal isOpen={!!editing} onClose={() => setEditing(null)} title={editing === 'new' ? 'Register a vehicle' : `Edit ${editing?.vehicle_number || ''}`}>
        <form onSubmit={save} className="space-y-3.5">
          <div>
            <label htmlFor="v-plate" className="block text-xs font-semibold text-slate-700 mb-1">Registration number</label>
            <input id="v-plate" required disabled={editing !== 'new'} value={form.vehicle_number} onChange={set('vehicle_number')} placeholder="TN-09-BK-4821" className={`${input} font-mono uppercase disabled:opacity-60`} />
          </div>
          <div>
            <label htmlFor="v-model" className="block text-xs font-semibold text-slate-700 mb-1">Model</label>
            <input id="v-model" required value={form.model} onChange={set('model')} className={input} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="v-type" className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
              <select id="v-type" disabled={editing !== 'new'} value={form.type} onChange={set('type')} className={`${input} disabled:opacity-60`}>
                <option>Two-Wheeler</option><option>Four-Wheeler</option><option>Four-Wheeler (EV)</option>
              </select>
            </div>
            <div>
              <label htmlFor="v-color" className="block text-xs font-semibold text-slate-700 mb-1">Colour</label>
              <input id="v-color" value={form.color} onChange={set('color')} className={input} />
            </div>
          </div>
          {formError && <p role="alert" className="text-xs text-red-600">{formError}</p>}
          <button type="submit" disabled={busy} className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-bold rounded-xl">
            {busy ? 'Saving...' : 'Save'}
          </button>
        </form>
      </Modal>
    </div>
  );
};
