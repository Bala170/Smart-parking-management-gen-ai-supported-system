# Parkwise — Smart Parking & Secure Vehicle Retrieval

A full-stack parking management system for busy public places (transit hubs, markets, hospitals, venues). Drivers check in by RFID or phone, exit with a signed single-use QR token, recover a lost token with an OTP, or let someone else collect the vehicle with a time-limited pass. Operators run the gates, bays, payments and security from a live console.

Everything shown in the UI comes from the backend database. Fees are computed on the server, credentials are HMAC-signed and single-use, and every gate decision is written to an audit log.

**Stack:** React 19 + Vite 6 + Tailwind 4 · FastAPI + SQLAlchemy 2 + Alembic · SQLite (default) or MySQL · JWT auth · WebSocket monitoring feed

---

## Quick start (development)

Prerequisites: Python 3.11+ and Node.js 18+.

### 1. Backend

```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate    macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env              # Windows: copy .env.example .env
# Set JWT_SECRET_KEY in .env; without it, sign-ins reset whenever the server restarts.
python -m app.seed --demo         # runs migrations, creates bays, cameras, admin and a demo driver
uvicorn app.main:app --reload --port 8000
```

API docs: http://localhost:8000/api/docs · Health check: http://localhost:8000/api/health

`python -m app.seed` without `--demo` creates only the bays, cameras and the admin account. The seeded account credentials are set in `backend/.env` (`SEED_*`); the defaults are in `.env.example`.

### 2. Frontend

```bash
npm install
npm run dev
```

Open http://localhost:3000. The Vite dev server proxies `/api` (including the WebSocket) to `http://127.0.0.1:8000`. In development the login page shows quick sign-in buttons for the seeded accounts.

### 3. Tests

```bash
cd backend
python -m pytest -q
```

The suite covers authentication and roles, fee calculation, server-side payment amounts, the exit gate (payment hold, single use, forged and replayed QR codes), RFID entry and exit, OTP recovery limits, delegation, admin analytics, privacy of other users' data, UTC timestamps, monitoring staleness and WebSocket auth.

---

## How it works

### Vehicle lifecycle

1. **Entry:** the gate reads the RFID tag (`POST /api/gate/entry`), or the driver checks in from **Active Parking**. The server assigns a compatible free bay (two-wheeler → two-wheeler bay; EV → EV charging bay first) and locks in that bay's tariff.
2. **Parked:** the driver sees the bay, duration and live fee. A signed exit token (QR) is issued on request.
3. **Payment:** charged per started hour, minimum one hour, at the bay's tariff. After paying there is a 15-minute grace period to leave.
4. **Exit:** the gate validates one credential: RFID tag, QR token, delegation pass + OTP, or recovery pass (`POST /api/gate/exit`).
   - Valid and paid: the gate opens, the session closes, the bay is freed and the credential is consumed.
   - Valid but unpaid: the gate holds and the exit appears in the operator's **Held exits** list. The operator collects cash and releases the vehicle, or the driver pays online.
   - Invalid, revoked, expired or replayed: the gate is refused and the attempt is logged as a security event.

### Credentials

| Credential | Issued by | Notes |
| --- | --- | --- |
| RFID tag | Assigned on vehicle registration | Opens gates only after an operator verifies it (`Active`) |
| Exit token (QR) | Driver, per session | `SEC-TOKEN:<code>:<session>:EXP-<ts>:SIG-<hmac>`; single use; re-issuing revokes the old one |
| Recovery pass | Lost Token Recovery, after OTP | OTP sent to the owner's registered mobile; 10-minute OTP, 5 attempts; pass valid 60 minutes; revokes older tokens; also works without signing in at `/recover` |
| Delegation pass | Owner, for a named person | QR + 6-digit OTP shown once (only a hash is stored); valid 15 min to 24 h; locks after 5 wrong OTPs |

### Real-time updates

- Pages poll the API every 8–30 seconds (paused while the tab is hidden). Notifications are polled every 15 seconds and shown as toasts.
- The operator **Live Monitoring** page receives the occupancy summary over `WS /api/monitoring/ws?token=<admin JWT>`.
- Cameras or occupancy sensors push frames to `POST /api/monitoring/ingest`. Bays in a zone whose camera has reported become **stale** (unknown, never "free") if no update arrives within `SLOT_STALE_SECONDS`.

### Roles

- **Driver** (`/user/*`): dashboard, active parking and check-in, exit token, lost token recovery, delegated pickup, vehicles, payments, history with CSV export, notifications, profile.
- **Operator/admin** (`/admin/*`): KPI dashboard with occupancy, revenue and exit-method charts; bay management; active sessions with cash collection; gate console for entry and exit with held-exit handling; delegations; vehicle and RFID verification; users; payments and tariffs; audit log; security incidents; live monitoring.

