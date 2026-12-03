import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export const Unauthorized = () => {
  const { isAdmin, logout } = useAuth();
  return (
    <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center p-4 text-center">
      <div className="w-16 h-16 rounded-2xl bg-red-600/20 border border-red-500/30 flex items-center justify-center text-red-400 mb-4">
        <ShieldAlert className="w-8 h-8" />
      </div>
      <h1 className="text-3xl font-extrabold text-white tracking-tight mb-2">403 Access restricted</h1>
      <p className="text-xs text-slate-400 max-w-sm mb-6">
        Your account does not have permission to open this page. Operator pages need an administrator account.
      </p>
      <div className="flex items-center gap-3">
        <Link
          to={isAdmin ? '/admin/dashboard' : '/user/dashboard'}
          className="py-2.5 px-4 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-semibold transition-colors"
        >
          Back to my dashboard
        </Link>
        <Link
          to="/login"
          onClick={logout}
          className="py-2.5 px-4 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-semibold transition-colors"
        >
          Sign in as a different user
        </Link>
      </div>
    </div>
  );
};
