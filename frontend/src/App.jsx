import React, { useEffect, useRef, useState } from "react";
import {
  ResponsiveContainer, AreaChart, Area, LineChart, Line, XAxis, YAxis,
  CartesianGrid, Tooltip, Legend,
} from "recharts";

const API = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
const DEMO = { email: "demo@bostonair.app", password: "demo1234" };

async function api(path, opts = {}) {
  const res = await fetch(`${API}${path}`, {
    headers: { "Content-Type": "application/json", ...(opts.headers || {}) },
    signal: AbortSignal.timeout(45000), ...opts,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `Request failed (${res.status})`);
  return json;
}

// ---------- offline demo snapshot (labelled simulated; only if API unreachable) ----------
const HOODS = [
  ["downtown", "Downtown", 56, 42], ["back-bay", "Back Bay", 44, 50], ["south-boston", "South Boston", 62, 62],
  ["dorchester", "Dorchester", 55, 82], ["roxbury", "Roxbury", 42, 70], ["east-boston", "East Boston", 78, 30],
  ["charlestown", "Charlestown", 55, 24], ["jamaica-plain", "Jamaica Plain", 26, 78],
];
function offlineData() {
  const neighborhoods = HOODS.map(([id, name, x, y], i) => {
    const pm25 = 8 + i * 1.3, aqi = Math.round(38 + i * 6);
    return {
      id, name, x, y, note: "Offline demo", trend3h: i % 2 ? 1.2 : -0.8,
      current: { time: new Date().toISOString().slice(0, 13) + ":00", pm25, pm10: pm25 * 1.7, aqi, ozone: 32, no2: 18, temp: 6, humidity: 58, wind: 9 },
      category: { label: aqi <= 50 ? "Good" : "Moderate", color: aqi <= 50 ? "#00e400" : "#ffff00", guidance: "" },
    };
  });
  const hours = Array.from({ length: 24 }, (_, h) => ({
    time: `+${h + 1}h`, pm25: Math.round((11 + 4 * Math.sin(h / 4)) * 10) / 10,
    openMeteoPm25: Math.round((12 + 4 * Math.sin(h / 4)) * 10) / 10,
  }));
  return {
    overview: { isSimulated: true, sourceLabel: "SIMULATED offline demo snapshot — API unreachable", fetchedAt: new Date().toISOString(), neighborhoods, city: { avgPm25: 12.6, avgAqi: 59, worst: { name: "Jamaica Plain", aqi: 80 }, best: { name: "Downtown", aqi: 38 } } },
    forecast: { isSimulated: true, cityAverage: hours, neighborhoods: neighborhoods.map((n) => ({ id: n.id, name: n.name, avgPm25: 11, maxAqi: 72, unhealthyHours: 0, peak: { time: "+8h", pm25: 15, aqi: 72, category: "Moderate" }, hours })), alert: "Offline demo forecast." },
    anomalies: { anomalies: [] },
    evaluation: { evaluation: { model: { mae: "—", rmse: "—" }, baseline: { mae: "—", rmse: "—" }, improvementMaePct: "—", holdoutHours: 36, points: 0, note: "Offline demo — evaluation unavailable." } },
  };
}

// ---------- hooks / motion helpers ----------
function useReveal() {
  useEffect(() => {
    const els = document.querySelectorAll(".reveal:not(.in)");
    const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && e.target.classList.add("in")), { threshold: 0.12 });
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  });
}
function Counter({ to, suffix = "" }) {
  const [v, setV] = useState(0);
  const ref = useRef(null);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      const start = performance.now();
      const tick = (t) => {
        const p = Math.min(1, (t - start) / 1400);
        setV(Math.round(to * (1 - Math.pow(1 - p, 3))));
        if (p < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    if (ref.current) io.observe(ref.current);
    return () => io.disconnect();
  }, [to]);
  return <span ref={ref}>{v}{suffix}</span>;
}
const Sky = () => (
  <div className="sky" aria-hidden="true">
    {Array.from({ length: 26 }, (_, i) => (
      <span key={i} className="particle" style={{
        left: `${(i * 37) % 100}%`, top: `${(i * 53) % 100}%`,
        width: 3 + (i % 4) * 2, height: 3 + (i % 4) * 2,
        animationDelay: `${(i % 9) * 1.3}s`, animationDuration: `${11 + (i % 7) * 2}s`,
      }} />
    ))}
    <div className="cloud c1" /><div className="cloud c2" /><div className="cloud c3" />
  </div>
);
const Logo = () => <span className="logo"><span className="logo-orb" />Boston&nbsp;Air</span>;

