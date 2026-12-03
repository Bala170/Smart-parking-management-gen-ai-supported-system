// Formatting helpers shared by pages. Backend timestamps are ISO-8601 UTC ("...Z").

export const inr = (n) =>
  '₹' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const fmtDateTime = (iso) =>
  iso
    ? new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : '—';

export const fmtTime = (iso) =>
  iso ? new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '—';

export const fmtDuration = (minutes) => {
  const m = Math.max(0, Math.floor(minutes || 0));
  return `${Math.floor(m / 60)}h ${m % 60}m`;
};

export const minutesSince = (iso) => (iso ? Math.max(0, (Date.now() - new Date(iso).getTime()) / 60000) : 0);

export const timeAgo = (iso) => {
  if (!iso) return '';
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 172800) return 'yesterday';
  return new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
};

export const METHOD_LABELS = {
  RFID: 'RFID',
  TOKEN: 'Digital Token',
  DELEGATION: 'Delegated Retrieval',
  RECOVERY: 'Lost Token Recovery',
  MANUAL: 'Operator Release',
};

export const methodLabel = (m) => METHOD_LABELS[m] || m || '—';

export const PAY_METHOD_LABELS = { UPI: 'UPI', CARD: 'Card', WALLET: 'Wallet', FASTAG: 'FASTag', CASH: 'Cash' };

/** Download rows as a CSV file (values are quoted and escaped). */
export const downloadCsv = (filename, headers, rows) => {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [headers, ...rows].map((r) => r.map(esc).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};
