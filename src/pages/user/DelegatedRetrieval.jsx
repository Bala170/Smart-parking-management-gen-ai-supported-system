import React, { useState } from 'react';
import { UserCheck, Ban, Copy, ShieldAlert } from 'lucide-react';
import { api } from '../../services/apiClient';
import { usePolling } from '../../hooks/usePolling';
import { useActiveSession } from '../../hooks/useActiveSession';
import { useNotifications } from '../../context/NotificationContext';
import { SessionPicker, NoActiveSession, ErrorBanner } from '../../components/parking/SessionPicker';
import { QRCodeCard } from '../../components/common/QRCodeCard';
import { StatusBadge } from '../../components/common/StatusBadge';
import { PageSkeleton } from '../../components/common/PageSkeleton';
import { fmtDateTime } from '../../utils/format';

const card = 'bg-white rounded-3xl border border-slate-200/90 p-6 sm:p-7 shadow-[0_2px_12px_-3px_rgba(15,23,42,0.04)]';
const input = 'w-full text-xs px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-1 focus:ring-blue-600 outline-none';
const DURATIONS = [
  { label: '1 hour', value: 60 },
  { label: '4 hours', value: 240 },
  { label: '12 hours', value: 720 },
  { label: '24 hours', value: 1440 },
];

export const DelegatedRetrieval = () => {
  const { sessions, session, select, loading } = useActiveSession(30000);
  const { data: delegations, error, reload } = usePolling(() => api.getMyDelegations(), 20000);
  const { addNotification } = useNotifications();
  const [form, setForm] = useState({ delegatee_name: '', delegatee_phone: '', relation: 'Family', valid_minutes: 240, purpose: '' });
  const [created, setCreated] = useState(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setFormError('');
    try {
      const d = await api.createDelegation({
        session_id: session.id,
        delegatee_name: form.delegatee_name.trim(),
        delegatee_phone: form.delegatee_phone.trim(),
        relation: form.relation,
        valid_minutes: Number(form.valid_minutes),
        purpose: form.purpose.trim() || 'Authorized vehicle pickup',
      });
      setCreated(d);
      setForm({ ...form, delegatee_name: '', delegatee_phone: '', purpose: '' });
      addNotification({ title: `Delegation pass ${d.delegation_code} issued`, severity: 'success' });
      reload();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (d) => {
    if (!window.confirm(`Revoke pass ${d.delegation_code}? ${d.delegatee_name} will no longer be able to collect the vehicle.`)) return;
    try {
      await api.revokeDelegation(d.id);
      if (created?.id === d.id) setCreated(null);
      addNotification({ title: `Pass ${d.delegation_code} revoked`, severity: 'warning' });
      reload();
    } catch (err) {
      setFormError(err.message);
    }
  };

  const copyDetails = (d) => {
    const text = `Parkwise pickup pass ${d.delegation_code} for ${d.vehicle_number} (bay ${d.slot_code}). OTP: ${d.otp}. Valid until ${fmtDateTime(d.valid_until)}.`;
    navigator.clipboard?.writeText(text);
  };

  if (loading) return <PageSkeleton label="Loading delegation" />;

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className={card}>
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center"><UserCheck className="w-6 h-6" /></div>
          <div>
            <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">Delegated retrieval</h1>
            <p className="text-xs text-slate-500 mt-0.5">Let a trusted person collect your vehicle with a time-limited pass and a one-time OTP. You don't need to be present.</p>
          </div>
        </div>
      </div>

      {!session ? (
        <NoActiveSession message="A delegation pass is tied to a parked vehicle." />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className={`${card} lg:col-span-7 space-y-4`}>
            <SessionPicker sessions={sessions} session={session} onSelect={select} />
            <h2 className="text-sm font-bold text-slate-900">New pickup pass for {session.vehicle_number} (bay {session.slot_code})</h2>
            <form onSubmit={submit} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="d-name" className="block text-xs font-semibold text-slate-700 mb-1">Person's name</label>
                  <input id="d-name" required minLength={2} value={form.delegatee_name} onChange={set('delegatee_name')} className={input} />
                </div>
                <div>
                  <label htmlFor="d-phone" className="block text-xs font-semibold text-slate-700 mb-1">Their mobile</label>
                  <input id="d-phone" required type="tel" value={form.delegatee_phone} onChange={set('delegatee_phone')} placeholder="+91 98765 43210" className={input} />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="d-rel" className="block text-xs font-semibold text-slate-700 mb-1">Relation</label>
                  <select id="d-rel" value={form.relation} onChange={set('relation')} className={input}>
                    {['Family', 'Friend', 'Colleague', 'Driver', 'Valet', 'Other'].map((r) => <option key={r}>{r}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="d-dur" className="block text-xs font-semibold text-slate-700 mb-1">Valid for</label>
                  <select id="d-dur" value={form.valid_minutes} onChange={set('valid_minutes')} className={input}>
                    {DURATIONS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label htmlFor="d-purpose" className="block text-xs font-semibold text-slate-700 mb-1">Note (optional)</label>
                <input id="d-purpose" maxLength={500} value={form.purpose} onChange={set('purpose')} placeholder="Picking up the car for service" className={input} />
              </div>
              {formError && <p role="alert" className="text-xs text-red-600">{formError}</p>}
              <button type="submit" disabled={busy} className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-bold rounded-xl">
                {busy ? 'Issuing...' : 'Issue pickup pass'}
              </button>
              <p className="text-[11px] text-slate-500">Issuing a new pass revokes any earlier active pass for this vehicle. The pass locks after 5 wrong OTP attempts.</p>
            </form>
          </div>

          <div className="lg:col-span-5 space-y-4">
            {created ? (
              <div className={`${card} space-y-4`}>
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-900 flex gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>Share the QR and OTP with {created.delegatee_name} now. The OTP is shown only once and is not stored in readable form.</span>
                </div>
                <QRCodeCard value={created.qr_payload} title="Pickup pass" tokenId={created.delegation_code}
                  vehicleNumber={created.vehicle_number} slot={created.slot_code} validUntil={created.valid_until} status={created.status} />
                <div className="text-center">
                  <span className="text-[11px] text-slate-500 block">One-time OTP</span>
                  <span className="text-2xl font-mono font-extrabold tracking-widest text-slate-900">{created.otp}</span>
                </div>
                <button onClick={() => copyDetails(created)} className="w-full py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-xl flex items-center justify-center gap-1.5">
                  <Copy className="w-3.5 h-3.5" /> Copy pass details
                </button>
              </div>
            ) : (
              <div className={`${card} text-xs text-slate-500 space-y-2`}>
                <h3 className="text-sm font-bold text-slate-900">How it works</h3>
                <p>1. Issue a pass with the person's name and mobile.</p>
                <p>2. Send them the QR and the 6-digit OTP.</p>
                <p>3. At the exit gate they scan the QR and enter the OTP. Any amount due must be paid first.</p>
                <p>4. You get a notification when the vehicle leaves.</p>
              </div>
            )}
          </div>
        </div>
      )}

      <div className={card}>
        <h2 className="text-sm font-bold text-slate-900 mb-4">Your pickup passes</h2>
        <ErrorBanner error={error} onRetry={reload} />
        {!delegations ? (
          <p className="text-xs text-slate-500">Loading...</p>
        ) : delegations.length === 0 ? (
          <p className="text-xs text-slate-500">No passes issued yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-left text-slate-400 border-b border-slate-100">
                <tr><th className="py-2 pr-3">Pass</th><th className="pr-3">Vehicle</th><th className="pr-3">Delegate</th><th className="pr-3">Valid until</th><th className="pr-3">Status</th><th /></tr>
              </thead>
              <tbody>
                {delegations.map((d) => (
                  <tr key={d.id} className="border-b border-slate-50">
                    <td className="py-2.5 pr-3 font-mono font-bold">{d.delegation_code}</td>
                    <td className="pr-3 font-mono">{d.vehicle_number}</td>
                    <td className="pr-3">{d.delegatee_name} <span className="text-slate-400">({d.relation})</span><br /><span className="text-slate-400">{d.delegatee_phone}</span></td>
                    <td className="pr-3">{fmtDateTime(d.valid_until)}</td>
                    <td className="pr-3"><StatusBadge status={d.status} /></td>
                    <td className="text-right">
                      {d.status === 'ACTIVE' && (
                        <button onClick={() => revoke(d)} className="text-red-600 font-bold flex items-center gap-1 ml-auto"><Ban className="w-3.5 h-3.5" /> Revoke</button>
                      )}
                    </td>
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
