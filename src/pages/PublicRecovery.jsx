import React from 'react';
import { Link } from 'react-router-dom';
import { Radio, ArrowLeft } from 'lucide-react';
import { LostTokenRecovery } from './user/LostTokenRecovery';

// Public (no login) entry point for a driver who lost their phone or token.
export const PublicRecovery = () => (
  <main id="main-content" className="min-h-[100dvh] bg-slate-50 p-4 sm:p-8">
    <div className="max-w-2xl mx-auto flex items-center justify-between mb-6">
      <div className="flex items-center gap-2.5">
        <div className="w-9 h-9 rounded-lg bg-blue-600 text-white flex items-center justify-center">
          <Radio className="w-5 h-5" strokeWidth={1.8} />
        </div>
        <span className="font-extrabold text-slate-900 tracking-tight">Parkwise</span>
      </div>
      <Link to="/login" className="text-xs font-bold text-blue-600 hover:underline flex items-center gap-1">
        <ArrowLeft className="w-3.5 h-3.5" /> Back to sign in
      </Link>
    </div>
    <LostTokenRecovery />
  </main>
);
