// Data layer: live Open-Meteo air-quality + weather per Boston neighborhood,
// cached in memory (~1h TTL), with a deterministic SIMULATED fallback that is
// always labelled as simulated. Simulated data is never presented as real.
import { NEIGHBORHOODS, aqiCategory, pm25ToAqi } from "./neighborhoods.js";
import { saveSnapshots } from "./db.js";

const LIVE_CACHE_TTL_MS = 60 * 60 * 1000;
const SIMULATED_CACHE_TTL_MS = 5 * 60 * 1000;
// Open-Meteo multi-location requests: all neighborhoods in one call per API,
// reducing request count from 16 to 2 and avoiding shared-IP rate limits.
let cache = null; // { fetchedAt, source, neighborhoods: [...] }

function bostonNowHourKey() {
  // "YYYY-MM-DDTHH:00" in America/New_York, matching Open-Meteo local times.
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", hour12: false,
  }).formatToParts(new Date());
  const get = (t) => parts.find((p) => p.type === t).value;
  const hour = get("hour") === "24" ? "00" : get("hour");
  return `${get("year")}-${get("month")}-${get("day")}T${hour}:00`;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchJson(url, label = "Open-Meteo") {
  let lastErr;
  for (let attempt = 0; attempt <= 2; attempt++) {
    try {
      const res = await fetch(url, {
        signal: AbortSignal.timeout(20000),
        headers: {
          "User-Agent": "BostonAir/1.0 (air-quality dashboard; +https://github.com/Fenny2001/boston-air-quality)",
          Accept: "application/json",
        },
      });
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        const err = new Error(`HTTP ${res.status} ${res.statusText} for ${url.split("?")[0]}${body ? `: ${body.slice(0, 200)}` : ""}`);
        err.status = res.status;
        throw err;
      }
      return await res.json();
    } catch (err) {
      lastErr = err;
      console.warn(`Open-Meteo fetch failed (${label}, attempt ${attempt + 1}/3): status=${err.status ?? "n/a"} message=${err.message}`);
      if (attempt < 2) await sleep(500 * 2 ** attempt + Math.random() * 250);
    }
  }
  throw lastErr;
}

function asLocationArray(payload, label) {
  const locations = Array.isArray(payload) ? payload : [payload];
  if (locations.length !== NEIGHBORHOODS.length) {
    throw new Error(`${label} returned ${locations.length} locations, expected ${NEIGHBORHOODS.length}`);
  }
  for (const [i, location] of locations.entries()) {
    if (!location?.hourly?.time?.length) {
      throw new Error(`${label} location ${i} (${NEIGHBORHOODS[i].id}) missing hourly data`);
    }
  }
  return locations;
}

async function fetchAllNeighborhoods() {
  const latitudes = NEIGHBORHOODS.map((n) => n.lat).join(",");
  const longitudes = NEIGHBORHOODS.map((n) => n.lon).join(",");
  const aqUrl = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${latitudes}&longitude=${longitudes}&hourly=pm2_5,pm10,us_aqi,ozone,nitrogen_dioxide&past_days=7&forecast_days=3&timezone=America%2FNew_York`;
  const wxUrl = `https://api.open-meteo.com/v1/forecast?latitude=${latitudes}&longitude=${longitudes}&hourly=temperature_2m,relative_humidity_2m,wind_speed_10m,precipitation&past_days=7&forecast_days=3&timezone=America%2FNew_York`;
  // Sequential: only two requests total, no burst from Render's shared IP.
  const aqLocations = asLocationArray(await fetchJson(aqUrl, "all neighborhoods air-quality"), "air-quality");
  const wxLocations = asLocationArray(await fetchJson(wxUrl, "all neighborhoods weather"), "weather");
  return NEIGHBORHOODS.map((n, locationIndex) => {
    const aq = aqLocations[locationIndex];
    const wx = wxLocations[locationIndex];
    const times = aq.hourly.time;
    const wxByTime = new Map(wx.hourly.time.map((t, i) => [t, i]));
    const rows = times.map((time, i) => {
      const j = wxByTime.get(time);
      return {
        time,
        pm25: aq.hourly.pm2_5[i], pm10: aq.hourly.pm10[i], aqi: aq.hourly.us_aqi[i],
        ozone: aq.hourly.ozone[i], no2: aq.hourly.nitrogen_dioxide[i],
        temp: j != null ? wx.hourly.temperature_2m[j] : null,
        humidity: j != null ? wx.hourly.relative_humidity_2m[j] : null,
        wind: j != null ? wx.hourly.wind_speed_10m[j] : null,
        precip: j != null ? wx.hourly.precipitation[j] : null,
      };
    }).filter((r) => r.pm25 != null);
    return { ...n, rows };
  });
}

