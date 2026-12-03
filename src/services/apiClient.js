// Single HTTP client for the Parkwise FastAPI backend.
// In development Vite proxies /api to http://localhost:8000 (see vite.config.js);
// set VITE_API_BASE_URL to point at a deployed backend instead.
const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');
const TOKEN_KEY = 'parkwise_token';

let authToken = null;
try {
  authToken = localStorage.getItem(TOKEN_KEY);
} catch {
  authToken = null;
}

const unauthorizedListeners = new Set();

export class ApiError extends Error {
  constructor(message, status, data) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

function formatDetail(detail, status) {
  if (!detail) return `Request failed (HTTP ${status})`;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((d) => {
        const field = Array.isArray(d.loc) ? d.loc[d.loc.length - 1] : '';
        const msg = (d.msg || '').replace(/^Value error, /, '');
        return field && field !== 'body' ? `${field}: ${msg}` : msg;
      })
      .join('; ');
  }
  return JSON.stringify(detail);
}

async function request(endpoint, { method = 'GET', body, form, headers = {}, auth = true } = {}) {
  const init = { method, headers: { ...headers } };
  if (auth && authToken) init.headers.Authorization = `Bearer ${authToken}`;
  if (form) {
    init.body = new URLSearchParams(form);
    init.headers['Content-Type'] = 'application/x-www-form-urlencoded';
  } else if (body !== undefined) {
    init.body = JSON.stringify(body);
    init.headers['Content-Type'] = 'application/json';
  }

  let res;
  try {
    res = await fetch(API_BASE + endpoint, init);
  } catch {
    throw new ApiError('Cannot reach the Parkwise server. Check that the backend is running.', 0);
  }

  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && auth && authToken) {
      unauthorizedListeners.forEach((fn) => fn());
    }
    throw new ApiError(formatDetail(data?.detail, res.status), res.status, data);
  }
  return data;
}

const qs = (params = {}) => {
  const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '');
  return entries.length ? '?' + new URLSearchParams(entries).toString() : '';
};

export const api = {
  // session
  getToken: () => authToken,
  setToken(token) {
    authToken = token;
    try {
      if (token) localStorage.setItem(TOKEN_KEY, token);
      else localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* storage unavailable: token stays in memory */
    }
  },
  onUnauthorized(fn) {
    unauthorizedListeners.add(fn);
    return () => unauthorizedListeners.delete(fn);
  },
  wsUrl(path) {
    const base = API_BASE.startsWith('http') ? API_BASE : window.location.origin + API_BASE;
    return base.replace(/^http/, 'ws') + path + qs({ token: authToken });
  },

  // auth
  login: (email, password) => request('/auth/login', { method: 'POST', form: { username: email, password }, auth: false }),
  register: (data) => request('/auth/register', { method: 'POST', body: data, auth: false }),
  getMe: () => request('/auth/me'),
  updateMe: (data) => request('/auth/me', { method: 'PATCH', body: data }),
  changePassword: (data) => request('/auth/change-password', { method: 'POST', body: data }),

  // driver
  getVehicles: () => request('/vehicles'),
  createVehicle: (data) => request('/vehicles', { method: 'POST', body: data }),
  updateVehicle: (id, data) => request(`/vehicles/${id}`, { method: 'PATCH', body: data }),
  deleteVehicle: (id) => request(`/vehicles/${id}`, { method: 'DELETE' }),

  getSlots: (zone) => request('/parking-slots' + qs({ zone })),
  getSlotSummary: () => request('/parking-slots/summary', { auth: false }),
  getActiveSessions: () => request('/parking-sessions/active'),
  getMySessions: (status) => request('/parking-sessions/my' + qs({ status })),
  getSession: (id) => request(`/parking-sessions/${id}`),
  startSession: (data) => request('/parking-sessions', { method: 'POST', body: data }),
  getFee: (id) => request(`/parking-sessions/${id}/fee`),

  getSessionToken: (sessionId) => request(`/tokens/session/${sessionId}`),
  regenerateToken: (sessionId) => request('/tokens/generate', { method: 'POST', body: { session_id: sessionId } }),
  revokeToken: (tokenId) => request(`/tokens/${tokenId}/revoke`, { method: 'POST' }),

  pay: (sessionId, method) => request('/payments', { method: 'POST', body: { session_id: sessionId, method } }),
  getMyPayments: () => request('/payments/my'),

  requestRecovery: (vehicleNumber, phone) =>
    request('/recovery/request', { method: 'POST', body: { vehicle_number: vehicleNumber, phone }, auth: false }),
  verifyRecovery: (recoveryId, otp) =>
    request('/recovery/verify', { method: 'POST', body: { recovery_id: recoveryId, otp }, auth: false }),

  createDelegation: (data) => request('/delegation', { method: 'POST', body: data }),
  getMyDelegations: () => request('/delegation/my'),
  revokeDelegation: (id) => request(`/delegation/${id}/revoke`, { method: 'POST' }),

  getMyRetrievals: () => request('/retrieval/my'),

  getNotifications: () => request('/notifications'),
  markNotificationRead: (id) => request(`/notifications/${id}/read`, { method: 'POST' }),
  markAllNotificationsRead: () => request('/notifications/read-all', { method: 'POST' }),

  // operator / admin
  getAdminStats: () => request('/admin/stats'),
  getOccupancyTrend: (hours = 12) => request('/admin/occupancy-trend' + qs({ hours })),
  getRevenueTrend: (days = 7) => request('/admin/revenue-trend' + qs({ days })),
  getRetrievalStats: () => request('/admin/retrieval-stats'),
  getAdminActiveSessions: () => request('/admin/active-sessions'),
  getTariffs: () => request('/admin/tariffs'),
  createSlot: (data) => request('/parking-slots', { method: 'POST', body: data }),
  updateSlot: (id, data) => request(`/parking-slots/${id}`, { method: 'PATCH', body: data }),
  getAdminUsers: () => request('/admin/users'),
  updateAdminUser: (id, data) => request(`/admin/users/${id}`, { method: 'PATCH', body: data }),
  getAdminVehicles: () => request('/admin/vehicles'),
  updateAdminVehicle: (id, data) => request(`/admin/vehicles/${id}`, { method: 'PATCH', body: data }),
  getAdminPayments: () => request('/admin/payments'),
  recordCashPayment: (sessionId) => request(`/admin/payments/sessions/${sessionId}/cash`, { method: 'POST' }),
  getAdminDelegations: () => request('/admin/delegations'),
  adminRevokeDelegation: (id) => request(`/admin/delegations/${id}/revoke`, { method: 'POST' }),
  getAdminRetrievals: () => request('/admin/retrievals'),
  actOnRetrieval: (id, action, notes) =>
    request(`/admin/retrievals/${id}/action`, { method: 'POST', body: { action, notes } }),
  getAuditLogs: (params) => request('/admin/audit' + qs(params)),
  getAuditStats: () => request('/admin/audit/stats'),

  gateEntry: (data) => request('/gate/entry', { method: 'POST', body: data }),
  gateExit: (data) => request('/gate/exit', { method: 'POST', body: data }),

  getMonitoringSummary: () => request('/monitoring/summary'),
  getMonitoringCameras: () => request('/monitoring/cameras'),
  getMonitoringZones: () => request('/monitoring/zones'),
  getMonitoringDetections: (limit = 50) => request('/monitoring/detections' + qs({ limit })),
  ingestFrame: (data) => request('/monitoring/ingest', { method: 'POST', body: data }),

  health: () => request('/health', { auth: false }),
};

export default api;
