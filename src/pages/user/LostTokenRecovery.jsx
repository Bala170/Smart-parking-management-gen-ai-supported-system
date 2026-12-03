import React, { useEffect, useState } from 'react';
import { KeyRound, CheckCircle2, ArrowRight, Phone, Car, RefreshCw, AlertTriangle } from 'lucide-react';
import { api } from '../../services/apiClient';
import { QRCodeCard } from '../../components/common/QRCodeCard';
import { CountdownTimer } from '../../components/common/CountdownTimer';
import { useNotifications } from '../../context/NotificationContext';
import { useAuth } from '../../context/AuthContext';

const card = 'bg-white rounded-3xl border border-slate-200/90 p-6 sm:p-7 shadow-[0_2px_12px_-3px_rgba(15,23,42,0.04)]';
const STEPS = [
  { step: 1, label: 'Identify' },
  { step: 2, label: 'Verify OTP' },
  { step: 3, label: 'Recovery pass' },
];

export const LostTokenRecovery = () => {
  const { user } = useAuth();
  const { showToast } = useNotifications();
  const [step, setStep] = useState(1);
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [mobile, setMobile] = useState(user?.phone || '');
  const [challenge, setChallenge] = useState(null);
  const [otp, setOtp] = useState('');
  const [credential, setCredential] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Signed-in drivers: prefill the plate of their parked vehicle.
  useEffect(() => {
    if (user?.role !== 'user') return;
    api.getActiveSessions().then((list) => list[0] && setVehicleNumber((v) => v || list[0].vehicle_number)).catch(() => {});
  }, [user]);

  const requestOtp = async (e) => {
    e?.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await api.requestRecovery(vehicleNumber.trim(), mobile.trim());
      setChallenge(res);
      setOtp('');
      setStep(2);
      showToast(res.message, 'info');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const verify = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const cred = await api.verifyRecovery(challenge.recovery_id, otp.trim());
      setCredential(cred);
      setStep(3);
      showToast('Recovery pass issued. Old tokens are revoked.', 'success');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const reset = () => {
    setStep(1);
    setChallenge(null);
    setCredential(null);
    setOtp('');
    setError('');
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className={card}>
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700">
            <KeyRound className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">Recover your parking token</h1>
            <p className="text-xs text-slate-500 mt-0.5">Verify with an OTP sent to the owner's registered mobile and get a single-use exit pass</p>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2 mt-6 pt-5 border-t border-slate-100">
          {STEPS.map((item) => (
            <div key={item.step} className="flex flex-col items-center text-center">
              <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold ${
                step === item.step ? 'bg-blue-600 text-white' : step > item.step ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-400'
              }`}>
                {step > item.step ? <CheckCircle2 className="w-4.5 h-4.5" /> : item.step}
              </div>
              <span className={`text-[10.5px] mt-2 font-semibold ${step === item.step ? 'text-blue-700' : 'text-slate-500'}`}>{item.label}</span>
            </div>
          ))}
        </div>
      </div>

      {error && (
        <div role="alert" className="p-4 bg-red-50 border border-red-200 rounded-2xl text-red-700 text-xs flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0" /> <span>{error}</span>
        </div>
      )}

      {step === 1 && (
        <div className={`${card} space-y-5`}>
          <div>
            <h3 className="text-sm font-bold text-slate-900">Step 1: Identify the parked vehicle</h3>
            <p className="text-xs text-slate-500 mt-0.5">Enter the vehicle number and the mobile number registered to its owner.</p>
          </div>
          <form onSubmit={requestOtp} className="space-y-4">
            <div>
              <label htmlFor="rec-plate" className="block text-xs font-bold text-slate-700 mb-1.5">Vehicle number</label>
              <div className="relative">
                <Car className="w-4 h-4 text-slate-400 absolute left-4 top-3.5" />
                <input id="rec-plate" required value={vehicleNumber} onChange={(e) => setVehicleNumber(e.target.value)} placeholder="TN-09-BK-4821"
                  className="w-full font-mono uppercase pl-11 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:ring-1 focus:ring-blue-600 font-bold" />
              </div>
            </div>
            <div>
              <label htmlFor="rec-phone" className="block text-xs font-bold text-slate-700 mb-1.5">Registered mobile number</label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-400 absolute left-4 top-3.5" />
                <input id="rec-phone" required type="tel" value={mobile} onChange={(e) => setMobile(e.target.value)} placeholder="+91 98401 23456"
                  className="w-full pl-11 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-900 focus:bg-white focus:outline-none focus:ring-1 focus:ring-blue-600 font-mono font-bold" />
              </div>
            </div>
            <div className="p-3.5 bg-blue-50/80 border border-blue-200/90 rounded-2xl text-[11px] text-blue-900 leading-relaxed">
              Both must match an active parking session. Requests are rate-limited and every attempt is logged.
            </div>
            <button type="submit" disabled={loading}
              className="w-full py-3 px-4 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-bold rounded-2xl flex items-center justify-center gap-2 cursor-pointer">
              <span>{loading ? 'Checking...' : 'Send OTP'}</span> <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}

      {step === 2 && challenge && (
        <div className={`${card} space-y-5`}>
          <div>
            <h3 className="text-sm font-bold text-slate-900">Step 2: Enter the OTP</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              A 6-digit code was sent to {challenge.masked_phone} for {challenge.vehicle_number} (session {challenge.session_code}, bay {challenge.slot_code}).
            </p>
          </div>
          {challenge.dev_otp && (
            <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-2xl text-[11px] text-amber-900">
              Development mode (no SMS gateway configured): your OTP is <strong className="font-mono">{challenge.dev_otp}</strong>
            </div>
          )}
          <form onSubmit={verify} className="space-y-4">
            <div>
              <label htmlFor="rec-otp" className="block text-xs font-bold text-slate-700 mb-1.5">6-digit OTP</label>
              <input id="rec-otp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} minLength={6} required value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                className="w-full text-center tracking-widest text-xl font-mono font-extrabold py-3 bg-slate-50 border border-slate-200 rounded-2xl text-slate-900 focus:bg-white focus:ring-1 focus:ring-blue-600 outline-none" />
            </div>
            <div className="flex items-center justify-between text-xs">
              <button type="button" onClick={requestOtp} disabled={loading} className="text-blue-600 font-bold hover:underline flex items-center gap-1 cursor-pointer">
                <RefreshCw className="w-3.5 h-3.5" /> <span>Send a new OTP</span>
              </button>
              <span className="text-slate-500">Expires <CountdownTimer targetDate={challenge.expires_at} compact /></span>
            </div>
            <button type="submit" disabled={loading || otp.length !== 6}
              className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold rounded-2xl flex items-center justify-center gap-2 cursor-pointer">
              <span>{loading ? 'Verifying...' : 'Verify & issue recovery pass'}</span> <ArrowRight className="w-4 h-4" />
            </button>
            <button type="button" onClick={reset} className="w-full text-xs text-slate-500 hover:text-slate-800">Start over</button>
          </form>
        </div>
      )}

      {step === 3 && credential && (
        <div className="space-y-5">
          <div className="bg-emerald-50 border border-emerald-200 rounded-3xl p-5 text-center">
            <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center mx-auto mb-3"><CheckCircle2 className="w-7 h-7" /></div>
            <h3 className="text-sm font-extrabold text-emerald-950">Recovery pass issued</h3>
            <p className="text-xs text-emerald-800 mt-1">
              Previous tokens for {credential.session_code} no longer work. Pay any amount due, then present this pass at the exit gate.
            </p>
          </div>
          <div className={`${card} text-center space-y-5`}>
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Single-use recovery pass</span>
              <CountdownTimer targetDate={credential.valid_until} initialMinutes={credential.valid_minutes} />
            </div>
            <QRCodeCard
              value={credential.qr_payload}
              title="Recovery credential"
              tokenId={credential.token_code}
              vehicleNumber={credential.vehicle_number}
              slot={credential.slot_code}
              validUntil={credential.valid_until}
            />
            <div className="pt-4 border-t border-slate-100 flex items-center justify-between">
              <button onClick={reset} className="text-xs text-slate-500 font-semibold hover:underline cursor-pointer">Start another recovery</button>
              <button onClick={() => window.print()} className="py-2 px-4 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl cursor-pointer">Print pass</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
