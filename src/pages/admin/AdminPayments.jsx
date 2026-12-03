import React, { useState } from 'react';
import { FileSpreadsheet } from 'lucide-react';
import { api } from '../../services/apiClient';
import { usePolling } from '../../hooks/usePolling';
import { StatusBadge } from '../../components/common/StatusBadge';
import { ErrorBanner } from '../../components/parking/SessionPicker';
import { PageHeader, DataTable, Kpi, card, inputCls, btn } from '../../components/admin/AdminUi';
import { inr, fmtDateTime, PAY_METHOD_LABELS, downloadCsv } from '../../utils/format';

export const AdminPayments = () => {
  const { data, error, reload } = usePolling(async () => {
    const [payments, tariffs] = await Promise.all([api.getAdminPayments(), api.getTariffs()]);
    return { payments, tariffs };
  }, 20000);
  const [method, setMethod] = useState('');

  const payments = data?.payments || [];
  const rows = payments.filter((p) => !method || p.method === method);
  const ok = payments.filter((p) => p.status === 'SUCCESS');
  const today = new Date().toDateString();
  const todayTotal = ok.filter((p) => new Date(p.paid_at).toDateString() === today).reduce((t, p) => t + p.amount, 0);

  const exportCsv = () => downloadCsv(`payments_${new Date().toISOString().slice(0, 10)}.csv`,
    ['Receipt', 'Transaction', 'Session', 'Vehicle', 'Driver', 'Method', 'Amount', 'Status', 'Paid at'],
    rows.map((p) => [p.receipt_no, p.txn_code, p.session_code, p.vehicle_number, p.user_name, p.method, p.amount, p.status, p.paid_at]));

  return (
    <div className="space-y-6">
      <PageHeader title="Payments & tariffs" subtitle="All fees are computed server-side; clients cannot set the amount.">
        <button onClick={exportCsv} disabled={!rows.length} className={`${btn.dark} flex items-center gap-1.5`}><FileSpreadsheet className="w-4 h-4" /> Export CSV</button>
      </PageHeader>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Kpi label="Collected today" value={inr(todayTotal)} tone="green" />
        <Kpi label="Collected (listed)" value={inr(ok.reduce((t, p) => t + p.amount, 0))} />
        <Kpi label="Transactions" value={payments.length} />
        <Kpi label="Cash share" value={`${ok.length ? Math.round((ok.filter((p) => p.method === 'CASH').length / ok.length) * 100) : 0}%`} />
      </div>
      <ErrorBanner error={error} onRetry={reload} />

      {data && (
        <div className={card}>
          <h2 className="text-sm font-bold text-slate-900 mb-1">Tariffs</h2>
          <p className="text-xs text-slate-500 mb-4">{data.tariffs.billing}. Grace period after payment: {data.tariffs.grace_minutes_after_payment} minutes. Change in backend settings (TARIFFS).</p>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {Object.entries(data.tariffs.tariffs).map(([type, rate]) => (
              <div key={type} className="p-3 rounded-2xl bg-slate-50 border border-slate-100 text-xs">
                <span className="text-slate-500 block">{type}</span>
                <strong className="text-base text-slate-900">{inr(rate)}</strong><span className="text-slate-400">/hr</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className={card}>
        <select value={method} onChange={(e) => setMethod(e.target.value)} aria-label="Method filter" className={`${inputCls} mb-4`}>
          <option value="">All methods</option>
          {Object.entries(PAY_METHOD_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <DataTable rows={data ? rows : null} empty="No payments yet." columns={[
          { key: 'receipt_no', label: 'Receipt', render: (p) => <span className="font-mono">{p.receipt_no}</span> },
          { key: 'session_code', label: 'Session', render: (p) => <span className="font-mono">{p.session_code}</span> },
          { key: 'vehicle_number', label: 'Vehicle', render: (p) => <span className="font-mono">{p.vehicle_number}</span> },
          { key: 'user_name', label: 'Driver' },
          { key: 'method', label: 'Method', render: (p) => PAY_METHOD_LABELS[p.method] || p.method },
          { key: 'paid_at', label: 'Paid at', render: (p) => fmtDateTime(p.paid_at) },
          { key: 'amount', label: 'Amount', className: 'text-right', render: (p) => <strong>{inr(p.amount)}</strong> },
          { key: 'status', label: 'Status', render: (p) => <StatusBadge status={p.status} /> },
        ]} />
      </div>
    </div>
  );
};
