# Boston Air — AI-Powered Urban Air Quality Monitoring & Pollution Prediction

A full-stack portfolio project by **Mihir Sanjeevan Peddi** that monitors air
quality across eight Boston neighborhoods, forecasts PM2.5 pollution 24 hours
ahead with a machine-learning model, detects unusual pollution spikes, and
explains conditions in plain English with a Gemini-powered AI assistant.

**Live demo:** https://boston-air-quality.netlify.app/ (demo@bostonair.app / demo1234)
- Frontend (Netlify): https://boston-air-quality.netlify.app/
- Backend API (Render): https://boston-air-quality-api.onrender.com (health: `/api/health`)
- Database: Neon Postgres
- Demo login: `demo@bostonair.app` / `demo1234` (clearly a demo account)

## The problem

People often don't know the air around them is becoming unhealthy until
pollution is already high. Boston Air answers: *Will PM2.5 become unhealthy in
the next 24 hours? Which neighborhoods are spiking? How do weather and traffic
patterns relate to air quality?* — with early warnings instead of after-the-fact
reports.

## What it does

- **Neighborhood monitoring** — current PM2.5, PM10, US AQI, ozone and NO₂ for
  Downtown, Back Bay, South Boston, Dorchester, Roxbury, East Boston,
  Charlestown and Jamaica Plain, on a stylized Boston map.
- **24-hour PM2.5 forecasting** — ridge-regression model per neighborhood
  (lag1/24/48, 24h rolling mean, hour-of-day, temperature, humidity, wind),
  shown against the Open-Meteo CAMS forecast.
- **Anomaly detection** — z-score spikes/drops vs a trailing 48-hour baseline.
  These are investigation alerts, not proof of a specific pollution source.
- **AI assistant (Gemini)** — tool-calling style: deterministic tools fetch real
  metrics first (`get_current_air`, `forecast_neighborhood`, `get_anomalies`,
  `compare_neighborhoods`, `health_guidance`); Gemini (`gemini-flash-lite-latest`)
  only *explains* those results. It distinguishes predictions from confirmed
  causes and gives general precautions, never a medical diagnosis. Without a
  key, a templated grounded fallback answers fully.
- **Accounts** — sign up / log in (scrypt-hashed passwords, HMAC-signed tokens,
  users in Neon Postgres), dashboard behind auth, one-click demo account.

## Data sources & honest limitations

- **Open-Meteo Air Quality API** (free, no key) — CAMS-modelled hourly PM2.5,
  PM10, US AQI, ozone, NO₂, past 7 days + 3 forecast days, cached ~1 hour and
  snapshotted to Neon.
- **Open-Meteo Weather API** — temperature, humidity, wind, precipitation.
- CAMS is a **regional model grid**: nearby neighborhoods can share identical
  values. It is not a street-level sensor measurement.
- If the live fetch fails, the API serves a **deterministic simulated fallback
  that is always labelled simulated** in API responses (`isSimulated`) and the
  UI. Simulated data is never presented as real and never stored in Neon.
- Roadmap: validate against **OpenAQ** ground-station measurements and
  **NASA Earthdata** satellite products; add traffic features.

## ML methodology & measured evaluation

Ridge regression (λ=1, pure JS, no ML dependencies) trained per neighborhood
on the observed window; next 24h predicted recursively using Open-Meteo weather
forecast inputs. Backtest: train up to 36 hours ago, predict the held-out last
36 hours recursively, compare with a persistence baseline (same hour yesterday).

Measured 2026-12-13 on **live Open-Meteo (CAMS) Boston data** (288 held-out
points, 8 neighborhoods):

| Model | MAE (µg/m³) | RMSE (µg/m³) |
|---|---|---|
| Ridge regression | **5.01** | **6.36** |
| Persistence baseline | 12.77 | 15.05 |

That's a 60.7% MAE improvement in that window — a short, indicative window,
not proof of general accuracy. The live `/api/evaluation` endpoint recomputes
this on current data and labels the data source. Note the model partly learns
CAMS's own smoothness; ground-station validation (OpenAQ) is the next step.

## Architecture

```
React + Vite (Netlify) ──► Express API (Render) ──► Open-Meteo AQ + Weather APIs
                                │   ├─ ridge ML forecaster + anomaly detection
                                │   ├─ tool layer ──► Gemini synthesis (optional)
                                └──► Neon Postgres (users, hourly snapshots)
```

| Layer | Technology |
|---|---|
| Frontend | React, Vite, Recharts, glassmorphism sky theme, motion design |
| Backend | Node, Express |
| ML | Ridge regression + z-score anomaly detection (pure JS) |
| AI assistant | Gemini API (`gemini-flash-lite-latest`) over deterministic tools; OpenAI-compatible secondary; grounded fallback |
| Database | Neon Postgres (users, air-quality snapshots) |
| Data | Open-Meteo Air Quality + Weather APIs |
| Deployment | Netlify + Render + Neon (free tiers) |

## API

| Endpoint | Description |
|---|---|
| `GET /api/health` | Status, database, data source, agent mode |
| `GET /api/overview` | Current PM2.5/PM10/AQI per neighborhood + city summary |
| `GET /api/neighborhoods/:id/history?hours=72` | Hourly history |
| `GET /api/forecast` | Next-24h PM2.5 per neighborhood + city average + CAMS comparison |
| `GET /api/anomalies` | Spike/drop flags vs 48h baseline |
| `GET /api/evaluation` | Held-out backtest vs persistence baseline |
| `POST /api/agent/chat` | `{message}` → grounded answer, `mode: gemini\|llm\|fallback`, tools used |
| `POST /api/auth/signup` / `login`, `GET /api/auth/me` | Accounts |

Every data response includes `dataSource`, `sourceLabel`, `isSimulated`,
and `fetchedAt`.

## Run locally

```bash
cd backend && npm install && npm start        # API on :4000 (live Open-Meteo, no keys needed)
cd frontend && npm install && npm run dev     # set VITE_API_URL=http://localhost:4000
```

Optional env (see `backend/.env.example`): `DATABASE_URL` (Neon),
`AUTH_SECRET`, `GEMINI_API_KEY` (free from Google AI Studio), `GEMINI_MODEL`.

## Deployment

1. **Neon:** create a free Postgres project; copy the pooled connection string.
2. **Render:** new free Web Service from this repo (`render.yaml`, rootDir
   `backend`, health `/api/health`). Set `DATABASE_URL`, `AUTH_SECRET`
   (long random), and `GEMINI_API_KEY`. Tables + demo user auto-create on boot.
3. **Netlify:** import the repo (`netlify.toml`), set
   `VITE_API_URL=https://boston-air-quality-api.onrender.com`, deploy.
4. Verify `/api/health` shows `dataSource: open-meteo-live` and the site shows
   the Live badge; log in with the demo account.

## Disclaimer

General public-health information only — not medical advice. AQI guidance
follows standard US EPA categories; follow official local guidance and your
clinician's advice for personal decisions.
