import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { QrCode, Share2, KeyRound, RefreshCw, Info } from 'lucide-react';
import { api } from '../../services/apiClient';
import { useActiveSession } from '../../hooks/useActiveSession';
import { QRCodeCard } from '../../components/common/QRCodeCard';
import { StatusBadge } from '../../components/common/StatusBadge';
import { SessionPicker, NoActiveSession, ErrorBanner } from '../../components/parking/SessionPicker';
import { PageSkeleton } from '../../components/common/PageSkeleton';
import { useNotifications } from '../../context/NotificationContext';
import { fmtDateTime } from '../../utils/format';

const card = 'bg-white rounded-3xl border border-slate-200/90 p-6 sm:p-7 shadow-[0_2px_12px_-3px_rgba(15,23,42,0.04),0_8px_24px_-4px_rgba(15,23,42,0.02)]';

export const DigitalToken = () => {
  const { sessions, session, select, loading: sessionLoading, error: sessionError } = useActiveSession(30000);
  const [token, setToken] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [showQr, setShowQr] = useState(true);
  const { showToast, addNotification } = useNotifications();
  const sessionId = session?.id;

  useEffect(() => {
    if (!sessionId) return undefined;
    let alive = true;
    setToken(null);
    setError(null);
    const load = () =>
      api.getSessionToken(sessionId).then((t) => alive && setToken(t)).catch((e) => alive && setError(e));
    load();
    // Re-check periodically: the token becomes USED when the gate releases the vehicle.
    const id = setInterval(load, 20000);
    return () => { alive = false; clearInterval(id); };
  }, [sessionId]);

  const regenerate = async () => {
    if (!window.confirm('Issue a new token? The current QR will stop working immediately.')) return;
    setBusy(true);
    try {
      setToken(await api.regenerateToken(sessionId));
      addNotification({ title: 'New exit token issued', severity: 'success' });
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const share = () => {
    const text = `Parkwise exit token ${token.token_code} for ${token.vehicle_number}`;
    if (navigator.share) {
      navigator.share({ title: 'Parking exit token', text }).catch(() => {});
    } else {
      navigator.clipboard?.writeText(text).then(() => showToast('Token copied to clipboard', 'info'));
    }
  };

  if (sessionLoading) return <PageSkeleton label="Loading your exit token" />;
  if (!session) {
    return (
      <div className="max-w-4xl mx-auto space-y-4">
        <ErrorBanner error={sessionError} />
        <NoActiveSession message="An exit token is issued for each active parking session." />
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <SessionPicker sessions={sessions} session={session} onSelect={select} />
      <div className={`${card} flex flex-col sm:flex-row sm:items-center justify-between gap-4`}>
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">Digital exit token</h1>
            {token && <StatusBadge status={token.status} />}
          </div>
          <p className="text-xs text-slate-500 mt-1">Signed, single-use QR credential for {session.session_code}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => setShowQr(!showQr)} className="py-2.5 px-3.5 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded-2xl text-xs font-bold flex items-center gap-1.5">
            <QrCode className="w-4 h-4" /> <span>{showQr ? 'Hide QR' : 'Show QR'}</span>
          </button>
          <button onClick={share} disabled={!token} className="py-2.5 px-3.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-2xl text-xs font-bold flex items-center gap-1.5">
            <Share2 className="w-4 h-4" /> <span>Share</span>
          </button>
          <button onClick={regenerate} disabled={busy} className="py-2.5 px-3.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-2xl text-xs font-bold flex items-center gap-1.5">
            <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} /> <span>Re-issue</span>
          </button>
          <Link to="/user/recovery" className="py-2.5 px-3.5 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200/80 rounded-2xl text-xs font-bold flex items-center gap-1.5">
            <KeyRound className="w-4 h-4" /> <span>Lost it?</span>
          </Link>
        </div>
      </div>

      <ErrorBanner error={error} />

      {token ? (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
          <div className="md:col-span-5">
            {showQr && (
              <QRCodeCard
                value={token.qr_payload}
                title="Exit credential"
                tokenId={token.token_code}
                vehicleNumber={token.vehicle_number}
                slot={token.slot_code}
                validUntil={token.valid_until}
                status={token.status}
              />
            )}
          </div>
          <div className="md:col-span-7 space-y-4">
            <div className={`${card} space-y-4`}>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 pb-2 border-b border-slate-100">Credential details</h3>
              <div className="space-y-3 text-xs">
                <Row label="Token" value={token.token_code} mono />
                <Row label="Session" value={token.session_code} mono />
                <Row label="Vehicle" value={`${token.vehicle_number} · ${token.vehicle_model || ''}`} />
                <Row label="Bay" value={token.slot_code} />
                <Row label="Issued" value={fmtDateTime(token.created_at)} />
                <Row label="Valid until" value={fmtDateTime(token.valid_until)} />
              </div>
              <div className="p-4 bg-blue-50/80 border border-blue-200/90 rounded-2xl text-xs text-blue-900 space-y-1.5">
                <div className="flex items-center gap-2 font-bold"><Info className="w-4 h-4 text-blue-700 shrink-0" /> How to exit</div>
                <p className="text-[11px] leading-relaxed text-blue-800">
                  Pay any amount due, then show this QR at {session.exit_gate_assigned}. The gate checks the signature,
                  that the token is unused and that payment is settled, then opens. The token cannot be reused.
                </p>
              </div>
            </div>
            <div className="p-4 bg-slate-100/90 rounded-2xl border border-slate-200/90 text-[11px] text-slate-600">
              <span className="font-bold text-slate-800 block">Security</span>
              Anyone holding this QR can attempt an exit. If you lose your phone or think the QR was copied, re-issue it or use Lost Token Recovery; older tokens stop working.
            </div>
          </div>
        </div>
      ) : (
        !error && <PageSkeleton label="Issuing token" />
      )}
    </div>
  );
};

const Row = ({ label, value, mono }) => (
  <div className="flex justify-between py-1.5 border-b border-slate-100 gap-4">
    <span className="text-slate-400 font-medium">{label}</span>
    <span className={`font-semibold text-slate-900 text-right ${mono ? 'font-mono' : ''}`}>{value || '—'}</span>
  </div>
);
