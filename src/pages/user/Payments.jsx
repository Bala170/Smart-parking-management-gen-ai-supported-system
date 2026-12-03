import React, { useState } from 'react';
import { CreditCard, Smartphone, Wallet, Radio, CheckCircle2, Receipt } from 'lucide-react';
import { api } from '../../services/apiClient';
import { usePolling } from '../../hooks/usePolling';
import { useActiveSession } from '../../hooks/useActiveSession';
import { useNotifications } from '../../context/NotificationContext';
import { SessionPicker, ErrorBanner } from '../../components/parking/SessionPicker';
import { StatusBadge } from '../../components/common/StatusBadge';
import { PageSkeleton } from '../../components/common/PageSkeleton';
import { inr, fmtDateTime, fmtDuration, PAY_METHOD_LABELS } from '../../utils/format';

const card = 'bg-white rounded-3xl border border-slate-200/90 p-6 sm:p-7 shadow-[0_2px_12px_-3px_rgba(15,23,42,0.04)]';
const METHODS = [
  { id: 'UPI', label: 'UPI', icon: Smartphone },
  { id: 'CARD', label: 'Card', icon: CreditCard },
  { id: 'WALLET', label: 'Wallet', icon: Wallet },
  { id: 'FASTAG', label: 'FASTag', icon: Radio },
];

export const Payments = () => {
  const { sessions, session, select, loading, reload: reloadSessions } = useActiveSession(15000);
  const { data: payments, error, reload } = usePolling(() => api.getMyPayments(), 30000);
  const { addNotification } = useNotifications();
  const [method, setMethod] = useState('UPI');
  const [busy, setBusy] = useState(false);
  const [payError, setPayError] = useState('');
  const [receipt, setReceipt] = useState(null);

  const pay = async () => {
    setBusy(true);
    setPayError('');
    try {
      const p = await api.pay(session.id, method);
      setReceipt(p);
      addNotification({ title: `Paid ${inr(p.amount)} for ${p.vehicle_number}`, severity: 'success' });
      await Promise.all([reload(), reloadSessions()]);
    } catch (err) {
      setPayError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (loading && !payments) return <PageSkeleton label="Loading payments" />;
  const total = (payments || []).filter((p) => p.status === 'SUCCESS').reduce((s, p) => s + p.amount, 0);

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className={card}>
        <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">Payments</h1>
        <p className="text-xs text-slate-500 mt-1">Fees are calculated by the server per started hour at the bay's tariff. Pay before exit; you then have a short grace period to leave.</p>
      </div>

      <SessionPicker sessions={sessions} session={session} onSelect={select} />

      {session ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className={`${card} lg:col-span-7 space-y-4`}>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">{session.vehicle_number} · bay {session.slot_code}</h2>
              <StatusBadge status={session.payment_status} />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <Tile label="Parked for" value={fmtDuration(session.duration_minutes)} />
              <Tile label="Tariff" value={`${inr(session.hourly_rate)}/hr`} />
              <Tile label="Fee so far" value={inr(session.current_fee)} />
              <Tile label="Paid" value={inr(session.amount_paid)} />
            </div>
            <div className="p-4 rounded-2xl bg-blue-50 border border-blue-200 flex items-center justify-between">
              <span className="text-xs font-bold text-blue-900">Amount due now</span>
              <span className="text-2xl font-extrabold text-blue-900">{inr(session.amount_due)}</span>
            </div>
            {session.amount_due > 0 ? (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {METHODS.map(({ id, label, icon: Icon }) => (
                    <button key={id} onClick={() => setMethod(id)} aria-pressed={method === id}
                      className={`py-3 rounded-2xl border text-xs font-bold flex flex-col items-center gap-1 ${method === id ? 'bg-blue-600 text-white border-blue-600' : 'bg-white border-slate-200 text-slate-700 hover:border-blue-300'}`}>
                      <Icon className="w-4 h-4" /> {label}
                    </button>
                  ))}
                </div>
                {payError && <p role="alert" className="text-xs text-red-600">{payError}</p>}
                <button onClick={pay} disabled={busy} className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold rounded-2xl">
                  {busy ? 'Processing...' : `Pay ${inr(session.amount_due)} via ${PAY_METHOD_LABELS[method]}`}
                </button>
              </>
            ) : (
              <p className="text-xs text-emerald-700 flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4" /> Nothing due. Head to the exit; if you stay past the grace period the next hour is charged.</p>
            )}
          </div>
          <div className="lg:col-span-5">
            {receipt && (
              <div className={`${card} space-y-2 text-xs`}>
                <div className="flex items-center gap-2 font-bold text-emerald-700"><Receipt className="w-4 h-4" /> Payment receipt</div>
                <Row label="Receipt" value={receipt.receipt_no} />
                <Row label="Transaction" value={receipt.txn_code} />
                <Row label="Amount" value={inr(receipt.amount)} />
                <Row label="Method" value={PAY_METHOD_LABELS[receipt.method]} />
                <Row label="Paid at" value={fmtDateTime(receipt.paid_at)} />
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className={`${card} text-xs text-slate-500`}>No vehicle is parked, so nothing is due.</div>
      )}

      <div className={card}>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-bold text-slate-900">Payment history</h2>
          <span className="text-xs text-slate-500">Total paid: <strong className="text-slate-900">{inr(total)}</strong></span>
        </div>
        <ErrorBanner error={error} onRetry={reload} />
        {payments && payments.length === 0 && <p className="text-xs text-slate-500">No payments yet.</p>}
        {payments && payments.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-left text-slate-400 border-b border-slate-100">
                <tr><th className="py-2 pr-3">Receipt</th><th className="pr-3">Session</th><th className="pr-3">Vehicle</th><th className="pr-3">Method</th><th className="pr-3">Paid at</th><th className="pr-3 text-right">Amount</th><th className="text-right">Status</th></tr>
              </thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={p.id} className="border-b border-slate-50">
                    <td className="py-2.5 pr-3 font-mono">{p.receipt_no}</td>
                    <td className="pr-3 font-mono">{p.session_code}</td>
                    <td className="pr-3 font-mono">{p.vehicle_number}</td>
                    <td className="pr-3">{PAY_METHOD_LABELS[p.method] || p.method}</td>
                    <td className="pr-3">{fmtDateTime(p.paid_at)}</td>
                    <td className="pr-3 text-right font-bold">{inr(p.amount)}</td>
                    <td className="text-right"><StatusBadge status={p.status} /></td>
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

const Tile = ({ label, value }) => (
  <div className="p-3 rounded-2xl bg-slate-50 border border-slate-100">
    <span className="text-slate-400 block text-[11px]">{label}</span>
    <span className="font-extrabold text-slate-900">{value}</span>
  </div>
);

const Row = ({ label, value }) => (
  <div className="flex justify-between py-1 border-b border-slate-100"><span className="text-slate-400">{label}</span><span className="font-mono font-semibold">{value || '—'}</span></div>
);
