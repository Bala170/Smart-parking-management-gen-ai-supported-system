import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { api } from '../../services/apiClient';
import { usePolling } from '../../hooks/usePolling';
import { ParkingSlotGrid } from '../../components/parking/ParkingSlotGrid';
import { StatusBadge } from '../../components/common/StatusBadge';
import { Modal } from '../../components/common/Modal';
import { ErrorBanner } from '../../components/parking/SessionPicker';
import { PageHeader, card, inputCls, btn } from '../../components/admin/AdminUi';
import { useNotifications } from '../../context/NotificationContext';
import { inr, fmtDateTime } from '../../utils/format';

const TYPES = ['Two-Wheeler', 'Four-Wheeler', 'EV Charging', 'Delegated Pickup', 'Standard'];

export const SlotManagement = () => {
  const { data: slots, error, reload } = usePolling(() => api.getSlots(), 10000);
  const { showToast } = useNotifications();
  const [selected, setSelected] = useState(null);
  const [edit, setEdit] = useState({ status: 'AVAILABLE', type: 'Standard', note: '' });
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ slot_code: '', zone: 'A', type: 'Standard', note: '' });
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState('');

  const pick = (s) => {
    setSelected(s);
    setEdit({ status: s.status === 'OCCUPIED' ? 'AVAILABLE' : s.status, type: s.type, note: s.note || '' });
    setMsg('');
  };

  const save = async () => {
    setBusy(true);
    setMsg('');
    try {
      const updated = await api.updateSlot(selected.id, { status: edit.status, type: edit.type, note: edit.note || null });
      setSelected(updated);
      showToast(`Bay ${updated.slot_code} updated`, 'success');
      reload();
    } catch (err) {
      setMsg(err.message);
    } finally {
      setBusy(false);
    }
  };

  const create = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    try {
      const s = await api.createSlot({ ...form, slot_code: form.slot_code.trim().toUpperCase(), zone: form.zone.trim().toUpperCase(), note: form.note || null });
      showToast(`Bay ${s.slot_code} added`, 'success');
      setCreating(false);
      setForm({ ...form, slot_code: '', note: '' });
      reload();
    } catch (err) {
      setMsg(err.message);
    } finally {
      setBusy(false);
    }
  };

  const shown = (slots || []).filter((s) => !filter || s.status === filter);
  const count = (st) => (slots || []).filter((s) => s.status === st).length;

  return (
    <div className="space-y-6">
      <PageHeader title="Bay management" subtitle="Reserve, block for maintenance or reclassify bays. Occupied bays are released only by a gate exit.">
        <button onClick={() => { setCreating(true); setMsg(''); }} className={`${btn.primary} flex items-center gap-1.5`}><Plus className="w-4 h-4" /> Add bay</button>
      </PageHeader>
      <ErrorBanner error={error} onRetry={reload} />

      <div className="flex flex-wrap gap-2 text-xs">
        {['', 'AVAILABLE', 'OCCUPIED', 'RESERVED', 'MAINTENANCE'].map((st) => (
          <button key={st || 'all'} onClick={() => setFilter(st)} aria-pressed={filter === st}
            className={`px-3 py-1.5 rounded-full border font-bold ${filter === st ? 'bg-slate-900 text-white border-slate-900' : 'bg-white border-slate-200 text-slate-700'}`}>
            {st || 'All'} ({st ? count(st) : (slots || []).length})
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className={`${card} xl:col-span-8`}>
          <ParkingSlotGrid slots={shown} showInteractive={false} onSelectSlot={pick} selectedSlotId={selected?.id} />
        </div>
        <div className={`${card} xl:col-span-4 space-y-4`}>
          {!selected ? (
            <p className="text-xs text-slate-500">Click a bay to view or change it.</p>
          ) : (
            <>
              <div className="flex items-center justify-between">
                <h2 className="text-base font-extrabold text-slate-900">Bay {selected.slot_code}</h2>
                <StatusBadge status={selected.status} />
              </div>
              <div className="text-xs space-y-1.5 text-slate-600">
                <div>Zone {selected.zone} · {selected.type} · {inr(selected.hourly_rate)}/hr</div>
                {selected.vehicle_number && <div>Vehicle <strong className="font-mono">{selected.vehicle_number}</strong> · {selected.session_code} · since {fmtDateTime(selected.entry_time)}</div>}
                <div className="text-slate-400">Last change {fmtDateTime(selected.updated_at)}</div>
              </div>
              {selected.status === 'OCCUPIED' ? (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">This bay holds an active session. Release the vehicle from the gate console first.</p>
              ) : (
                <div className="space-y-3">
                  <label className="block text-xs font-semibold text-slate-700">Status
                    <select value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value })} className={`${inputCls} w-full mt-1`}>
                      <option>AVAILABLE</option><option>RESERVED</option><option>MAINTENANCE</option>
                    </select>
                  </label>
                  <label className="block text-xs font-semibold text-slate-700">Bay type
                    <select value={edit.type} onChange={(e) => setEdit({ ...edit, type: e.target.value })} className={`${inputCls} w-full mt-1`}>
                      {TYPES.map((t) => <option key={t}>{t}</option>)}
                    </select>
                  </label>
                  <label className="block text-xs font-semibold text-slate-700">Note
                    <input value={edit.note} onChange={(e) => setEdit({ ...edit, note: e.target.value })} placeholder="e.g. Charger fault" className={`${inputCls} w-full mt-1`} />
                  </label>
                  <button onClick={save} disabled={busy} className={`${btn.primary} w-full`}>{busy ? 'Saving...' : 'Save changes'}</button>
                </div>
              )}
              {msg && <p role="alert" className="text-xs text-red-600">{msg}</p>}
            </>
          )}
        </div>
      </div>

      <Modal isOpen={creating} onClose={() => setCreating(false)} title="Add a bay">
        <form onSubmit={create} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs font-semibold text-slate-700">Bay code
              <input required value={form.slot_code} onChange={(e) => setForm({ ...form, slot_code: e.target.value })} placeholder="C13" className={`${inputCls} w-full mt-1 uppercase font-mono`} />
            </label>
            <label className="block text-xs font-semibold text-slate-700">Zone
              <input required value={form.zone} onChange={(e) => setForm({ ...form, zone: e.target.value })} className={`${inputCls} w-full mt-1 uppercase`} />
            </label>
          </div>
          <label className="block text-xs font-semibold text-slate-700">Type
            <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} className={`${inputCls} w-full mt-1`}>
              {TYPES.map((t) => <option key={t}>{t}</option>)}
            </select>
          </label>
          <label className="block text-xs font-semibold text-slate-700">Note
            <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className={`${inputCls} w-full mt-1`} />
          </label>
          {msg && <p role="alert" className="text-xs text-red-600">{msg}</p>}
          <button type="submit" disabled={busy} className={`${btn.primary} w-full`}>{busy ? 'Adding...' : 'Add bay'}</button>
        </form>
      </Modal>
    </div>
  );
};
