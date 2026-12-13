// AI assistant: deterministic tool execution over real metrics, then optional
// Gemini (primary) or OpenAI-compatible (secondary) synthesis. The LLM only
// explains tool results — it never calculates or invents numbers. Without a
// key (or on LLM error) a templated grounded answer is returned.
import { forecastNeighborhood, detectAnomalies } from "./ml.js";
import { aqiCategory, pm25ToAqi } from "./neighborhoods.js";

function findNeighborhood(data, message) {
  const m = message.toLowerCase();
  return data.neighborhoods.find((n) => m.includes(n.name.toLowerCase()) || m.includes(n.id.replace("-", " "))) || null;
}

const tools = {
  get_current_air(data, args = {}) {
    const list = args.neighborhoodId
      ? data.neighborhoods.filter((n) => n.id === args.neighborhoodId)
      : data.neighborhoods;
    return list.map((n) => ({
      neighborhood: n.name, time: n.current.time, pm25: n.current.pm25, pm10: n.current.pm10,
      aqi: n.current.aqi ?? pm25ToAqi(n.current.pm25), category: n.category.label,
      ozone: n.current.ozone, no2: n.current.no2, tempC: n.current.temp,
      humidityPct: n.current.humidity, windKmh: n.current.wind, trend3hPm25: n.trend3h,
    }));
  },
  forecast_neighborhood(data, args = {}) {
    const targets = args.neighborhoodId
      ? data.neighborhoods.filter((n) => n.id === args.neighborhoodId)
      : data.neighborhoods;
    return targets.map((n) => {
      const f = forecastNeighborhood(n, 24);
      return {
        neighborhood: f.name, avgPm25Next24h: f.avgPm25, peak: f.peak,
        maxAqiNext24h: f.maxAqi, unhealthyHours: f.unhealthyHours,
        firstHours: f.hours.slice(0, 6).map((h) => ({ time: h.time, pm25: h.pm25, aqi: h.aqi })),
        tomorrowSameTime: f.hours[23] ? { time: f.hours[23].time, pm25: f.hours[23].pm25, aqi: f.hours[23].aqi } : null,
        currentPm25: n.current.pm25, currentWindKmh: n.current.wind,
        forecastWindKmh: f.hours.map((h) => h.wind),
      };
    });
  },
  get_anomalies(data) {
    return detectAnomalies(data).slice(0, 8);
  },
  compare_neighborhoods(data) {
    const sorted = [...data.neighborhoods].sort((a, b) => (b.current.aqi ?? 0) - (a.current.aqi ?? 0));
    return {
      worst: sorted.slice(0, 3).map((n) => ({ neighborhood: n.name, aqi: n.current.aqi, pm25: n.current.pm25, category: n.category.label })),
      best: sorted.slice(-3).reverse().map((n) => ({ neighborhood: n.name, aqi: n.current.aqi, pm25: n.current.pm25, category: n.category.label })),
      cityAveragePm25: Math.round((data.neighborhoods.reduce((s, n) => s + n.current.pm25, 0) / data.neighborhoods.length) * 10) / 10,
    };
  },
  health_guidance(data, args = {}) {
    const n = args.neighborhoodId
      ? data.neighborhoods.find((x) => x.id === args.neighborhoodId)
      : [...data.neighborhoods].sort((a, b) => (b.current.aqi ?? 0) - (a.current.aqi ?? 0))[0];
    const aqi = n.current.aqi ?? pm25ToAqi(n.current.pm25);
    return {
      neighborhood: n.name, aqi, category: aqiCategory(aqi).label,
      guidance: aqiCategory(aqi).guidance,
      disclaimer: "General public-health information only, not medical advice. Follow official local guidance and your clinician's advice.",
    };
  },
};

function planTools(message, data) {
  const m = message.toLowerCase();
  const hood = findNeighborhood(data, message);
  const args = hood ? { neighborhoodId: hood.id } : {};
  const plan = [];
  if (/worst|best|cleanest|compare|which neighborhood|rank/.test(m)) plan.push(["compare_neighborhoods", {}]);
  if (/tomorrow|forecast|next 24|will|expected|worse|better|predict|unhealthy/.test(m)) plan.push(["forecast_neighborhood", args]);
  if (/spike|anomal|unusual|sudden|why/.test(m)) plan.push(["get_anomalies", {}]);
  if (/health|safe|run|exercise|mask|asthma|kid|child|outside|precaution/.test(m)) plan.push(["health_guidance", args]);
  if (/now|current|today|right now/.test(m) || plan.length === 0) plan.push(["get_current_air", args]);
  if (/why/.test(m) && !plan.some(([t]) => t === "forecast_neighborhood")) plan.push(["forecast_neighborhood", args]);
  return [...new Map(plan.map((p) => [p[0], p])).values()];
}