// --- Deterministic simulated fallback (labelled, never passed off as real) ---
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function simulatedNeighborhood(n, idx) {
  const rand = mulberry32(20261213 + idx * 7919);
  const base = 7 + idx * 0.9; // slight neighborhood offset
  const rows = [];
  const start = new Date(); start.setMinutes(0, 0, 0);
  start.setHours(start.getHours() - 7 * 24);
  let level = base;
  for (let h = 0; h < 240; h++) {
    const d = new Date(start.getTime() + h * 3600e3);
    const hour = d.getHours();
    const rush = Math.exp(-((hour - 8) ** 2) / 8) + Math.exp(-((hour - 18) ** 2) / 8);
    const wind = Math.max(2, 11 + 7 * Math.sin(h / 17 + idx) + rand() * 6);
    level += (base + rush * 6 - wind * 0.22 - level) * 0.18 + (rand() - 0.5) * 2.4;
    if (h === 150 + idx * 3) level += 16; // one spike so anomaly detection has signal
    const pm25 = Math.max(1.5, Math.round(level * 10) / 10);
    const pad = (v) => String(v).padStart(2, "0");
    rows.push({
      time: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(hour)}:00`,
      pm25, pm10: Math.round(pm25 * 1.7 * 10) / 10, aqi: pm25ToAqi(pm25),
      ozone: Math.round(30 + 25 * Math.max(0, Math.sin((hour - 6) / 24 * Math.PI * 2))),
      no2: Math.round(8 + rush * 22 + rand() * 6),
      temp: Math.round((2 + 5 * Math.sin((hour - 9) / 24 * Math.PI * 2) + rand() * 2) * 10) / 10,
      humidity: Math.round(55 + 20 * Math.sin(h / 23 + idx)),
      wind: Math.round(wind * 10) / 10, precip: 0,
    });
  }
  return { ...n, rows };
}

export async function getData({ force = false } = {}) {
  const ttl = cache?.source === "open-meteo-live" ? LIVE_CACHE_TTL_MS : SIMULATED_CACHE_TTL_MS;
  if (!force && cache && Date.now() - cache.fetchedAtMs < ttl) return cache;
  let neighborhoods, source;
  try {
    neighborhoods = await fetchAllNeighborhoods();
    const total = neighborhoods.reduce((s, n) => s + n.rows.length, 0);
    if (total < 500) throw new Error("Open-Meteo returned too little data");
    source = "open-meteo-live";
  } catch (err) {
    console.warn(`Open-Meteo fetch failed, using SIMULATED fallback (retry live in 5m): status=${err.status ?? "n/a"} message=${err.message}`);
    neighborhoods = NEIGHBORHOODS.map(simulatedNeighborhood);
    source = "simulated-fallback";
  }
  const nowKey = bostonNowHourKey();
  for (const n of neighborhoods) {
    let idx = n.rows.findIndex((r) => r.time > nowKey);
    n.nowIndex = idx === -1 ? n.rows.length - 1 : Math.max(0, idx - 1);
    n.current = n.rows[n.nowIndex];
    const prev = n.rows[Math.max(0, n.nowIndex - 3)];
    n.trend3h = prev ? Math.round((n.current.pm25 - prev.pm25) * 10) / 10 : 0;
    n.category = aqiCategory(n.current.aqi ?? pm25ToAqi(n.current.pm25));
  }
  cache = {
    fetchedAt: new Date().toISOString(), fetchedAtMs: Date.now(),
    source,
    sourceLabel: source === "open-meteo-live"
      ? "Live data: Open-Meteo Air Quality + Weather APIs (CAMS model)"
      : "SIMULATED fallback data — live Open-Meteo fetch unavailable",
    isSimulated: source !== "open-meteo-live",
    neighborhoods,
  };
  if (source === "open-meteo-live") {
    saveSnapshots(neighborhoods).catch((e) => console.warn("Snapshot save skipped:", e.message));
  }
  return cache;
}

export function publicNeighborhood(n) {
  return {
    id: n.id, name: n.name, lat: n.lat, lon: n.lon, x: n.x, y: n.y, note: n.note,
    current: n.current, category: n.category, trend3h: n.trend3h,
  };
}
