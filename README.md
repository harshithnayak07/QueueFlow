# QueueFlow AI

QueueFlow AI is a responsive virtual queue management web app for small businesses such as hospital departments and service counters. Owners upload a recorded image or video of a physical queue, review a computer-vision estimate of the crowd, and open a virtual queue that customers join through a link or QR code. Customers track their token in a browser without installing an app.

Live application: https://queueflow-ai-2fpm.onrender.com/

The demo runs on Render's free tier, so the first request may be slow while the instance wakes, and vision analysis may be unavailable because of memory limits. See [Limitations](#limitations) and [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Features

- Owner signup and login with email and password, optional Google Sign-In, bcrypt password hashing, and JWT bearer sessions.
- Queue sessions with active counters, average service time, token validity window, and an owner-confirmed physical count.
- Recorded image and video upload for queue analysis, with file type and streamed size validation.
- Person detection with OpenCV and YOLOv8n. Video frames are sampled and combined with a median, so repeated frames do not inflate the estimate.
- Owner review contract. Analysis stores an estimate and never changes the confirmed physical count until the owner applies a value.
- Approximate wait estimates from queue size, active counters, average service time, and token order. Zero or missing counters produce no estimate.
- Owner-controlled activation and deactivation of the virtual queue, with a join link and PNG QR code for each session.
- Public token joining with unguessable tracking IDs (`secrets.token_urlsafe(32)`), capacity tied to the confirmed physical count, and one token per contact per session.
- Backend-driven token progression. Waiting tokens advance through serving windows based on counters and average service time, called tokens expire after the validity window, and a 30-second sweeper reconciles overdue state.
- Customer join and tracking pages with live status polling, people ahead, estimated wait, recommended return time, and in-app approaching-turn alerts while the page is open.
- Responsive plain HTML, CSS, and JavaScript pages served by the same FastAPI process.

## Tech Stack

| Area | Choice |
| --- | --- |
| Backend | Python 3.10, FastAPI 0.143, Pydantic 2, SQLAlchemy 2, SQLite |
| Authentication | bcrypt, PyJWT (HS256, 12-hour tokens), google-auth |
| Computer vision | OpenCV (headless), Ultralytics YOLOv8n on CPU |
| QR codes | qrcode |
| Frontend | Plain HTML, CSS, and JavaScript with no build step |
| Tests | pytest, FastAPI TestClient |
| Deployment | Render blueprint (`render.yaml`), `.python-version` |

Pinned dependencies are listed in [requirements.txt](requirements.txt).

## Getting Started

### Prerequisites

- Python 3.10, matching `.python-version`.
- `pip` and `venv` from the standard library.
- Internet access on the first vision analysis to download `yolov8n.pt` (about 6 MB).
- Enough disk space for dependencies. Installing `requirements.txt` pulls PyTorch for YOLO and is a large download.

### Installation

Windows PowerShell:

```powershell
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
```

macOS or Linux:

```bash
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
```

The defaults in `.env.example` work locally. Set a random `SECRET_KEY` before sharing an instance or deploying.

### Configuration

Settings are read from `.env` or process environment variables.

| Variable | Default | Purpose |
| --- | --- | --- |
| `ENV` | `dev` | `prod` enables startup checks and the CORS allowlist. |
| `DATABASE_URL` | `sqlite:///./queueflow.db` | SQLAlchemy database URL. |
| `SECRET_KEY` | `change-me-in-env` | JWT signing key. Production requires at least 32 characters. |
| `CORS_ORIGINS` | `http://127.0.0.1:8000,http://localhost:8000` | Comma-separated origins allowed in production. Dev mode allows any origin. |
| `GOOGLE_CLIENT_ID` | Shipped public client ID | Google OAuth client ID used by the backend and pages. |
| `UPLOAD_DIR` | `data/uploads` | Local storage for uploaded queue media. |
| `MAX_VIDEO_MB` | `50` | Video upload limit. |
| `MAX_IMAGE_MB` | `10` | Image upload limit. |
| `JWT_ALGORITHM` | `HS256` | JWT signing algorithm. |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `720` | Owner session lifetime. |

