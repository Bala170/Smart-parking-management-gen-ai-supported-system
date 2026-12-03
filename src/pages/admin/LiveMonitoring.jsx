import React, { useEffect, useState } from 'react';
import { Camera, Wifi, WifiOff, TriangleAlert, Send } from 'lucide-react';
import { api } from '../../services/apiClient';
import { usePolling } from '../../hooks/usePolling';
import { ErrorBanner } from '../../components/parking/SessionPicker';
import { PageHeader, DataTable, Kpi, card, inputCls, btn } from '../../components/admin/AdminUi';
import { useNotifications } from '../../context/NotificationContext';
import { fmtTime, timeAgo } from '../../utils/format';

/** Live push of the monitoring summary over the admin WebSocket, with reconnect. */
function useMonitoringSocket() {
  const [summary, setSummary] = useState(null);
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    let ws;
    let retry;
    let closed = false;
    const connect = () => {
      ws = new WebSocket(api.wsUrl('/monitoring/ws'));
      ws.onopen = () => setConnected(true);
      ws.onmessage = (e) => {
        try { setSummary(JSON.parse(e.data)); } catch { /* ignore malformed frame */ }
      };
      ws.onclose = () => {
        setConnected(false);
        if (!closed) retry = setTimeout(connect, 5000);
      };
    };
    connect();
    return () => { closed = true; clearTimeout(retry); ws?.close(); };
  }, []);
  return { summary, connected };
}

