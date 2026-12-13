// Neon Postgres (users + air-quality snapshots) with in-memory fallback.
import pg from "pg";

const { Pool } = pg;
let pool = null;
if (process.env.DATABASE_URL) {
  pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
  });
  pool.on("error", (err) => console.error("Postgres pool error:", err.message));
}
export const usingDatabase = () => Boolean(pool);

const memUsers = [];
let memId = 1;

export async function ensureTables() {
  if (!pool) return { database: "in-memory" };
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      name VARCHAR(120) NOT NULL,
      email VARCHAR(200) UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS air_quality_snapshots (
      id SERIAL PRIMARY KEY,
      neighborhood_id VARCHAR(60) NOT NULL,
      observed_at VARCHAR(20) NOT NULL,
      pm25 NUMERIC, pm10 NUMERIC, us_aqi INTEGER,
      ozone NUMERIC, nitrogen_dioxide NUMERIC,
      temperature_c NUMERIC, humidity_pct NUMERIC, wind_kmh NUMERIC,
      source VARCHAR(40) NOT NULL DEFAULT 'open-meteo-live',
      fetched_at TIMESTAMPTZ DEFAULT now(),
      UNIQUE (neighborhood_id, observed_at, source)
    );
    CREATE INDEX IF NOT EXISTS idx_aq_neighborhood_time
      ON air_quality_snapshots (neighborhood_id, observed_at);
  `);
  return { database: "neon-postgres" };
}

export async function findUserByEmail(email) {
  if (!pool) return memUsers.find((u) => u.email === email) || null;
  const { rows } = await pool.query("SELECT * FROM users WHERE email = $1", [email]);
  return rows[0] || null;
}
export async function findUserById(id) {
  if (!pool) return memUsers.find((u) => u.id === Number(id)) || null;
  const { rows } = await pool.query("SELECT * FROM users WHERE id = $1", [id]);
  return rows[0] || null;
}
export async function createUser({ name, email, passwordHash }) {
  if (!pool) {
    const user = { id: memId++, name, email, password_hash: passwordHash };
    memUsers.push(user);
    return user;
  }
  const { rows } = await pool.query(
    "INSERT INTO users (name, email, password_hash) VALUES ($1,$2,$3) RETURNING *",
    [name, email, passwordHash]
  );
  return rows[0];
}

// Persist the latest observed hour per neighborhood (idempotent upsert).
export async function saveSnapshots(neighborhoods) {
  if (!pool) return { saved: 0, reason: "no DATABASE_URL" };
  let saved = 0;
  for (const n of neighborhoods) {
    const c = n.current;
    await pool.query(
      `INSERT INTO air_quality_snapshots
         (neighborhood_id, observed_at, pm25, pm10, us_aqi, ozone, nitrogen_dioxide,
          temperature_c, humidity_pct, wind_kmh, source)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'open-meteo-live')
       ON CONFLICT (neighborhood_id, observed_at, source) DO NOTHING`,
      [n.id, c.time, c.pm25, c.pm10, c.aqi, c.ozone, c.no2, c.temp, c.humidity, c.wind]
    );
    saved++;
  }
  return { saved };
}