Google Sign-In requires the site origin (`http://127.0.0.1:8000` locally or the deployed URL) to be listed under Authorized JavaScript origins for the Google OAuth client. Set `GOOGLE_CLIENT_ID` on the server to change OAuth clients. Both auth pages read the public client ID from `/api/auth/google/config`. Set it to an empty value to disable Google Sign-In. Email and password accounts also work independently.

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for production setup, Render notes, and operational limits.

### Running locally

With the virtual environment activated:

```powershell
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

If the environment is not activated on Windows, run `.\venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload` instead.

Open `http://127.0.0.1:8000/health` to confirm the API is up. FastAPI also serves the frontend from the same origin:

- `/` signup page for owners
- `/login.html` owner login
- `/dashboard.html` owner dashboard
- `/join.html?session=<session_id>` customer join page
- `/status.html?t=<tracking_id>` customer tracking page

The first image or video analysis downloads `yolov8n.pt` into the working directory. If OpenCV or Ultralytics is unavailable, the analysis endpoint returns `503` and the dashboard displays the error.

## Usage

### Owner flow

1. Create an owner account at `/` or sign in at `/login.html`.
2. The dashboard opens the latest open session or creates one. Use **Upload Queue**, choose an image or recorded video, and click **Analyze Queue**.
3. Review the estimated count and apply a confirmed physical count and average minutes per customer. The confirmed count controls join capacity and the dashboard wait estimate.
4. Click **Activate Queue** to enable customer joins. The QR card shows the session join link and a QR PNG. **Deactivate** stops new joins, keeps the session open, and lets existing tokens continue tracking.
5. Watch session metrics, token flow, and the 15-second dashboard refresh. Queue progression runs on the backend without manual token clicks.

The dashboard Apply row exposes the confirmed count and average service time. `active_counters` (default `1`) and `validity_minutes` (default `30`) can be changed through `PATCH /api/queue-sessions/{session_id}/settings`.

### Customer flow

1. Scan the QR code or open `/join.html?session=<session_id>`.
2. Enter a name and a 10-digit Indian mobile number, then request a token.
3. The page shows the token number, people ahead, and approximate wait, and stores the tracking ID for the live status page. Continue to `/status.html?t=<tracking_id>`, which polls every 10 seconds and shows status, wait, recommended return time, and validity.
4. The page shows an in-app alert when the token is called or close to its turn while the page remains open. Called tokens expire after the validity window.
5. A contact can hold one token per session. Duplicate joins for the same phone or email are rejected with the existing token number, even after that token has been served.

### Main API routes

| Method and path | Access | Purpose |
| --- | --- | --- |
| `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/google` | Public | Create or authenticate an owner and return a JWT. |
| `GET /api/auth/me` | Owner | Current owner profile. |
| `POST /api/queue-sessions`, `GET /api/queue-sessions` | Owner | Create or list owned sessions. |
| `GET /api/queue-sessions/{id}/status`, `PATCH /api/queue-sessions/{id}/settings` | Owner | Read live session status or update settings. |
| `POST /api/queue-sessions/{id}/activate-virtual-queue`, `POST /api/queue-sessions/{id}/deactivate-virtual-queue` | Owner | Enable or stop customer joins. |
| `POST /api/queue-sessions/{id}/analyze-video`, `POST /api/queue-sessions/{id}/analyze-image` | Owner | Upload media and receive an estimated count for review. |
| `GET /api/queue-sessions/{id}/qr`, `GET /api/queue-sessions/{id}/tokens` | Owner | QR PNG for the join URL and owned token list. |
| `PATCH /api/owner/tokens/{token_id}/status` | Owner | Manual token status transition. |
| `POST /api/public/queue-sessions/{id}/tokens` | Public | Request a token for an active virtual queue. |
| `GET /api/public/tokens/{tracking_id}` | Public | Track a token by its secret tracking ID. |

