import React, { useState } from 'react';
import { DoorOpen, DoorClosed, LogIn, LogOut, Banknote } from 'lucide-react';
import { api } from '../../services/apiClient';
import { usePolling } from '../../hooks/usePolling';
import { StatusBadge } from '../../components/common/StatusBadge';
import { ErrorBanner } from '../../components/parking/SessionPicker';
import { PageHeader, DataTable, card, inputCls, btn } from '../../components/admin/AdminUi';
import { useNotifications } from '../../context/NotificationContext';
import { inr, fmtDateTime, methodLabel } from '../../utils/format';

const EXIT_METHODS = [
  { id: 'TOKEN', label: 'QR token' },
  { id: 'RFID', label: 'RFID tag' },
  { id: 'DELEGATION', label: 'Delegation pass' },
  { id: 'RECOVERY', label: 'Recovery pass' },
];

export const RetrievalManagement = () => {
  const { data: retrievals, error, reload } = usePolling(() => api.getAdminRetrievals(), 8000);
  const { showToast } = useNotifications();
  const [mode, setMode] = useState('exit');
  const [method, setMethod] = useState('TOKEN');
  const [cred, setCred] = useState({ qr: '', code: '', rfid: '', otp: '', plate: '' });
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const set = (k) => (e) => setCred({ ...cred, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    setMsg('');
    try {
      let r;
      if (mode === 'entry') {
        r = await api.gateEntry(cred.rfid.trim() ? { rfid_tag: cred.rfid.trim(), gate: 'Gate 1 - Entry' } : { vehicle_number: cred.plate.trim(), gate: 'Gate 1 - Entry' });
      } else {
        const body = { method, gate: 'Gate 2 - Exit' };
        const qr = cred.qr.trim();
        if (method === 'RFID') body.rfid_tag = cred.rfid.trim();
        else if (qr.startsWith('SEC-')) body.qr_payload = qr;
        else if (method === 'DELEGATION') body.delegation_code = cred.code.trim() || qr;
        else body.token_code = cred.code.trim() || qr;
        if (method === 'DELEGATION') body.otp = cred.otp.trim();
        r = await api.gateExit(body);
      }
      setResult(r);
      showToast(r.granted ? 'Gate opened' : `Gate held: ${r.reason}`, r.granted ? 'success' : 'warning');
      if (r.granted) setCred({ qr: '', code: '', rfid: '', otp: '', plate: '' });
      reload();
    } catch (err) {
      setMsg(err.message);
    } finally {
      setBusy(false);
    }
  };

  const act = async (r, action) => {
    const notes = action === 'REJECT' ? window.prompt('Reason for holding this vehicle?', 'Identity could not be verified') : null;
    if (action === 'REJECT' && notes === null) return;
    try {
      await api.actOnRetrieval(r.id, action, notes || undefined);
      setResult(null);
      showToast(action === 'AUTHORIZE' ? `Released ${r.vehicle_number}` : `Held ${r.vehicle_number}`, action === 'AUTHORIZE' ? 'success' : 'warning');
      reload();
    } catch (err) {
      setMsg(err.message);
    }
  };

  const cash = async (r) => {
    try {
      const p = await api.recordCashPayment(r.session_id);
      showToast(`Cash ${inr(p.amount)} recorded`, 'success');
      reload();
    } catch (err) {
      setMsg(err.message);
    }
  };

  const pending = (retrievals || []).filter((r) => r.gate_status === 'LOCKED' && r.auth_status !== 'REJECTED');

  return (
    <div className="space-y-6">
      <PageHeader title="Gate console" subtitle="Validate credentials at the entry and exit gates, and resolve held exits. Gate hardware calls the same API with its device key." />
      {msg && <div role="alert" className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl">{msg}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form onSubmit={submit} className={`${card} lg:col-span-7 space-y-4`}>
          <div className="flex gap-2">
            {[['exit', 'Exit gate', LogOut], ['entry', 'Entry gate', LogIn]].map(([id, label, Icon]) => (
              <button type="button" key={id} onClick={() => { setMode(id); setResult(null); }} aria-pressed={mode === id}
                className={`flex-1 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border ${mode === id ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'}`}>
                <Icon className="w-4 h-4" /> {label}
              </button>
            ))}
          </div>

          {mode === 'entry' ? (
            <div className="space-y-3">
              <label className="block text-xs font-semibold text-slate-700">RFID tag
                <input value={cred.rfid} onChange={set('rfid')} placeholder="RFID-9A2F-881C" className={`${inputCls} w-full mt-1 font-mono uppercase`} />
              </label>
              <label className="block text-xs font-semibold text-slate-700">or vehicle number (operator override)
                <input value={cred.plate} onChange={set('plate')} placeholder="TN-09-BK-4821" className={`${inputCls} w-full mt-1 font-mono uppercase`} />
              </label>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {EXIT_METHODS.map((m) => (
                  <button type="button" key={m.id} onClick={() => setMethod(m.id)} aria-pressed={method === m.id}
                    className={`py-2 rounded-xl text-xs font-bold border ${method === m.id ? 'bg-blue-600 text-white border-blue-600' : 'bg-white border-slate-200 text-slate-700'}`}>{m.label}</button>
                ))}
              </div>
              {method === 'RFID' ? (
                <label className="block text-xs font-semibold text-slate-700">RFID tag read
                  <input required value={cred.rfid} onChange={set('rfid')} className={`${inputCls} w-full mt-1 font-mono uppercase`} />
                </label>
              ) : (
                <>
                  <label className="block text-xs font-semibold text-slate-700">Scanned QR payload
                    <textarea rows={2} value={cred.qr} onChange={set('qr')} placeholder="SEC-TOKEN:..." className={`${inputCls} w-full mt-1 font-mono`} />
                  </label>
                  <label className="block text-xs font-semibold text-slate-700">or typed {method === 'DELEGATION' ? 'pass' : 'token'} code
                    <input value={cred.code} onChange={set('code')} className={`${inputCls} w-full mt-1 font-mono uppercase`} />
                  </label>
                  {method === 'DELEGATION' && (
                    <label className="block text-xs font-semibold text-slate-700">OTP from the delegate
                      <input required inputMode="numeric" maxLength={6} value={cred.otp} onChange={set('otp')} className={`${inputCls} w-full mt-1 font-mono`} />
                    </label>
                  )}
                </>
              )}
            </div>
          )}
          <button type="submit" disabled={busy} className={`${btn.primary} w-full py-2.5`}>{busy ? 'Validating...' : mode === 'entry' ? 'Validate entry' : 'Validate exit'}</button>
        </form>

        <div className={`${card} lg:col-span-5`}>
          {!result ? (
            <p className="text-xs text-slate-500">The gate decision appears here.</p>
          ) : (
            <div className="text-center space-y-3">
              <div className={`w-16 h-16 mx-auto rounded-2xl flex items-center justify-center ${result.granted ? 'bg-emerald-600' : 'bg-red-600'} text-white`}>
                {result.granted ? <DoorOpen className="w-8 h-8" /> : <DoorClosed className="w-8 h-8" />}
              </div>
              <div className={`text-lg font-extrabold ${result.granted ? 'text-emerald-700' : 'text-red-700'}`}>{result.gate_action === 'OPEN' ? 'GATE OPEN' : 'GATE HELD'}</div>
              <p className="text-xs text-slate-600">{result.reason}</p>
              {result.session && <p className="text-xs">{result.session.vehicle_number} → bay <strong>{result.session.slot_code}</strong> ({result.session.session_code})</p>}
              {result.retrieval && <p className="text-xs">{result.retrieval.vehicle_number} · {result.retrieval.session_code}{result.retrieval.amount_due > 0 ? ` · ${inr(result.retrieval.amount_due)} due` : ''}</p>}
            </div>
          )}
        </div>
      </div>

      <div className={card}>
        <h2 className="text-sm font-bold text-slate-900 mb-1">Held exits ({pending.length})</h2>
        <p className="text-xs text-slate-500 mb-4">Exits stopped for unpaid fees. Collect cash or wait for online payment, then release.</p>
        <DataTable rows={retrievals ? pending : null} empty="No vehicles waiting at the gate." columns={[
          { key: 'request_code', label: 'Request', render: (r) => <span className="font-mono">{r.request_code}</span> },
          { key: 'vehicle_number', label: 'Vehicle', render: (r) => <span className="font-mono font-bold">{r.vehicle_number}</span> },
          { key: 'user_name', label: 'Owner' },
          { key: 'method', label: 'Method', render: (r) => methodLabel(r.method) },
          { key: 'amount_due', label: 'Due', render: (r) => inr(r.amount_due) },
          { key: 'created_at', label: 'At', render: (r) => fmtDateTime(r.created_at) },
          {
            key: 'act', label: '', className: 'text-right whitespace-nowrap', render: (r) => (
              <div className="flex gap-1.5 justify-end">
                <button onClick={() => cash(r)} className={`${btn.ghost} flex items-center gap-1`}><Banknote className="w-3.5 h-3.5" /> Cash</button>
                <button onClick={() => act(r, 'AUTHORIZE')} className={btn.success}>Release</button>
                <button onClick={() => act(r, 'REJECT')} className={btn.danger}>Hold</button>
              </div>
            ),
          },
        ]} />
      </div>

      <div className={card}>
        <h2 className="text-sm font-bold text-slate-900 mb-4">Recent gate decisions</h2>
        <ErrorBanner error={error} onRetry={reload} />
        <DataTable rows={retrievals ? retrievals.slice(0, 50) : null} empty="No exits yet." columns={[
          { key: 'request_code', label: 'Request', render: (r) => <span className="font-mono">{r.request_code}</span> },
          { key: 'vehicle_number', label: 'Vehicle', render: (r) => <span className="font-mono">{r.vehicle_number}</span> },
          { key: 'method', label: 'Method', render: (r) => methodLabel(r.method) },
          { key: 'gate_node', label: 'Gate' },
          { key: 'auth_status', label: 'Decision', render: (r) => <StatusBadge status={r.auth_status} /> },
          { key: 'gate_status', label: 'Gate', render: (r) => <StatusBadge status={r.gate_status} showDot={false} /> },
          { key: 'notes', label: 'Notes', render: (r) => <span className="text-slate-500">{r.notes || '—'}</span> },
          { key: 'created_at', label: 'At', render: (r) => fmtDateTime(r.processed_at || r.created_at) },
        ]} />
      </div>
    </div>
  );
};
