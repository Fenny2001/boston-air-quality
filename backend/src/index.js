import "dotenv/config";
import express from "express";
import cors from "cors";
import { getData, publicNeighborhood } from "./data.js";
import { forecastNeighborhood, backtest, detectAnomalies } from "./ml.js";
import { runAgent } from "./agent.js";
import { signup, login, me, seedDemoUser } from "./auth.js";
import { ensureTables, usingDatabase } from "./db.js";
import { aqiCategory } from "./neighborhoods.js";

const app = express();
const PORT = process.env.PORT || 4000;
app.use(cors());
app.use(express.json());

const meta = (data) => ({
  dataSource: data.source, sourceLabel: data.sourceLabel,
  isSimulated: data.isSimulated, fetchedAt: data.fetchedAt,
});

app.get("/", (req, res) => {
  res.json({
    name: "Boston Air — Urban Air Quality Monitoring & Pollution Prediction API",
    status: "ok",
    dataNote: "Live Open-Meteo air-quality/weather data when available; clearly labelled simulated fallback otherwise.",
    endpoints: ["/api/health", "/api/overview", "/api/neighborhoods/:id/history", "/api/forecast", "/api/anomalies", "/api/evaluation", "POST /api/agent/chat", "POST /api/auth/signup", "POST /api/auth/login", "GET /api/auth/me"],
  });
});

app.get("/api/health", async (req, res) => {
  let dataSource = "unknown";
  try { dataSource = (await getData()).source; } catch { /* keep unknown */ }
  res.json({
    status: "ok", service: "boston-air-quality-api",
    database: usingDatabase() ? "configured (Neon Postgres)" : "not configured — in-memory users, no snapshot persistence",
    dataSource,
    agent: process.env.GEMINI_API_KEY
      ? `Gemini synthesis enabled (${process.env.GEMINI_MODEL || "gemini-flash-lite-latest"})`
      : process.env.LLM_API_KEY
        ? `LLM synthesis enabled (${process.env.LLM_MODEL || "gpt-4o-mini"})`
        : "deterministic grounded fallback (set GEMINI_API_KEY to enable Gemini)",
    timestamp: new Date().toISOString(),
  });
});

app.get("/api/overview", async (req, res) => {
  const data = await getData();
  const hoods = data.neighborhoods.map(publicNeighborhood);
  const worst = [...hoods].sort((a, b) => (b.current.aqi ?? 0) - (a.current.aqi ?? 0))[0];
  const best = [...hoods].sort((a, b) => (a.current.aqi ?? 0) - (b.current.aqi ?? 0))[0];
  res.json({
    ...meta(data),
    city: {
      avgPm25: Math.round((hoods.reduce((s, n) => s + n.current.pm25, 0) / hoods.length) * 10) / 10,
      avgAqi: Math.round(hoods.reduce((s, n) => s + (n.current.aqi ?? 0), 0) / hoods.length),
      worst: { id: worst.id, name: worst.name, aqi: worst.current.aqi, pm25: worst.current.pm25, category: worst.category.label },
      best: { id: best.id, name: best.name, aqi: best.current.aqi, pm25: best.current.pm25, category: best.category.label },
    },
    neighborhoods: hoods,
  });
});

app.get("/api/neighborhoods/:id/history", async (req, res) => {
  const data = await getData();
  const n = data.neighborhoods.find((x) => x.id === req.params.id);
  if (!n) return res.status(404).json({ error: "Unknown neighborhood", id: req.params.id });
  const hours = Math.min(Math.max(parseInt(req.query.hours, 10) || 72, 6), 168);
  res.json({
    ...meta(data), id: n.id, name: n.name,
    history: n.rows.slice(Math.max(0, n.nowIndex - hours + 1), n.nowIndex + 1),
  });
});

app.get("/api/forecast", async (req, res) => {
  const data = await getData();
  const forecasts = data.neighborhoods.map((n) => forecastNeighborhood(n, 24));
  const cityHours = forecasts[0].hours.map((h, i) => ({
    time: h.time,
    pm25: Math.round((forecasts.reduce((s, f) => s + f.hours[i].pm25, 0) / forecasts.length) * 10) / 10,
    openMeteoPm25: h.openMeteoPm25 == null ? null
      : Math.round((forecasts.reduce((s, f) => s + (f.hours[i].openMeteoPm25 ?? 0), 0) / forecasts.length) * 10) / 10,
  }));
  res.json({
    ...meta(data),
    model: "Ridge regression per neighborhood (lag1/24/48, rolling24, hour, temp, humidity, wind)",
    cityAverage: cityHours,
    neighborhoods: forecasts,
    alert: forecasts.some((f) => f.unhealthyHours > 0)
      ? "PM2.5 is predicted to reach unhealthy levels (AQI > 100) in at least one neighborhood in the next 24 hours."
      : "No neighborhood is predicted to exceed AQI 100 in the next 24 hours.",
  });
});

app.get("/api/anomalies", async (req, res) => {
  const data = await getData();
  res.json({ ...meta(data), method: "z-score vs trailing 48h baseline, |z| ≥ 2.5 and |Δ| ≥ 4 µg/m³", anomalies: detectAnomalies(data) });
});

app.get("/api/evaluation", async (req, res) => {
  const data = await getData();
  res.json({ ...meta(data), evaluation: backtest(data) });
});

app.post("/api/agent/chat", async (req, res) => {
  const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
  if (!message) return res.status(400).json({ error: "Field 'message' is required and must be a non-empty string." });
  if (message.length > 1000) return res.status(400).json({ error: "Message is too long (max 1000 characters)." });
  try {
    const data = await getData();
    res.json(await runAgent(message, data));
  } catch (err) {
    console.error("Agent chat failed:", err.message);
    res.status(500).json({ error: "The air-quality assistant could not answer that question. Please try again." });
  }
});

app.post("/api/auth/signup", async (req, res) => {
  const r = await signup(req.body || {});
  res.status(r.status).json(r.error ? { error: r.error } : { token: r.token, user: r.user });
});
app.post("/api/auth/login", async (req, res) => {
  const r = await login(req.body || {});
  res.status(r.status).json(r.error ? { error: r.error } : { token: r.token, user: r.user });
});
app.get("/api/auth/me", async (req, res) => {
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const r = await me(token);
  res.status(r.status).json(r.error ? { error: r.error } : { user: r.user });
});

app.use((req, res) => res.status(404).json({ error: "Not found", path: req.path }));

ensureTables()
  .then(async (r) => { console.log("Database:", JSON.stringify(r)); await seedDemoUser(); })
  .catch((err) => console.error("Database setup failed (continuing in-memory):", err.message))
  .finally(() => {
    app.listen(PORT, () => {
      console.log(`Boston Air API listening on port ${PORT}`);
      console.log(usingDatabase() ? "DATABASE_URL set — Neon Postgres for users/snapshots." : "DATABASE_URL not set — in-memory users.");
      getData().then((d) => console.log("Data source:", d.source)).catch(() => {});
    });
  });