Self-registration always creates a driver. Operators are promoted from **Users** by an existing admin.

---

## Gate and camera hardware integration

Gate controllers and cameras authenticate with the shared key in the `X-Device-Key` header (`GATE_DEVICE_API_KEY`). The operator console uses the same endpoints with an admin JWT.

```bash
# Entry by RFID read
curl -X POST http://localhost:8000/api/gate/entry \
  -H "X-Device-Key: $GATE_DEVICE_API_KEY" -H "Content-Type: application/json" \
  -d '{"rfid_tag": "RFID-9A2F-881C", "gate": "Gate 1 - Entry"}'

# Exit with a scanned QR
curl -X POST http://localhost:8000/api/gate/exit \
  -H "X-Device-Key: $GATE_DEVICE_API_KEY" -H "Content-Type: application/json" \
  -d '{"method": "TOKEN", "qr_payload": "SEC-TOKEN:...", "gate": "Gate 2 - Exit"}'
```

Both return `{"granted": true|false, "gate_action": "OPEN"|"HOLD", "reason": "..."}`. The controller opens the barrier only on `OPEN`.

Camera frame:

```bash
curl -X POST http://localhost:8000/api/monitoring/ingest \
  -H "X-Device-Key: $GATE_DEVICE_API_KEY" -H "Content-Type: application/json" \
  -d '{"camera_id": 1, "occupied_slot_codes": ["A03"], "vehicle_plates": {"A03": "TN-09-BK-4821"}}'
```

---

## Project layout

```
backend/
  app/
    api/v1/endpoints/   REST + WebSocket routes (auth, vehicles, sessions, tokens, payments,
                        recovery, delegation, gate, retrieval, notifications, admin, audit, monitoring)
    services/           billing, parking, exit_gate, audit, notify, sms, monitoring
    models/ schemas/    SQLAlchemy models and Pydantic schemas
    core/               config, database, security (bcrypt, JWT, HMAC), rate limiting
    seed.py             migrations + seed data
  alembic/              database migrations
  tests/                pytest suite
src/
  services/apiClient.js the only API client (JWT, error handling, WebSocket URL)
  context/              auth and notification state
  hooks/                usePolling, useActiveSession
  pages/user, pages/admin
  components/
```

---

## Configuration

All settings are environment variables; see `backend/.env.example`. The important ones:

| Variable | Purpose |
| --- | --- |
| `ENVIRONMENT` | `production` enforces a real `JWT_SECRET_KEY` and `GATE_DEVICE_API_KEY` and disables the dev OTP echo |
| `DATABASE_URL` | Defaults to SQLite at `backend/parkwise.db`; use `mysql+pymysql://...` for MySQL |
| `JWT_SECRET_KEY` | 32+ random characters |
| `GATE_DEVICE_API_KEY` | Shared secret for gate controllers and cameras |
| `SMS_PROVIDER` | `console` (OTP printed in the server log) or `twilio` (set `TWILIO_*`) |
| `EXPOSE_DEV_OTP` | Shows the OTP on screen when there is no SMS gateway (development only) |
| `TARIFFS`, `PAYMENT_GRACE_MINUTES`, `SLOT_STALE_SECONDS`, `OTP_*` | Business rules |

Frontend: `VITE_API_BASE_URL` points the built app at a different API origin (default `/api` on the same origin).

---

## Production deployment

1. Set `ENVIRONMENT=production`, a random `JWT_SECRET_KEY`, a random `GATE_DEVICE_API_KEY` and your `BACKEND_CORS_ORIGINS`. Change or remove the seeded admin password.
2. Use MySQL or PostgreSQL rather than SQLite for multiple workers. Run `alembic upgrade head` (or `python -m app.seed`).
3. Run the API behind a reverse proxy with TLS, e.g. `uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 2`. The rate limiter is in-process; use a shared store if you scale out.
4. `npm run build` and serve `dist/` from the same origin, proxying `/api` (with WebSocket upgrade) to the API.
5. **SMS:** set `SMS_PROVIDER=twilio` and the `TWILIO_*` credentials so OTPs reach the owner's phone. `EXPOSE_DEV_OTP` is forced off in production.
6. **Payments:** `settle()` in `backend/app/api/v1/endpoints/payments.py` marks payments successful immediately. That is the hand-off point for a real gateway (Razorpay/Stripe): create an order there and record the payment from the gateway's verified webhook.

---

## GenAI assistant

The floating assistant answers questions about the driver's own parking (bay, fee, recovery, delegation), using live session data from the API. It uses a local Ollama model when one is running (proxied at `/ollama`) and otherwise falls back to a rule-based engine. It is advisory only: it cannot open gates or change any state.

---

## Design

See [DESIGN.md](DESIGN.md) for the visual system (palette, typography, components).
