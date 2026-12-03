import React from 'react';
import { Link } from 'react-router-dom';
import { Car, ParkingSquare } from 'lucide-react';

/** Lets a driver with several parked vehicles pick which session a page acts on. */
export const SessionPicker = ({ sessions, session, onSelect }) => {
  if (!sessions || sessions.length < 2) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span className="font-semibold text-slate-500">Vehicle:</span>
      {sessions.map((s) => (
        <button
          key={s.id}
          onClick={() => onSelect(s.id)}
          aria-pressed={s.id === session?.id}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full border font-mono font-bold transition ${
            s.id === session?.id ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-700 border-slate-200 hover:border-blue-300'
          }`}
        >
          <Car className="w-3.5 h-3.5" /> {s.vehicle_number} · {s.slot_code}
        </button>
      ))}
    </div>
  );
};

export const NoActiveSession = ({ message = 'You have no vehicle parked right now.' }) => (
  <div className="bg-white rounded-3xl border border-dashed border-slate-300 p-8 text-center">
    <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto mb-3">
      <ParkingSquare className="w-6 h-6" />
    </div>
    <h3 className="text-sm font-bold text-slate-900">No active parking session</h3>
    <p className="text-xs text-slate-500 mt-1 mb-4">{message}</p>
    <Link to="/user/parking" className="inline-block py-2 px-4 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold">
      Park a vehicle
    </Link>
  </div>
);

export const ErrorBanner = ({ error, onRetry }) =>
  error ? (
    <div role="alert" className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl flex items-center justify-between gap-3">
      <span>{error.message || String(error)}</span>
      {onRetry && (
        <button onClick={onRetry} className="font-bold underline cursor-pointer">Retry</button>
      )}
    </div>
  ) : null;