function fallbackAnswer(message, results, data) {
  const parts = [];
  const src = data.isSimulated ? " (simulated fallback data)" : " (live Open-Meteo data)";
  for (const { tool, result } of results) {
    if (tool === "get_current_air") {
      const worst = [...result].sort((a, b) => (b.aqi ?? 0) - (a.aqi ?? 0))[0];
      parts.push(result.length === 1
        ? `${result[0].neighborhood} right now: US AQI ${result[0].aqi} (${result[0].category}), PM2.5 ${result[0].pm25} µg/m³, wind ${result[0].windKmh} km/h${src}.`
        : `Across Boston right now the highest reading is ${worst.neighborhood} at US AQI ${worst.aqi} (${worst.category}), PM2.5 ${worst.pm25} µg/m³${src}.`);
    }
    if (tool === "compare_neighborhoods") {
      const spread = (result.worst[0]?.aqi ?? 0) - (result.best[0]?.aqi ?? 0);
      parts.push(spread <= 2
        ? `All eight neighborhoods are reading about the same right now (AQI ~${result.worst[0]?.aqi}, city-average PM2.5 ${result.cityAveragePm25} µg/m³) — the CAMS model grid is coarse, so small neighborhood differences aren't resolved.`
        : `Worst air now: ${result.worst.map((w) => `${w.neighborhood} (AQI ${w.aqi})`).join(", ")}. Cleanest: ${result.best.map((w) => `${w.neighborhood} (AQI ${w.aqi})`).join(", ")}. City-average PM2.5 is ${result.cityAveragePm25} µg/m³.`);
    }
    if (tool === "forecast_neighborhood") {
      const worst = [...result].sort((a, b) => b.maxAqiNext24h - a.maxAqiNext24h)[0];
      parts.push(`Next 24h forecast: ${worst.neighborhood} peaks at PM2.5 ${worst.peak.pm25} µg/m³ (AQI ${worst.peak.aqi}, ${worst.peak.category}) around ${worst.peak.time.replace("T", " ")}; ${worst.unhealthyHours} hour(s) above AQI 100 across the worst neighborhood. This is a model prediction, not a confirmed cause — wind, traffic patterns and regional transport can all shift it.`);
    }
    if (tool === "get_anomalies") {
      parts.push(result.length
        ? `Recent unusual readings: ${result.slice(0, 3).map((a) => `${a.neighborhood} ${a.time.replace("T", " ")} PM2.5 ${a.pm25} vs 48h baseline ${a.baseline48h} (z=${a.zScore})`).join("; ")}. These are statistical flags for investigation, not proof of a specific source.`
        : "No statistically unusual PM2.5 spikes or drops (|z| ≥ 2.5 vs 48h baseline) in the current window.");
    }
    if (tool === "health_guidance") {
      parts.push(`For ${result.neighborhood} (AQI ${result.aqi}, ${result.category}): ${result.guidance} ${result.disclaimer}`);
    }
  }
  return parts.join("\n\n");
}

const SYSTEM_PROMPT = `You are Boston Air's air-quality assistant. Answer ONLY from the tool results provided. Never invent numbers. Clearly distinguish model predictions from confirmed causes; do not claim a specific pollution source caused a reading. Give general practical precautions only — no medical diagnosis or personal medical advice, and include a brief not-medical-advice note when health is discussed. Be concise and plain-spoken. Mention data is simulated only if the tool context says so.`;

async function geminiSynthesize(message, results, data) {
  const model = process.env.GEMINI_MODEL || "gemini-flash-lite-latest";
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [{
          role: "user",
          parts: [{ text: `Data source: ${data.sourceLabel}, fetched ${data.fetchedAt}.\nTool results (JSON):\n${JSON.stringify(results, null, 1)}\n\nUser question: ${message}` }],
        }],
        generationConfig: { temperature: 0.3, maxOutputTokens: 600 },
      }),
      signal: AbortSignal.timeout(30000),
    }
  );
  if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
  const json = await res.json();
  const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text).join("").trim();
  if (!text) throw new Error("Gemini returned no text");
  return text;
}

async function openAiSynthesize(message, results, data) {
  const base = (process.env.LLM_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, "");
  const res = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.LLM_API_KEY}` },
    body: JSON.stringify({
      model: process.env.LLM_MODEL || "gpt-4o-mini", temperature: 0.3,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: `Data source: ${data.sourceLabel}, fetched ${data.fetchedAt}.\nTool results (JSON):\n${JSON.stringify(results, null, 1)}\n\nUser question: ${message}` },
      ],
    }),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`LLM HTTP ${res.status}`);
  const json = await res.json();
  const text = json.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error("LLM returned no text");
  return text;
}

export async function runAgent(message, data) {
  const plan = planTools(message, data);
  const results = plan.map(([tool, args]) => ({ tool, args, result: tools[tool](data, args) }));
  const toolsUsed = results.map(({ tool, args }) => ({ tool, args }));
  let answer, mode = "fallback";
  try {
    if (process.env.GEMINI_API_KEY) { answer = await geminiSynthesize(message, results, data); mode = "gemini"; }
    else if (process.env.LLM_API_KEY) { answer = await openAiSynthesize(message, results, data); mode = "llm"; }
  } catch (err) {
    console.warn("LLM synthesis failed, using grounded fallback:", err.message);
  }
  if (!answer) { answer = fallbackAnswer(message, results, data); mode = "fallback"; }
  return {
    answer, mode, toolsUsed,
    dataSource: data.source, isSimulated: data.isSimulated, fetchedAt: data.fetchedAt,
    suggestions: [
      "Which neighborhood has the worst air right now?",
      "Will PM2.5 be unhealthy in the next 24 hours?",
      "Why is air quality expected to get worse tomorrow?",
      "Is it safe to go for a run outside today?",
      "Any unusual pollution spikes recently?",
    ],
  };
}
