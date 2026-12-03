import React, { useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { Radio, Lock, Mail, ArrowRight, User, Shield, KeyRound } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

// Seeded development accounts (created by `python -m app.seed --demo`). Hidden in production builds.
const DEMO_ACCOUNTS = import.meta.env.DEV || import.meta.env.VITE_SHOW_DEMO_ACCOUNTS === 'true'
  ? [
      { label: 'Vehicle Owner', hint: 'driver@parkwise.local', email: 'driver@parkwise.local', password: 'Driver@12345', icon: User, tone: 'text-blue-600' },
      { label: 'Admin Operator', hint: 'admin@parkwise.local', email: 'admin@parkwise.local', password: 'Admin@12345', icon: Shield, tone: 'text-amber-600' },
    ]
  : [];

export const Login = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const { login, loading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const goHome = (u) => {
    const from = location.state?.from;
    const home = u.role === 'admin' ? '/admin/dashboard' : '/user/dashboard';
    const allowed = from && (u.role === 'admin' ? from.startsWith('/admin') : from.startsWith('/user'));
    navigate(allowed ? from : home, { replace: true });
  };

  const signIn = async (e, creds) => {
    e?.preventDefault();
    setError('');
    try {
      const u = await login(creds?.email ?? email.trim(), creds?.password ?? password);
      goHome(u);
    } catch (err) {
      setError(err.message || 'Login failed. Please verify your credentials.');
    }
  };

  return (
    <main id="main-content" className="min-h-[100dvh] bg-slate-50 flex flex-col justify-center items-center p-4">
      <a href="#main-content" className="skip-link">Skip to sign in</a>
      <div className="w-full max-w-md">
        <div className="text-left mb-6">
          <div className="inline-flex items-center justify-center w-11 h-11 rounded-lg bg-blue-600 text-white mb-4">
            <Radio className="w-6 h-6" strokeWidth={1.8} />
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">Parkwise</h1>
          <p className="text-sm text-slate-600 mt-1 max-w-sm leading-relaxed">
            Smart parking near busy public destinations
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 sm:p-7">
          <h2 className="text-sm font-bold text-slate-900 mb-5">Sign in to your account</h2>

          {error && (
            <div role="alert" className="mb-4 p-3.5 bg-red-50 border border-red-200 text-red-700 text-xs rounded-2xl flex items-center gap-2.5">
              <span className="w-2 h-2 rounded-full bg-red-600 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={signIn} className="space-y-4">
            <div>
              <label htmlFor="email" className="block text-xs font-bold text-slate-700 mb-1.5">Email</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-4 top-3.5" />
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full pl-11 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-1 focus:ring-blue-600 transition-all font-medium"
                />
              </div>
            </div>

            <div>
              <label htmlFor="password" className="block text-xs font-bold text-slate-700 mb-1.5">Password</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-4 top-3.5" />
                <input
                  id="password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-11 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-1 focus:ring-blue-600 transition-all font-medium"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 px-4 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-bold rounded-2xl transition-all shadow-md shadow-blue-500/25 flex items-center justify-center gap-2 cursor-pointer active:scale-95"
            >
              <span>{loading ? 'Signing in...' : 'Sign In'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <Link
            to="/recover"
            className="mt-4 flex items-center justify-center gap-1.5 text-xs font-bold text-slate-600 hover:text-blue-600"
          >
            <KeyRound className="w-3.5 h-3.5" /> Lost your parking token? Recover it here
          </Link>

          {DEMO_ACCOUNTS.length > 0 && (
            <div className="mt-6 pt-5 border-t border-slate-100">
              <span className="block text-[10.5px] font-bold uppercase tracking-wider text-slate-400 text-center mb-3">
                Seeded demo accounts (development)
              </span>
              <div className="grid grid-cols-2 gap-2.5">
                {DEMO_ACCOUNTS.map(({ label, hint, icon: Icon, tone, ...creds }) => (
                  <button
                    key={label}
                    type="button"
                    disabled={loading}
                    onClick={(e) => signIn(e, creds)}
                    className="p-3 bg-slate-50 hover:bg-blue-50/50 hover:border-blue-200 border border-slate-200/80 rounded-2xl text-left cursor-pointer transition-all active:scale-95"
                  >
                    <div className="flex items-center gap-1.5">
                      <Icon className={`w-3.5 h-3.5 ${tone}`} />
                      <span className="text-xs font-bold text-slate-900">{label}</span>
                    </div>
                    <div className="text-[10.5px] text-slate-500 mt-0.5 truncate">{hint}</div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="text-center mt-6 text-xs text-slate-500">
          <span>New to Parkwise? </span>
          <Link to="/register" className="text-blue-600 hover:underline font-bold">
            Create an account
          </Link>
        </div>
      </div>
    </main>
  );
};