export const LiveMonitoring = () => {
  const { summary: pushed, connected } = useMonitoringSocket();
  const { data, error, reload } = usePolling(async () => {
    const [summary, cameras, zones, detections, slots] = await Promise.all([
      api.getMonitoringSummary(), api.getMonitoringCameras(), api.getMonitoringZones(), api.getMonitoringDetections(25), api.getSlots(),
    ]);
    return { summary, cameras, zones, detections, slots };
  }, 15000);
  const { showToast } = useNotifications();
  const [cameraId, setCameraId] = useState('');
  const [codes, setCodes] = useState('');
  const [plates, setPlates] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const summary = pushed || data?.summary;
  const cameras = data?.cameras || [];
  const camera = cameras.find((c) => String(c.id) === String(cameraId)) || cameras[0];
  const zoneCode = data?.zones.find((z) => z.id === camera?.zone_id)?.zone_code;

  // Prefill the frame with what the database believes is occupied in this camera's zone.
  useEffect(() => {
    if (!camera || !data) return;
    setCodes(data.slots.filter((s) => s.zone === zoneCode && s.status === 'OCCUPIED').map((s) => s.slot_code).join(', '));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera?.id, zoneCode, !!data]);

  const sendFrame = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    try {
      const occupied = codes.split(/[\s,]+/).map((c) => c.trim().toUpperCase()).filter(Boolean);
      const vehicle_plates = Object.fromEntries(plates.split(/[\n,]+/).map((p) => p.split('=').map((x) => x.trim().toUpperCase())).filter(([k, v]) => k && v));
      const out = await api.ingestFrame({ camera_id: camera.id, occupied_slot_codes: occupied, vehicle_plates, source: 'operator-console' });
      showToast(`Frame ingested: ${out.length} detections`, 'success');
      reload();
    } catch (err) {
      setMsg(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Live monitoring" subtitle="Camera and sensor telemetry. Cameras post frames to /api/monitoring/ingest with their device key; the summary is pushed over a WebSocket.">
        <span className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-full border ${connected ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-100 text-slate-500 border-slate-200'}`}>
          {connected ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />} {connected ? 'Live' : 'Reconnecting'}
        </span>
      </PageHeader>
      <ErrorBanner error={error} onRetry={reload} />

      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <Kpi label="Occupied" value={summary?.occupied_slots ?? '—'} tone="blue" />
        <Kpi label="Available" value={summary?.available_slots ?? '—'} tone="green" />
        <Kpi label="Stale bays" value={summary?.stale_slots ?? '—'} tone={summary?.stale_slots ? 'amber' : 'slate'} />
        <Kpi label="Cameras online" value={summary ? `${summary.online_cameras}/${summary.total_cameras}` : '—'} />
        <Kpi label="Last event" value={summary?.last_event_at ? fmtTime(summary.last_event_at) : '—'} sub={summary?.last_event_at ? timeAgo(summary.last_event_at) : 'No frames yet'} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className={`${card} lg:col-span-5 space-y-4`}>
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2"><Camera className="w-4 h-4" /> Cameras</h2>
          {cameras.length === 0 ? <p className="text-xs text-slate-500">No cameras configured. Run the seed script.</p> : cameras.map((c) => (
            <div key={c.id} className="flex items-center justify-between text-xs p-3 rounded-2xl bg-slate-50 border border-slate-100">
              <div><strong>{c.name}</strong><br /><span className="text-slate-400 font-mono">{c.camera_code}</span></div>
              <div className="text-right">
                <span className={`font-bold ${c.status === 'ONLINE' ? 'text-emerald-700' : 'text-slate-500'}`}>{c.status}</span><br />
                <span className="text-slate-400">{c.last_seen_at ? timeAgo(c.last_seen_at) : 'never'}</span>
              </div>
            </div>
          ))}
        </div>

        <form onSubmit={sendFrame} className={`${card} lg:col-span-7 space-y-3`}>
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2"><Send className="w-4 h-4" /> Send a frame manually</h2>
          <p className="text-xs text-slate-500">Use this to test the pipeline without camera hardware. Bays not listed and not held by a session are marked free.</p>
          <label className="block text-xs font-semibold text-slate-700">Camera
            <select value={camera?.id || ''} onChange={(e) => setCameraId(e.target.value)} className={`${inputCls} w-full mt-1`}>
              {cameras.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className="block text-xs font-semibold text-slate-700">Occupied bay codes{zoneCode ? ` (zone ${zoneCode})` : ''}
            <input value={codes} onChange={(e) => setCodes(e.target.value)} placeholder="A01, A03" className={`${inputCls} w-full mt-1 font-mono uppercase`} />
          </label>
          <label className="block text-xs font-semibold text-slate-700">Recognised plates (optional, BAY=PLATE)
            <input value={plates} onChange={(e) => setPlates(e.target.value)} placeholder="A12=TN-09-BK-4821" className={`${inputCls} w-full mt-1 font-mono uppercase`} />
          </label>
          {msg && <p role="alert" className="text-xs text-red-600">{msg}</p>}
          <button type="submit" disabled={busy || !camera} className={btn.primary}>{busy ? 'Sending...' : 'Ingest frame'}</button>
        </form>
      </div>

      <div className={card}>
        <h2 className="text-sm font-bold text-slate-900 mb-4">Recent detections</h2>
        <DataTable rows={data ? data.detections : null} empty="No detections yet." columns={[
          { key: 'detected_at', label: 'Time', render: (d) => fmtTime(d.detected_at) },
          { key: 'camera_id', label: 'Camera', render: (d) => cameras.find((c) => c.id === d.camera_id)?.name || d.camera_id },
          { key: 'slot', label: 'Bay', render: (d) => data.slots.find((s) => s.id === d.slot_id)?.slot_code || '—' },
          { key: 'vehicle_plate', label: 'Plate', render: (d) => <span className="font-mono">{d.vehicle_plate || 'Unidentified'}</span> },
          { key: 'confidence', label: 'Confidence', render: (d) => `${Math.round(d.confidence * 100)}%` },
          { key: 'source', label: 'Source' },
        ]} />
      </div>

      <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
        <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
        <p>Bays become stale when no camera update arrives within the configured window. Stale bays are treated as unknown, never as free.</p>
      </div>
    </div>
  );
};
