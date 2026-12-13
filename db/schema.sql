-- Boston Air — Neon Postgres schema.
-- users: app accounts. air_quality_snapshots: hourly Open-Meteo readings
-- persisted by the API (live data only; simulated fallback is never stored).

CREATE TABLE IF NOT EXISTS users (
    id            SERIAL PRIMARY KEY,
    name          VARCHAR(120) NOT NULL,
    email         VARCHAR(200) UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    created_at    TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS air_quality_snapshots (
    id                SERIAL PRIMARY KEY,
    neighborhood_id   VARCHAR(60) NOT NULL,
    observed_at       VARCHAR(20) NOT NULL,
    pm25              NUMERIC,
    pm10              NUMERIC,
    us_aqi            INTEGER,
    ozone             NUMERIC,
    nitrogen_dioxide  NUMERIC,
    temperature_c     NUMERIC,
    humidity_pct      NUMERIC,
    wind_kmh          NUMERIC,
    source            VARCHAR(40) NOT NULL DEFAULT 'open-meteo-live',
    fetched_at        TIMESTAMPTZ DEFAULT now(),
    UNIQUE (neighborhood_id, observed_at, source)
);

CREATE INDEX IF NOT EXISTS idx_aq_neighborhood_time
    ON air_quality_snapshots (neighborhood_id, observed_at);
