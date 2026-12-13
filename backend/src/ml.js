// ML: ridge regression PM2.5 forecaster (pure JS, no dependencies).
// Features: bias, lag1, lag24, lag48, rolling24 mean, hour sin/cos,
// temperature, humidity, wind. Trained per neighborhood on the past window;
// next 24h predicted recursively, using Open-Meteo weather forecast when
// available. Backtest: hold out the last 36 observed hours, compare against
// a persistence baseline (tomorrow = same hour yesterday, lag24). Metrics are
// measured on whatever data source is active and labelled as such.
import { pm25ToAqi, aqiCategory } from "./neighborhoods.js";

function features(rows, i, lagOverride = null) {
  const pm = (j) => (lagOverride && lagOverride.has(j) ? lagOverride.get(j) : rows[j]?.pm25);
  const hour = Number(rows[i].time.slice(11, 13));
  let roll = 0, cnt = 0;
  for (let j = i - 24; j < i; j++) { const v = pm(j); if (v != null) { roll += v; cnt++; } }
  return [
    1, pm(i - 1) ?? pm(i), pm(i - 24) ?? pm(i), pm(i - 48) ?? pm(i),
    cnt ? roll / cnt : pm(i),
    Math.sin((hour / 24) * 2 * Math.PI), Math.cos((hour / 24) * 2 * Math.PI),
    (rows[i].temp ?? 5) / 10, (rows[i].humidity ?? 55) / 100, (rows[i].wind ?? 10) / 10,
  ];
}

function solve(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    [M[c], M[piv]] = [M[piv], M[c]];
    const d = M[c][c] || 1e-9;
    for (let j = c; j <= n; j++) M[c][j] /= d;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c];
      for (let j = c; j <= n; j++) M[r][j] -= f * M[c][j];
    }
  }
  return M.map((row) => row[n]);
}

export function trainRidge(rows, endExclusive, lambda = 1.0) {
  const X = [], y = [];
  for (let i = 49; i < endExclusive; i++) {
    if (rows[i].pm25 == null) continue;
    X.push(features(rows, i)); y.push(rows[i].pm25);
  }
  const d = X[0].length;
  const A = Array.from({ length: d }, () => Array(d).fill(0));
  const b = Array(d).fill(0);
  X.forEach((x, k) => {
    for (let i = 0; i < d; i++) {
      b[i] += x[i] * y[k];
      for (let j = 0; j < d; j++) A[i][j] += x[i] * x[j];
    }
  });
  for (let i = 1; i < d; i++) A[i][i] += lambda; // don't penalize bias
  return { weights: solve(A, b), trainRows: X.length };
}

const predict = (model, x) => Math.max(0.5, model.weights.reduce((s, w, i) => s + w * x[i], 0));

export function forecastNeighborhood(n, hours = 24) {
  const rows = n.rows, now = n.nowIndex;
  const model = trainRidge(rows, now + 1);
  const overrides = new Map();
  const out = [];
  for (let h = 1; h <= hours; h++) {
    const i = now + h;
    const baseRow = rows[i] || { ...rows[now], time: rows[now].time };
    // Ensure a row exists for feature extraction (weather from Open-Meteo forecast).
    const ext = rows.slice();
    while (ext.length <= i) ext.push({ ...rows[rows.length - 1] });
    const pm = predict(model, features(ext, i, overrides));
    overrides.set(i, pm);
    const aqi = pm25ToAqi(pm);
    out.push({
      time: baseRow.time, hoursAhead: h,
      pm25: Math.round(pm * 10) / 10, aqi, category: aqiCategory(aqi).label,
      openMeteoPm25: rows[i]?.pm25 ?? null, openMeteoAqi: rows[i]?.aqi ?? null,
      temp: baseRow.temp, wind: baseRow.wind, humidity: baseRow.humidity,
    });
  }
  const peak = out.reduce((m, r) => (r.pm25 > m.pm25 ? r : m), out[0]);
  return {
    id: n.id, name: n.name, hours: out, trainRows: model.trainRows,
    peak: { time: peak.time, pm25: peak.pm25, aqi: peak.aqi, category: peak.category },
    maxAqi: Math.max(...out.map((r) => r.aqi)),
    unhealthyHours: out.filter((r) => r.aqi > 100).length,
    avgPm25: Math.round((out.reduce((s, r) => s + r.pm25, 0) / out.length) * 10) / 10,
  };
}

export function backtest(data) {
  const HOLDOUT = 36;
  let modelAbs = 0, modelSq = 0, baseAbs = 0, baseSq = 0, count = 0;
  const perNeighborhood = [];
  for (const n of data.neighborhoods) {
    const rows = n.rows, now = n.nowIndex;
    const start = now - HOLDOUT + 1;
    if (start < 60) continue;
    const model = trainRidge(rows, start);
    const overrides = new Map();
    let mA = 0, bA = 0, c = 0;
    for (let i = start; i <= now; i++) {
      const pred = predict(model, features(rows, i, overrides));
      overrides.set(i, pred);
      const actual = rows[i].pm25;
      const persistence = rows[i - 24].pm25;
      modelAbs += Math.abs(pred - actual); modelSq += (pred - actual) ** 2;
      baseAbs += Math.abs(persistence - actual); baseSq += (persistence - actual) ** 2;
      mA += Math.abs(pred - actual); bA += Math.abs(persistence - actual); c++; count++;
    }
    perNeighborhood.push({
      id: n.id, name: n.name,
      modelMae: Math.round((mA / c) * 100) / 100,
      persistenceMae: Math.round((bA / c) * 100) / 100,
    });
  }
  const r2 = (v) => Math.round(v * 100) / 100;
  return {
    holdoutHours: HOLDOUT, points: count,
    dataSource: data.source, isSimulated: data.isSimulated,
    model: { name: "Ridge regression (lag1/24/48, rolling24, hour, temp, humidity, wind)", mae: r2(modelAbs / count), rmse: r2(Math.sqrt(modelSq / count)) },
    baseline: { name: "Persistence (same hour yesterday)", mae: r2(baseAbs / count), rmse: r2(Math.sqrt(baseSq / count)) },
    improvementMaePct: r2((1 - modelAbs / baseAbs) * 100),
    perNeighborhood,
    note: data.isSimulated
      ? "Evaluation on SIMULATED fallback data — not evidence of real-world accuracy."
      : "Evaluation on live Open-Meteo (CAMS) data for Boston; short window, indicative only.",
  };
}

export function detectAnomalies(data) {
  const out = [];
  for (const n of data.neighborhoods) {
    const rows = n.rows.slice(0, n.nowIndex + 1);
    for (let i = 48; i < rows.length; i++) {
      const window = rows.slice(i - 48, i).map((r) => r.pm25);
      const mean = window.reduce((s, v) => s + v, 0) / window.length;
      const sd = Math.sqrt(window.reduce((s, v) => s + (v - mean) ** 2, 0) / window.length) || 1;
      const z = (rows[i].pm25 - mean) / sd;
      if (Math.abs(z) >= 2.5 && Math.abs(rows[i].pm25 - mean) >= 4) {
        out.push({
          neighborhoodId: n.id, neighborhood: n.name, time: rows[i].time,
          pm25: rows[i].pm25, baseline48h: Math.round(mean * 10) / 10,
          zScore: Math.round(z * 100) / 100,
          type: z > 0 ? "spike" : "drop",
          aqi: rows[i].aqi ?? pm25ToAqi(rows[i].pm25),
        });
      }
    }
  }
  return out.sort((a, b) => Math.abs(b.zScore) - Math.abs(a.zScore)).slice(0, 30);
}
