# Deployment

This document covers production configuration, Render deployment, and operational limits for QueueFlow AI. Local setup is in the [README](../README.md).

## Environment variables

Copy `.env.example` to `.env` for local development. In production, set variables in the hosting dashboard or process environment. Never commit `.env`.

| Variable | Default | Notes |
| --- | --- | --- |
| `ENV` | `dev` | `prod` enables startup checks and the CORS allowlist. |
| `DATABASE_URL` | `sqlite:///./queueflow.db` | Any SQLAlchemy URL. Use PostgreSQL for persistent production data. |
| `SECRET_KEY` | `change-me-in-env` | Random value of at least 32 characters required when `ENV=prod`. |
| `CORS_ORIGINS` | `http://127.0.0.1:8000,http://localhost:8000` | Comma-separated exact origins allowed in production. Must be non-empty. Dev mode allows any origin. |
| `GOOGLE_CLIENT_ID` | Shipped public client ID | Public identifier used by backend token verification. The same ID is also hardcoded in `frontend/assets/js/login.js` and `signup.js`, so changing the OAuth client requires updating all three places. |
| `UPLOAD_DIR` | `data/uploads` | Directory for uploaded queue images and videos. |
| `MAX_VIDEO_MB` | `50` | Streamed upload limit for videos. |
| `MAX_IMAGE_MB` | `10` | Streamed upload limit for images. |
| `JWT_ALGORITHM` | `HS256` | JWT signing algorithm. |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `720` | Owner session lifetime (12 hours). |

With `ENV=prod`, the application refuses to start if `SECRET_KEY` is the default value or shorter than 32 characters, or if `CORS_ORIGINS` contains no origins.

## Production requirements

- Run one instance with one worker: `uvicorn app.main:app --host 0.0.0.0 --port $PORT --workers 1`. Join-capacity locks and the background progression sweeper are process-local. Multiple workers or overlapping instances (for example, if an old and a new instance run together during a deploy) are not coordinated: concurrent joins across processes could exceed capacity, and concurrent sweepers could assign conflicting service windows. Add database-level guards before scaling out or relying on overlapping instances.
- Serve behind HTTPS and a reverse proxy. Do not use `--reload` in production.
- Run `/health` as the health check. It returns `{"status":"ok","app":"QueueFlow AI","env":"prod"}`.
- The default SQLite database works for demos and small single-instance deployments. For real traffic, point `DATABASE_URL` at PostgreSQL (add a driver such as `psycopg2-binary`).
- Schema updates currently run through `ensure_schema_updates()` at startup. There is no Alembic migration history yet; adopt real migrations before commercial deployment.
- No rate limiting is implemented.
- Add every deployed origin to the Google OAuth client's Authorized JavaScript origins, or Google blocks the sign-in button.

## Render deployment

`render.yaml` and `.python-version` define a single Render web service:

- Build command installs the CPU build of PyTorch first, then installs `requirements.txt` (including Ultralytics).
- Start command runs Uvicorn with one worker.
- Health check path is `/health`.
- `ENV=prod` and a generated `SECRET_KEY` are configured in the blueprint.
- `CORS_ORIGINS` is set to `https://queueflow-ai.onrender.com` in the blueprint. If Render assigns a different hostname, update `CORS_ORIGINS` to that hostname and add it to the Google OAuth client's authorized origins. The live demo is currently served at `https://queueflow-ai-2fpm.onrender.com/`.

Deployment steps:

1. In the Render Dashboard, choose **New**, then **Blueprint**.
2. Select the repository and apply the blueprint.
3. Confirm the service boots and `/health` responds.
4. Open the site root, create an owner account, and run one upload analysis to verify YOLO weights download and the worker stays healthy.

### Free tier caveats

- **Memory:** 512 MB is enough for authentication, queue sessions, tokens, and tracking. Loading PyTorch and YOLO needs substantially more memory and will likely crash the worker during analysis. Upgrade the service (for example, a 2 GB instance) if image or video analysis must work online.
- **Sleep:** Free services spin down after 15 minutes without inbound traffic and take about a minute to wake on the next request.
- **Storage:** The filesystem is ephemeral. Any local filesystem changes, including SQLite data and uploaded files, are lost on spin-down, restart, or redeploy. Free web services cannot attach persistent disks. Use an external database for durable relational data.

## Vision model and uploads

- `yolov8n.pt` (about 6 MB) is downloaded into the working directory on the first image or video analysis. The process needs a writable working directory and outbound network access for that first run.
- The analyzer uses CPU inference and loads the model lazily. If OpenCV or Ultralytics is unavailable, analysis endpoints return `503`.
- Uploaded files are stored under `UPLOAD_DIR` (default `data/uploads`) with server-generated filenames. There is no automatic retention cleanup.
- Ultralytics YOLOv8 is licensed under AGPL-3.0. That is acceptable for local and internal MVP use; review license obligations before commercial hosting.

## Security checklist

- Set a random `SECRET_KEY` of at least 32 characters.
- Set `CORS_ORIGINS` to the exact deployed origin list.
- Keep `.env`, databases, uploaded media, and model weights out of version control.
- Confirm the deployed origin is listed in the Google Cloud Console for the OAuth client.
- Use HTTPS at the edge and run one instance with one Uvicorn worker.