// ---------- landing ----------
function Landing({ go, overview }) {
  useReveal();
  const avgAqi = overview?.city?.avgAqi ?? 62;
  return (
    <div className="page">
      <header className="nav glass">
        <Logo />
        <nav className="nav-links">
          <a href="#features">Features</a><a href="#how">How it works</a><a href="#data">Data</a><a href="#aqi">AQI guide</a>
        </nav>
        <div className="nav-cta">
          <button className="btn ghost" onClick={() => go("#/login")}>Log in</button>
          <button className="btn primary" onClick={() => go("#/signup")}>Start free</button>
        </div>
      </header>

      <section className="hero">
        <div className="hero-copy reveal in">
          <p className="eyebrow">AI-Powered Urban Air Quality · Boston</p>
          <h1>Know the air<br />before it<br /><span className="grad">turns unhealthy.</span></h1>
          <p className="lede">
            Boston Air monitors PM2.5 across eight neighborhoods, forecasts pollution
            24 hours ahead with a machine-learning model, flags unusual spikes, and
            explains it all in plain English — so you can plan your run, your commute,
            and your kids' outdoor time with real numbers.
          </p>
          <div className="hero-cta">
            <button className="btn primary big" onClick={() => go("#/signup")}>Create free account</button>
            <button className="btn glassy big" onClick={() => go("#/login")}>Try the demo →</button>
          </div>
          <div className="hero-stats">
            <div><strong><Counter to={8} /></strong><span>neighborhoods</span></div>
            <div><strong><Counter to={24} suffix="h" /></strong><span>PM2.5 forecast</span></div>
            <div><strong><Counter to={avgAqi} /></strong><span>city AQI now*</span></div>
          </div>
          <p className="fine">*{overview ? overview.sourceLabel : "Live Open-Meteo data when available"} · General information, not medical advice.</p>
        </div>
        <div className="hero-visual reveal in">
          <div className="orb-wrap">
            <div className="aqi-orb"><span className="orb-num">{avgAqi}</span><span className="orb-label">US AQI · Boston</span></div>
            <div className="float-card fc1">🌫️ PM2.5 forecast<br /><strong>Next 24h modelled hourly</strong></div>
            <div className="float-card fc2">⚠️ Spike detection<br /><strong>z-score vs 48h baseline</strong></div>
            <div className="float-card fc3">🤖 Ask Boston Air<br /><strong>“Will it be unhealthy tomorrow?”</strong></div>
          </div>
        </div>
      </section>

      <div className="marquee"><div className="marquee-track">
        {["PM2.5 forecasting", "Neighborhood AQI", "Spike alerts", "Gemini AI assistant", "Open-Meteo live data", "Health guidance", "Backtested model", "Boston neighborhoods"].concat(
          ["PM2.5 forecasting", "Neighborhood AQI", "Spike alerts", "Gemini AI assistant", "Open-Meteo live data", "Health guidance", "Backtested model", "Boston neighborhoods"]
        ).map((s, i) => <span key={i}>{s} ✦</span>)}
      </div></div>

      <section id="features" className="section">
        <h2 className="reveal">What it does</h2>
        <div className="cards">
          {[
            ["🔮", "24-hour PM2.5 forecasting", "A ridge-regression model trained per neighborhood on lagged pollution, hour-of-day, temperature, humidity and wind — backtested against a persistence baseline, with measured error shown, not promised."],
            ["📍", "Neighborhood monitoring", "Downtown to Dorchester: current PM2.5, PM10, ozone, NO₂ and US AQI on a stylized Boston map, refreshed from live Open-Meteo (CAMS) data."],
            ["🚨", "Anomaly detection", "Statistical spike/drop flags versus a trailing 48-hour baseline — investigation alerts that distinguish unusual readings from confirmed causes."],
            ["🤖", "Gemini AI assistant", "Ask “Why is air quality expected to get worse tomorrow?” Tools fetch real metrics first; Gemini only explains them — it never invents numbers."],
            ["🌡️", "Weather-aware analysis", "Temperature, humidity, wind and precipitation joined with pollution to study how weather moves Boston's air."],
            ["🫁", "Plain-English health guidance", "Standard US AQI categories and practical precautions for sensitive groups — general information, never a diagnosis."],
          ].map(([icon, title, body], i) => (
            <article key={title} className="card glass reveal" style={{ transitionDelay: `${i * 70}ms` }}>
              <div className="card-icon">{icon}</div><h3>{title}</h3><p>{body}</p>
            </article>
          ))}
        </div>
      </section>

      <section id="how" className="section">
        <h2 className="reveal">How it works</h2>
        <div className="steps">
          {[
            ["01", "Collect", "Hourly air-quality and weather data for eight Boston neighborhoods from the free Open-Meteo APIs, cached and snapshotted to Postgres."],
            ["02", "Predict", "A ridge-regression model forecasts PM2.5 for the next 24 hours; anomalies are flagged against a 48-hour baseline; accuracy is backtested on held-out hours."],
            ["03", "Explain", "Dashboards, alerts and a Gemini-powered assistant turn model output into answers residents can act on — predictions labelled as predictions."],
          ].map(([num, title, body]) => (
            <article key={num} className="step glass reveal"><span className="step-num">{num}</span><h3>{title}</h3><p>{body}</p></article>
          ))}
        </div>
        <div className="qa glass reveal">
          <p className="q">“Will PM2.5 be unhealthy in the next 24 hours?”</p>
          <p className="a">The assistant calls the forecasting tool, checks every neighborhood's predicted peak AQI, and answers with the actual modelled hours — distinguishing prediction from confirmed cause.</p>
        </div>
      </section>

      <section id="data" className="section split">
        <div className="glass panel reveal">
          <h3>Data sources</h3>
          <ul>
            <li><strong>Open-Meteo Air Quality API</strong> — CAMS-modelled PM2.5, PM10, US AQI, ozone, NO₂ (live, no key).</li>
            <li><strong>Open-Meteo Weather API</strong> — temperature, humidity, wind, precipitation.</li>
            <li><strong>Roadmap:</strong> OpenAQ ground-station measurements and NASA Earthdata satellite products for validation.</li>
          </ul>
        </div>
        <div className="glass panel reveal">
          <h3>Honest limitations</h3>
          <ul>
            <li>CAMS is a regional model grid — nearby neighborhoods can share similar values; it is not a sensor on your street.</li>
            <li>Forecasts are short-window model estimates with measured error, not guarantees.</li>
            <li>If live data is unavailable, a clearly labelled simulated fallback keeps the demo running — never presented as real.</li>
          </ul>
        </div>
      </section>

      <section id="aqi" className="section">
        <h2 className="reveal">US AQI guide</h2>
        <div className="aqi-scale reveal">
          {[["0–50", "Good", "#00e400"], ["51–100", "Moderate", "#ffff00"], ["101–150", "Sensitive groups", "#ff7e00"], ["151–200", "Unhealthy", "#ff0000"], ["201–300", "Very unhealthy", "#8f3f97"], ["301+", "Hazardous", "#7e0023"]].map(([range, label, color]) => (
            <div key={label} className="aqi-band" style={{ "--band": color }}><strong>{range}</strong><span>{label}</span></div>
          ))}
        </div>
      </section>

      <footer className="footer">
        <Logo />
        <p>Built by Mihir Sanjeevan Peddi · React · Express · Neon Postgres · Open-Meteo · Gemini</p>
        <p className="fine">Portfolio project. General information only — not medical advice. Follow official local air-quality guidance.</p>
      </footer>
    </div>
  );
}

