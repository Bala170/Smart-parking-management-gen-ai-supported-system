import React, { useState, useEffect, useRef } from 'react';
import { Clock } from 'lucide-react';

const secondsUntil = (targetDate, initialMinutes) =>
  targetDate
    ? Math.max(0, Math.floor((new Date(targetDate).getTime() - Date.now()) / 1000))
    : initialMinutes * 60;

export const CountdownTimer = ({ targetDate, initialMinutes = 60, onExpire, compact = false }) => {
  const [timeLeft, setTimeLeft] = useState(() => secondsUntil(targetDate, initialMinutes));
  const expireRef = useRef(onExpire);
  expireRef.current = onExpire;

  useEffect(() => {
    // Recompute against the wall clock each tick so the timer stays correct
    // when the tab sleeps, and resets when a new targetDate arrives.
    setTimeLeft(secondsUntil(targetDate, initialMinutes));
    const startedAt = Date.now();
    const initial = secondsUntil(targetDate, initialMinutes);
    let fired = false;
    const id = setInterval(() => {
      const left = targetDate ? secondsUntil(targetDate) : Math.max(0, initial - Math.floor((Date.now() - startedAt) / 1000));
      setTimeLeft(left);
      if (left <= 0) {
        clearInterval(id);
        if (!fired) { fired = true; expireRef.current?.(); }
      }
    }, 1000);
    return () => clearInterval(id);
  }, [targetDate, initialMinutes]);

  const hours = Math.floor(timeLeft / 3600);
  const minutes = Math.floor((timeLeft % 3600) / 60);
  const seconds = timeLeft % 60;
  const text = `${hours > 0 ? `${hours}h ` : ''}${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;

  if (compact) {
    return <span className={`font-mono font-bold ${timeLeft < 60 ? 'text-red-600' : 'text-slate-700'}`}>{timeLeft > 0 ? `in ${text}` : 'expired'}</span>;
  }

  const isLow = timeLeft < 300;
  return (
    <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-mono font-medium border ${
      isLow ? 'bg-red-50 text-red-700 border-red-200' : 'bg-amber-50 text-amber-800 border-amber-200'
    }`}>
      <Clock className="w-3.5 h-3.5" />
      <span>{timeLeft > 0 ? 'Expires in:' : 'Expired'}</span>
      {timeLeft > 0 && <span className="font-bold">{text}</span>}
    </div>
  );
};
