import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Radio, ShieldCheck, ArrowRight } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../services/apiClient';

const inputCls =
  'w-full text-xs px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-1 focus:ring-blue-600 outline-none';

export const Register = () => {
  const [form, setForm] = useState({
    name: '', email: '', phone: '', password: '', confirm: '',
    vehicleNumber: '', model: '', type: 'Two-Wheeler', color: '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { register } = useAuth();
  const navigate = useNavigate();
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (form.password !== form.confirm) {
      setError('Passwords do not match');
      return;
    }
    if (form.vehicleNumber && !form.model) {
      setError('Enter the vehicle model too, or leave the vehicle section empty');
      return;
    }
    setBusy(true);
    try {
      await register({ full_name: form.name.trim(), email: form.email.trim(), phone: form.phone.trim(), password: form.password });
      if (form.vehicleNumber.trim()) {
        try {
          await api.createVehicle({
            vehicle_number: form.vehicleNumber.trim(), model: form.model.trim(), type: form.type, color: form.color.trim() || null,
          });
        } catch (vehErr) {
          // Account exists; let the user fix the vehicle on the vehicles page.
          navigate('/user/vehicles', { replace: true, state: { notice: `Account created. Vehicle not added: ${vehErr.message}` } });
          return;
        }
      }
      navigate('/user/dashboard', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main id="main-content" className="min-h-[100dvh] bg-slate-50 flex flex-col justify-center items-center p-4">
      <a href="#main-content" className="skip-link">Skip to registration</a>
      <div className="w-full max-w-lg">
        <div className="text-left mb-5">
          <div className="inline-flex items-center justify-center w-11 h-11 rounded-lg bg-blue-600 text-white mb-3">
            <Radio className="w-6 h-6" strokeWidth={1.8} />
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">Create your Parkwise account</h1>
          <p className="text-sm text-slate-600 mt-1">Register once, then park with RFID, a QR token, or a delegated pass.</p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 sm:p-7">
          {error && (
            <div role="alert" className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl">{error}</div>
          )}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="r-name" className="block text-xs font-semibold text-slate-700 mb-1">Full name</label>
                <input id="r-name" required minLength={2} autoComplete="name" value={form.name} onChange={set('name')} className={inputCls} />
              </div>
              <div>
                <label htmlFor="r-phone" className="block text-xs font-semibold text-slate-700 mb-1">Mobile number</label>
                <input id="r-phone" required type="tel" autoComplete="tel" placeholder="+91 98401 23456" value={form.phone} onChange={set('phone')} className={inputCls} />
              </div>
            </div>
            <div>
              <label htmlFor="r-email" className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
              <input id="r-email" required type="email" autoComplete="email" value={form.email} onChange={set('email')} className={inputCls} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="r-pass" className="block text-xs font-semibold text-slate-700 mb-1">Password (8+ characters)</label>
                <input id="r-pass" required type="password" minLength={8} autoComplete="new-password" value={form.password} onChange={set('password')} className={inputCls} />
              </div>
              <div>
                <label htmlFor="r-confirm" className="block text-xs font-semibold text-slate-700 mb-1">Confirm password</label>
                <input id="r-confirm" required type="password" minLength={8} autoComplete="new-password" value={form.confirm} onChange={set('confirm')} className={inputCls} />
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100">
              <span className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">Vehicle (optional, can add later)</span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
                <div>
                  <label htmlFor="r-plate" className="block text-xs font-semibold text-slate-700 mb-1">Registration number</label>
                  <input id="r-plate" placeholder="TN-09-BK-4821" value={form.vehicleNumber} onChange={set('vehicleNumber')} className={inputCls + ' font-mono uppercase'} />
                </div>
                <div>
                  <label htmlFor="r-model" className="block text-xs font-semibold text-slate-700 mb-1">Model</label>
                  <input id="r-model" placeholder="Honda CB350 / Nexon EV" value={form.model} onChange={set('model')} className={inputCls} />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="r-type" className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
                  <select id="r-type" value={form.type} onChange={set('type')} className={inputCls}>
                    <option value="Two-Wheeler">Two-Wheeler</option>
                    <option value="Four-Wheeler">Four-Wheeler</option>
                    <option value="Four-Wheeler (EV)">Four-Wheeler (EV)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="r-color" className="block text-xs font-semibold text-slate-700 mb-1">Colour</label>
                  <input id="r-color" value={form.color} onChange={set('color')} className={inputCls} />
                </div>
              </div>
            </div>

            <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-[11px] text-blue-900 flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
              <p>Each vehicle gets an RFID tag ID. It works at the gates once the operator verifies it. Your mobile number is used for lost-token recovery OTPs.</p>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>{busy ? 'Creating account...' : 'Create account'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>

        <div className="text-center mt-6 text-xs text-slate-500">
          Already registered?{' '}
          <Link to="/login" className="text-blue-600 hover:underline font-medium">Sign in</Link>
        </div>
      </div>
    </main>
  );
};