// ---------- auth ----------
function AuthPage({ mode, go, onAuth }) {
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [shake, setShake] = useState(0);
  const isSignup = mode === "signup";

  async function submit(creds) {
    setBusy(true); setError("");
    try {
      const r = await api(`/api/auth/${isSignup && !creds ? "signup" : "login"}`, {
        method: "POST", body: JSON.stringify(creds || form),
      });
      onAuth(r);
    } catch (e) {
      if (creds && !API) { onAuth({ token: "offline-demo", user: { name: "Demo Resident", email: DEMO.email } }); return; }
      setError(e.message); setShake((s) => s + 1);
    } finally { setBusy(false); }
  }
  return (
    <div className="page auth-page">
      <button className="btn ghost back" onClick={() => go("#/")}>← Back home</button>
      <div className={`auth-card glass ${shake ? "shake" : ""}`} key={shake}>
        <div className="aqi-orb small"><span className="orb-num">Air</span></div>
        <h1>{isSignup ? "Create your account" : "Welcome back"}</h1>
        <p className="muted">{isSignup ? "Track Boston's air, forecasts and alerts." : "Log in to your Boston Air dashboard."}</p>
        {error && <p className="error">{error}</p>}
        <form onSubmit={(e) => { e.preventDefault(); submit(); }}>
          {isSignup && <input placeholder="Full name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />}
          <input type="email" placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
          <input type="password" placeholder="Password (8+ characters)" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
          <button className="btn primary big full" disabled={busy}>{busy ? "Please wait…" : isSignup ? "Sign up" : "Log in"}</button>
        </form>
        <button className="btn glassy full" disabled={busy} onClick={() => submit(DEMO)}>One-click demo account</button>
        <p className="muted small">
          {isSignup ? <>Already have an account? <a href="#/login">Log in</a></> : <>New here? <a href="#/signup">Create an account</a></>}
        </p>
        <p className="fine">Demo: {DEMO.email} / {DEMO.password}</p>
      </div>
    </div>
  );
}

// ---------- dashboard ----------
function Dashboard({ user, go, logout }) {
  const [data, setData] = useState(null);
  const [selected, setSelected] = useState("downtown");
  const [history, setHistory] = useState([]);
  const [chat, setChat] = useState([{ role: "assistant", text: "Ask me about Boston's air — current conditions, tomorrow's forecast, spikes, or whether it's a good day for a run." }]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  useReveal();

  useEffect(() => {
    (async () => {
      try {
        const [overview, forecast, anomalies, evaluation] = await Promise.all([
          api("/api/overview"), api("/api/forecast"), api("/api/anomalies"), api("/api/evaluation"),
        ]);
        setData({ overview, forecast, anomalies, evaluation });
      } catch { setData(offlineData()); }
    })();
  }, []);
  useEffect(() => {
    if (!data || data.overview.isSimulated && !API) { setHistory([]); return; }
    api(`/api/neighborhoods/${selected}/history?hours=72`)
      .then((r) => setHistory(r.history.map((h) => ({ ...h, label: h.time.slice(5).replace("T", " ") }))))
      .catch(() => setHistory([]));
  }, [selected, data]);

  if (!data) return <div className="page center"><div className="aqi-orb"><span className="orb-num">…</span><span className="orb-label">Loading Boston air</span></div></div>;
  const { overview, forecast, anomalies, evaluation } = data;
  const sel = overview.neighborhoods.find((n) => n.id === selected) || overview.neighborhoods[0];
  const selForecast = forecast.neighborhoods.find((n) => n.id === selected);

  async function ask(message) {
    const q = (message || input).trim();
    if (!q || busy) return;
    setInput(""); setBusy(true);
    setChat((c) => [...c, { role: "user", text: q }]);
    try {
      const r = await api("/api/agent/chat", { method: "POST", body: JSON.stringify({ message: q }) });
      setChat((c) => [...c, { role: "assistant", text: r.answer, mode: r.mode, tools: r.toolsUsed?.map((t) => t.tool) }]);
    } catch {
      setChat((c) => [...c, { role: "assistant", text: "The assistant is unreachable right now (offline demo). Current city AQI in this snapshot is " + overview.city.avgAqi + "." }]);
    } finally { setBusy(false); }
  }

  return (
    <div className="page">
      <header className="nav glass">
        <Logo />
        <span className={`badge ${overview.isSimulated ? "warn" : "live"}`}>
          <span className="dot" />{overview.isSimulated ? "Simulated fallback data" : "Live · Open-Meteo"}
        </span>
        <div className="nav-cta">
          <span className="muted">{user.name} · {user.email}</span>
          <button className="btn ghost" onClick={logout}>Log out</button>
        </div>
      </header>

      <section className="dash-hero reveal in">
        <div>
          <h1>Boston air, right now</h1>
          <p className="muted">{overview.sourceLabel} · fetched {new Date(overview.fetchedAt).toLocaleString()}</p>
          <p className="alert-line">{forecast.alert}</p>
        </div>
        <div className="aqi-orb"><span className="orb-num">{overview.city.avgAqi}</span><span className="orb-label">City US AQI</span></div>
        <div className="kpis">
          <div className="kpi glass"><span>City avg PM2.5</span><strong>{overview.city.avgPm25} µg/m³</strong></div>
          <div className="kpi glass"><span>Worst now</span><strong>{overview.city.worst.name} · AQI {overview.city.worst.aqi}</strong></div>
          <div className="kpi glass"><span>Cleanest now</span><strong>{overview.city.best.name} · AQI {overview.city.best.aqi}</strong></div>
          <div className="kpi glass"><span>Model MAE (backtest)</span><strong>{evaluation.evaluation.model.mae} vs {evaluation.evaluation.baseline.mae} baseline</strong></div>
        </div>
      </section>

      <section className="grid-2">
        <div className="glass panel reveal in">
          <h3>Neighborhood map <span className="muted small">(stylized, roughly geographic)</span></h3>
          <div className="map">
            <div className="river" />
            {overview.neighborhoods.map((n) => (
              <button key={n.id} className={`pin ${n.id === selected ? "active" : ""}`}
                style={{ left: `${n.x}%`, top: `${n.y}%`, "--pin": n.category.color }}
                onClick={() => setSelected(n.id)} title={`${n.name}: AQI ${n.current.aqi}`}>
                <span className="pin-dot" /><span className="pin-label">{n.name}<br />{n.current.aqi}</span>
              </button>
            ))}
          </div>
          <p className="fine">CAMS is a regional model grid — nearby neighborhoods may share similar values.</p>
        </div>

        <div className="glass panel reveal in">
          <h3>{sel.name} — {sel.category.label}</h3>
          <div className="detail-grid">
            <div><span>US AQI</span><strong style={{ color: sel.category.color }}>{sel.current.aqi}</strong></div>
            <div><span>PM2.5</span><strong>{sel.current.pm25} µg/m³</strong></div>
            <div><span>PM10</span><strong>{sel.current.pm10} µg/m³</strong></div>
            <div><span>Ozone</span><strong>{sel.current.ozone} µg/m³</strong></div>
            <div><span>NO₂</span><strong>{sel.current.no2} µg/m³</strong></div>
            <div><span>Wind</span><strong>{sel.current.wind} km/h</strong></div>
            <div><span>Temp / humidity</span><strong>{sel.current.temp}°C · {sel.current.humidity}%</strong></div>
            <div><span>PM2.5 trend 3h</span><strong>{sel.trend3h > 0 ? "▲" : "▼"} {Math.abs(sel.trend3h)}</strong></div>
          </div>
          <p className="muted">{sel.category.guidance}</p>
          {selForecast && <p className="muted">Next 24h: avg PM2.5 {selForecast.avgPm25} µg/m³, peak AQI {selForecast.maxAqi} ({selForecast.peak.category}) at {String(selForecast.peak.time).replace("T", " ")}.</p>}
          <div className="hood-chips">
            {overview.neighborhoods.map((n) => (
              <button key={n.id} className={n.id === selected ? "chip active" : "chip"} onClick={() => setSelected(n.id)}>{n.name}</button>
            ))}
          </div>
        </div>
      </section>

      <section className="grid-2">
        <div className="glass panel reveal">
          <h3>PM2.5 forecast — next 24 hours <span className="muted small">(city average: model vs Open-Meteo)</span></h3>
          <ResponsiveContainer width="100%" height={260}>
            <AreaChart data={forecast.cityAverage.map((h) => ({ ...h, label: String(h.time).slice(11, 16) }))}>
              <defs><linearGradient id="pm" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#2dd4bf" stopOpacity={0.7} /><stop offset="100%" stopColor="#2dd4bf" stopOpacity={0.05} /></linearGradient></defs>
              <CartesianGrid stroke="rgba(255,255,255,.12)" /><XAxis dataKey="label" stroke="#cbd5e1" tick={{ fontSize: 11 }} />
              <YAxis stroke="#cbd5e1" tick={{ fontSize: 11 }} unit=" µg" />
              <Tooltip contentStyle={{ background: "#0b1e3a", border: "1px solid rgba(255,255,255,.2)", borderRadius: 12 }} />
              <Legend />
              <Area type="monotone" dataKey="pm25" name="Boston Air model" stroke="#2dd4bf" fill="url(#pm)" strokeWidth={2.5} />
              <Line type="monotone" dataKey="openMeteoPm25" name="Open-Meteo CAMS" stroke="#fbbf24" strokeWidth={2} dot={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
        <div className="glass panel reveal">
          <h3>{sel.name} — last 72 hours</h3>
          {history.length ? (
            <ResponsiveContainer width="100%" height={260}>
              <LineChart data={history}>
                <CartesianGrid stroke="rgba(255,255,255,.12)" /><XAxis dataKey="label" stroke="#cbd5e1" tick={{ fontSize: 10 }} interval={11} />
                <YAxis stroke="#cbd5e1" tick={{ fontSize: 11 }} />
                <Tooltip contentStyle={{ background: "#0b1e3a", border: "1px solid rgba(255,255,255,.2)", borderRadius: 12 }} />
                <Legend />
                <Line type="monotone" dataKey="pm25" name="PM2.5 µg/m³" stroke="#38bdf8" strokeWidth={2.5} dot={false} />
                <Line type="monotone" dataKey="aqi" name="US AQI" stroke="#fb7185" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          ) : <p className="muted">History unavailable in offline demo.</p>}
        </div>
      </section>

      <section className="grid-2">
        <div className="glass panel reveal">
          <h3>Model evaluation <span className="muted small">(held-out last {evaluation.evaluation.holdoutHours}h, {evaluation.evaluation.points} points)</span></h3>
          <div className="detail-grid">
            <div><span>Ridge model MAE</span><strong>{evaluation.evaluation.model.mae} µg/m³</strong></div>
            <div><span>Ridge RMSE</span><strong>{evaluation.evaluation.model.rmse}</strong></div>
            <div><span>Persistence MAE</span><strong>{evaluation.evaluation.baseline.mae} µg/m³</strong></div>
            <div><span>Improvement</span><strong>{evaluation.evaluation.improvementMaePct}%</strong></div>
          </div>
          <p className="fine">{evaluation.evaluation.note}</p>
          <h3 style={{ marginTop: 18 }}>Recent anomalies</h3>
          {anomalies.anomalies?.length ? (
            <ul className="anomaly-list">
              {anomalies.anomalies.slice(0, 6).map((a, i) => (
                <li key={i}><span>{a.type === "spike" ? "📈" : "📉"} {a.neighborhood}</span><span>{String(a.time).replace("T", " ")} · PM2.5 {a.pm25} vs {a.baseline48h} (z={a.zScore})</span></li>
              ))}
            </ul>
          ) : <p className="muted">No unusual spikes or drops flagged in the current window.</p>}
        </div>

        <div className="glass panel chat reveal">
          <h3>Ask Boston Air 🤖</h3>
          <div className="chat-log">
            {chat.map((m, i) => (
              <div key={i} className={`msg ${m.role}`}>
                <p>{m.text}</p>
                {m.tools && <p className="fine">Tools: {m.tools.join(", ")} · mode: {m.mode}</p>}
              </div>
            ))}
            {busy && <div className="msg assistant typing"><span /><span /><span /></div>}
          </div>
          <div className="suggestions">
            {["Which neighborhood has the worst air right now?", "Will PM2.5 be unhealthy in the next 24 hours?", "Why is air quality expected to get worse tomorrow?", "Is it safe to go for a run outside today?"].map((q) => (
              <button key={q} className="chip" onClick={() => ask(q)}>{q}</button>
            ))}
          </div>
          <form className="chat-form" onSubmit={(e) => { e.preventDefault(); ask(); }}>
            <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask about Boston's air…" />
            <button className="btn primary" disabled={busy}>Ask</button>
          </form>
          <p className="fine">Gemini explains tool results when configured; otherwise a grounded fallback answers. Not medical advice.</p>
        </div>
      </section>
      <footer className="footer"><p className="fine">Boston Air · Open-Meteo data · Predictions are model estimates, not confirmed causes.</p></footer>
    </div>
  );
}

// ---------- app / routing ----------
export default function App() {
  const [route, setRoute] = useState(window.location.hash || "#/");
  const [user, setUser] = useState(() => {
    try { return JSON.parse(localStorage.getItem("bostonair-user")); } catch { return null; }
  });
  const [overview, setOverview] = useState(null);
  useEffect(() => {
    const onHash = () => setRoute(window.location.hash || "#/");
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  useEffect(() => { api("/api/overview").then(setOverview).catch(() => {}); }, []);
  const go = (hash) => { window.location.hash = hash; };
  const onAuth = ({ token, user }) => {
    localStorage.setItem("bostonair-token", token);
    localStorage.setItem("bostonair-user", JSON.stringify(user));
    setUser(user); go("#/app");
  };
  const logout = () => {
    localStorage.removeItem("bostonair-token"); localStorage.removeItem("bostonair-user");
    setUser(null); go("#/");
  };
  return (
    <>
      <Sky />
      {route.startsWith("#/login") ? <AuthPage mode="login" go={go} onAuth={onAuth} />
        : route.startsWith("#/signup") ? <AuthPage mode="signup" go={go} onAuth={onAuth} />
        : route.startsWith("#/app") ? (user ? <Dashboard user={user} go={go} logout={logout} /> : <AuthPage mode="login" go={go} onAuth={onAuth} />)
        : <Landing go={go} overview={overview} />}
    </>
  );
}
