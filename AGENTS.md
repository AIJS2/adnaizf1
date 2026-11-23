# F1 Dashboard & Telemetry: agent notes

Git root is `adnaizf1/`; the app lives under `F1-Fullstack-project/`:

- `Backend/`: FastAPI app (`main.py`, `routers/`, `services/`, `config/`, `utils/`, `scripts/`)
- `frontend/`: React 19.1 + Vite 7.3 + TypeScript 5.7 (Vitest 5, ESLint with `react-hooks`)
- `docker-compose.yml`: Redis (6379 internal), backend (8000 internal), frontend Nginx (5173 -> 80)
- `prisma/`: legacy schema + seed; the running app reads FastF1/OpenF1 by default (`USE_SQLITE_STANDINGS=false`)

The only frontend manifest and lockfile live in `F1-Fullstack-project/frontend/` - always install and run commands there.

## Prerequisites
- Node.js `>=20.19.0` (Node 22 LTS recommended for Vite 7) + npm, Python 3.11+, Redis on `localhost:6379` (optional; backend degrades cleanly to file cache).
- `.env` is gitignored - create from the committed `.env.example` files:
  - `Backend/.env` from `Backend/.env.example` (`REDIS_URL`, `API_KEY`, `TRUSTED_PROXIES`, `SENTRY_DSN`, `ENVIRONMENT`, `CORS_ORIGINS`)
  - `frontend/.env` from `frontend/.env.example` (`VITE_API_URL=http://localhost:8000`)
  - Vite also loads gitignored `frontend/.env.local` if present.

## Backend: run from `F1-Fullstack-project/Backend/`
```bash
python -m venv venv
source venv/bin/activate   # or .\venv\Scripts\activate on Windows
pip install -r requirements.txt
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```
- `main.py` runs `setup_observability()` at import: `load_dotenv()` reads `.env` from CWD, Sentry starts only if `SENTRY_DSN` is set (`send_default_pii=False`), Redis is checked asynchronously on `/health` (degrades to atomic file cache under `Backend/cache/`), and logs go to `logs/app.log` relative to CWD. **Launch uvicorn from `Backend/`** so dotenv, logs, and relative paths resolve.
- `GET /health` -> `{"status": "ok", "cache": {"connected": true}}` or `degraded` when Redis is down; the app still works.
- Every router in `routers/` is mounted in `main.py`, including `team_radio.py` -> `GET /api/team_radio`.
- SlowAPI rate limiting is active; `X-Forwarded-For` / `X-Real-IP` are only trusted when `request.client.host` is in `TRUSTED_PROXIES`.
- `POST` / `DELETE` / `GET /api/clear_cache/{year}` and any `?refresh=true` cache-bypass query require an `X-API-Key` header matching `API_KEY` (`utils/auth.py`). Normal public read endpoints stay open.
- Tests: `python -m unittest discover -s tests -v` (offline, `ENVIRONMENT=test` disables Redis and uses isolated temp caches).
- Race details are two-sourced: FastF1 first, then `services/openf1_lap_fallback.py` fills any lap-derived block FastF1 left empty when its timing archive has no laps for the session.
- `services/fastf1_safe.py` bounds FastF1 HTTP calls (10s connect / 30s read) and caps season/round bounds (`2018..current_year+1`, `1..25`).

## Frontend: run from `F1-Fullstack-project/frontend/`
```bash
npm ci --ignore-scripts   # lockfile-driven install
npm run dev               # Vite on :5173
npm run build
npm run lint              # ESLint flat config (typescript-eslint + react-hooks)
npm run typecheck         # tsc --noEmit (strict)
npm run test              # vitest run (jsdom)
npm run test -- src/App.test.tsx
```
- `src/config.ts`: `VITE_API_URL` env var, fallback `http://127.0.0.1:8000` in dev.
- Tailwind v4: theme lives in `src/index.css` (`@theme`) and PostCSS uses `@tailwindcss/postcss`. Design tokens and aesthetic rules are documented in `F1-Fullstack-project/DESIGN.md`.
- Tests are colocated (`*.test.tsx`, `__tests__/` dirs).

## Running the stack
Order matters: Redis -> backend -> frontend.
```bash
docker compose up -d            # full stack, from F1-Fullstack-project/
# or manual:
redis-server
uvicorn main:app --reload       # from Backend/
npm run dev                     # from frontend/
```
Swagger UI: `http://localhost:8000/docs` (non-production). App: `http://localhost:5173`.

## Verification before pushing
```bash
cd F1-Fullstack-project/frontend
npm run typecheck && npm run lint && npm run test && npm run build
```
Backend: `python -m compileall -q . && python -m ruff check . && python -m unittest discover -s tests -v`.

## CI
`.github/workflows/ci.yml` lives at the repo root (`adnaizf1/.github/workflows/`) and runs on push/PR to `main`:
- **frontend** job (`working-directory: ./F1-Fullstack-project/frontend`): Node 22 -> `npm ci --ignore-scripts` -> `npm audit --audit-level=high` -> lint -> typecheck -> test -> build
- **backend** job (`working-directory: ./F1-Fullstack-project/Backend`): Python 3.11 -> `pip install -r requirements.txt ruff` -> `compileall` -> `ruff check .` (`E9,F,B`) -> `unittest` suite
- **compose** job: `docker compose config -q`
