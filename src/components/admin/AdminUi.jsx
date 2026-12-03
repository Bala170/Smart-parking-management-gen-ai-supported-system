import React from 'react';

export const card = 'bg-white rounded-3xl border border-slate-200/90 p-6 shadow-[0_2px_12px_-3px_rgba(15,23,42,0.04)]';
export const inputCls = 'text-xs px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-1 focus:ring-blue-600 outline-none';
export const btn = {
  primary: 'py-2 px-3.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold',
  dark: 'py-2 px-3.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white rounded-xl text-xs font-bold',
  ghost: 'py-1.5 px-3 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-800 rounded-xl text-xs font-bold',
  danger: 'py-1.5 px-3 bg-red-50 hover:bg-red-100 disabled:opacity-50 text-red-700 rounded-xl text-xs font-bold',
  success: 'py-1.5 px-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold',
};

export const PageHeader = ({ title, subtitle, children }) => (
  <div className={`${card} flex flex-col sm:flex-row sm:items-center justify-between gap-4`}>
    <div>
      <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">{title}</h1>
      {subtitle && <p className="text-xs text-slate-500 mt-1">{subtitle}</p>}
    </div>
    {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
  </div>
);

/** columns: [{ key, label, render?, className? }] */
export const DataTable = ({ columns, rows, empty = 'No records.', rowKey = 'id' }) => {
  if (!rows) return <p className="text-xs text-slate-500 py-4">Loading...</p>;
  if (rows.length === 0) return <p className="text-xs text-slate-500 py-6 text-center">{empty}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead className="text-left text-slate-400 border-b border-slate-100">
          <tr>{columns.map((c) => <th key={c.key} className={`py-2 pr-3 font-semibold ${c.className || ''}`}>{c.label}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r[rowKey]} className="border-b border-slate-50 hover:bg-slate-50/60 align-top">
              {columns.map((c) => <td key={c.key} className={`py-2.5 pr-3 ${c.className || ''}`}>{c.render ? c.render(r) : r[c.key] ?? '—'}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export const Kpi = ({ label, value, sub, tone = 'slate', icon: Icon }) => {
  const tones = {
    slate: 'text-slate-900', blue: 'text-blue-700', green: 'text-emerald-700', amber: 'text-amber-700', red: 'text-red-700',
  };
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4">
      <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-500">
        <span>{label}</span>{Icon && <Icon className="w-4 h-4 text-slate-400" />}
      </div>
      <div className={`text-2xl font-extrabold mt-1.5 ${tones[tone]}`}>{value}</div>
      {sub && <div className="text-[11px] text-slate-500 mt-0.5">{sub}</div>}
    </div>
  );
};
