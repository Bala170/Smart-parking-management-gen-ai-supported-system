import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { User, Lock, Car } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../services/apiClient';
import { usePolling } from '../../hooks/usePolling';
import { useNotifications } from '../../context/NotificationContext';
import { StatusBadge } from '../../components/common/StatusBadge';
import { fmtDateTime } from '../../utils/format';

const card = 'bg-white rounded-3xl border border-slate-200/90 p-6 sm:p-7 shadow-[0_2px_12px_-3px_rgba(15,23,42,0.04)]';
const input = 'w-full text-xs px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-1 focus:ring-blue-600 outline-none';

export const UserProfile = () => {
  const { user, refreshUser } = useAuth();
  const { showToast } = useNotifications();
  const { data: vehicles } = usePolling(() => (user?.role === 'user' ? api.getVehicles() : Promise.resolve([])), 0, [user?.role]);
  const [profile, setProfile] = useState({ full_name: user?.fullName || '', phone: user?.phone || '' });
  const [pw, setPw] = useState({ current_password: '', new_password: '', confirm: '' });
  const [profileMsg, setProfileMsg] = useState(null);
  const [pwMsg, setPwMsg] = useState(null);
  const [busy, setBusy] = useState('');

  const saveProfile = async (e) => {
    e.preventDefault();
    setBusy('profile');
    setProfileMsg(null);
    try {
      await api.updateMe({ full_name: profile.full_name.trim(), phone: profile.phone.trim() });
      await refreshUser();
      setProfileMsg({ ok: true, text: 'Profile updated' });
      showToast('Profile updated', 'success');
    } catch (err) {
      setProfileMsg({ ok: false, text: err.message });
    } finally {
      setBusy('');
    }
  };

  const changePassword = async (e) => {
    e.preventDefault();
    setPwMsg(null);
    if (pw.new_password !== pw.confirm) {
      setPwMsg({ ok: false, text: 'New passwords do not match' });
      return;
    }
    setBusy('pw');
    try {
      await api.changePassword({ current_password: pw.current_password, new_password: pw.new_password });
      setPw({ current_password: '', new_password: '', confirm: '' });
      setPwMsg({ ok: true, text: 'Password changed' });
    } catch (err) {
      setPwMsg({ ok: false, text: err.message });
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className={`${card} flex items-center gap-4`}>
        <div className="w-14 h-14 rounded-2xl bg-blue-600 text-white flex items-center justify-center text-xl font-extrabold">
          {(user?.fullName || '?').charAt(0).toUpperCase()}
        </div>
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">{user?.fullName}</h1>
          <p className="text-xs text-slate-500">{user?.email} · <span className="capitalize">{user?.role === 'admin' ? 'Operator / Admin' : 'Driver'}</span> · member since {fmtDateTime(user?.createdAt)}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <form onSubmit={saveProfile} className={`${card} space-y-3.5`}>
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2"><User className="w-4 h-4" /> Personal details</h2>
          <div>
            <label htmlFor="p-name" className="block text-xs font-semibold text-slate-700 mb-1">Full name</label>
            <input id="p-name" required minLength={2} value={profile.full_name} onChange={(e) => setProfile({ ...profile, full_name: e.target.value })} className={input} />
          </div>
          <div>
            <label htmlFor="p-phone" className="block text-xs font-semibold text-slate-700 mb-1">Mobile (used for recovery OTPs)</label>
            <input id="p-phone" type="tel" value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} className={input} />
          </div>
          <div>
            <label htmlFor="p-email" className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
            <input id="p-email" disabled value={user?.email || ''} className={`${input} opacity-60`} />
          </div>
          {profileMsg && <p role="status" className={`text-xs ${profileMsg.ok ? 'text-emerald-700' : 'text-red-600'}`}>{profileMsg.text}</p>}
          <button type="submit" disabled={busy === 'profile'} className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-bold rounded-xl">
            {busy === 'profile' ? 'Saving...' : 'Save details'}
          </button>
        </form>

        <form onSubmit={changePassword} className={`${card} space-y-3.5`}>
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2"><Lock className="w-4 h-4" /> Change password</h2>
          <div>
            <label htmlFor="p-cur" className="block text-xs font-semibold text-slate-700 mb-1">Current password</label>
            <input id="p-cur" type="password" required autoComplete="current-password" value={pw.current_password} onChange={(e) => setPw({ ...pw, current_password: e.target.value })} className={input} />
          </div>
          <div>
            <label htmlFor="p-new" className="block text-xs font-semibold text-slate-700 mb-1">New password (8+ characters)</label>
            <input id="p-new" type="password" required minLength={8} autoComplete="new-password" value={pw.new_password} onChange={(e) => setPw({ ...pw, new_password: e.target.value })} className={input} />
          </div>
          <div>
            <label htmlFor="p-conf" className="block text-xs font-semibold text-slate-700 mb-1">Confirm new password</label>
            <input id="p-conf" type="password" required minLength={8} autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} className={input} />
          </div>
          {pwMsg && <p role="status" className={`text-xs ${pwMsg.ok ? 'text-emerald-700' : 'text-red-600'}`}>{pwMsg.text}</p>}
          <button type="submit" disabled={busy === 'pw'} className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-bold rounded-xl">
            {busy === 'pw' ? 'Updating...' : 'Change password'}
          </button>
        </form>
      </div>

      {user?.role === 'user' && (
        <div className={card}>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2"><Car className="w-4 h-4" /> Registered vehicles</h2>
            <Link to="/user/vehicles" className="text-xs text-blue-600 font-bold">Manage →</Link>
          </div>
          {(vehicles || []).length === 0 ? (
            <p className="text-xs text-slate-500">No vehicles registered.</p>
          ) : (
            <div className="space-y-2">
              {vehicles.map((v) => (
                <div key={v.id} className="flex items-center justify-between text-xs p-3 rounded-2xl bg-slate-50 border border-slate-100">
                  <span><strong className="font-mono">{v.vehicle_number}</strong> · {v.model} · {v.type}</span>
                  <span className="flex gap-1.5"><StatusBadge status={v.parking_status} /><StatusBadge status={v.rfid_status} showDot={false} /></span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