Owner routes require a Bearer JWT and verify session ownership. Missing and foreign sessions return `404`.

## Project Structure

```text
QueueFlow/
├── app/
│   ├── main.py                 # FastAPI app, sweeper lifespan, production checks, static mount
│   ├── api/
│   │   ├── deps.py             # JWT auth and session ownership guard
│   │   └── routes/             # auth, queue_sessions, vision, public, owner_tokens
│   ├── core/                   # settings, password hashing, JWT helpers
│   ├── database/               # engine, sessions, schema update shim
│   ├── models/                 # Owner, QueueSession, QueueSnapshot, Token
│   ├── schemas/                # Pydantic request and response models
│   └── services/               # vision, queue, and waiting-time logic
├── frontend/
│   ├── index.html              # owner signup
│   ├── login.html              # owner login
│   ├── dashboard.html          # owner dashboard
│   ├── join.html               # customer join
│   ├── status.html             # customer live tracking
│   └── assets/                 # shared CSS, page scripts, notifications
├── tests/                      # pytest suite
├── docs/
│   └── DEPLOYMENT.md           # deployment and operations notes
├── .env.example
├── .gitignore
├── .python-version
├── README.md
├── render.yaml
└── requirements.txt
```

## Testing

Run the suite with the virtual environment active:

```powershell
python -m pytest -q
```

Or directly on Windows:

```powershell
.\venv\Scripts\python.exe -m pytest -q
```

Current result on Python 3.10.10: **129 passed, 1 skipped**. The skipped test is `test_default_yolo_detector_missing_backend`, which only exercises the missing-Ultralytics path and is skipped when Ultralytics is installed. Vision tests inject stub detectors, so the suite runs without model downloads or network access. The suite prints dependency deprecation warnings and short dev-key warnings; none fail the tests.

## Limitations

- Vision results are estimates. Counts vary with camera angle, occlusion, lighting, and crowd density. YOLO cannot map a detected person to a customer token; the physical queue and virtual queue are coordinated through the owner-confirmed count and token order.
- Analysis covers uploaded images and videos only. There is no live camera streaming, facial recognition, or automatic cutoff decision.
- Waiting times are approximate, not guarantees. A session with zero active counters returns no estimate.
- The owner dashboard does not currently render Call, Serve, or Cancel buttons. Tokens advance automatically through backend serving windows, and called tokens expire after the validity window. `PATCH /api/owner/tokens/{token_id}/status` remains available for manual status transitions.
- The dashboard sets the confirmed count and average service time. Active counters default to `1` and validity defaults to `30` minutes; change them through the session settings API.
- Approaching-turn alerts appear only while the customer page is open. There is no background push notification when the browser is closed, and no SMS or WhatsApp integration.
- The join page asks for a name and a 10-digit Indian mobile number. The name is used for greeting only and is not stored; the mobile number is stored as the customer contact. Public APIs never expose contact details, internal IDs, passwords, or other customers' tokens.
- Run one instance with one Uvicorn worker. Per-session join locks and the progression sweeper are in-process, so multiple workers or overlapping instances during a deploy are not coordinated and could race on capacity or token progression.
- SQLite is the default database, session IDs are sequential, and schema changes rely on the startup `ensure_schema_updates()` shim rather than Alembic migrations. Move to PostgreSQL with real migrations before production traffic.
- There is no rate limiting, and dev mode permits any CORS origin. Production refuses to boot without a strong `SECRET_KEY` and explicit `CORS_ORIGINS`.
- YOLOv8n runs on CPU and downloads weights on first analysis. Ultralytics YOLOv8 is AGPL-3.0 licensed; review obligations before commercial hosting. Uploaded media is kept under `data/uploads` with no automatic retention cleanup.
- On Render's free tier, 512 MB RAM is likely insufficient for PyTorch and YOLO analysis, services spin down after 15 minutes without inbound traffic, and local filesystem changes (including SQLite data and uploads) are lost on spin-down, restart, or redeploy. Free web services cannot attach persistent disks.
