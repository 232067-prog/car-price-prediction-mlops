"use client";

import { useEffect, useRef, useState } from "react";
import { formatCurrency, formatNumber, resolveApiBase } from "@/lib/format";

interface DealRating {
  label: string;
  asking_price: number;
  difference: number;
  difference_pct: number;
}

interface PredictResponse {
  predicted_price: number;
  price_low: number;
  price_high: number;
  car_age: number;
  mileage_per_year: number;
  model_name: string;
  orchestrated_by?: string;
  deal_rating?: DealRating;
}

interface MetricRow {
  split: string;
  model: string;
  mae: number;
  rmse: number;
  r2: number;
}

interface ValuationRecord {
  id: string;
  year: number;
  manufacturer: string;
  model: string;
  odometer: number;
  condition: string;
  predicted_price: number;
  deal_label?: string | null;
  created_by?: string;
}

const MANUFACTURERS = [
  "acura", "audi", "bmw", "buick", "cadillac", "chevrolet", "chrysler", "dodge", "ford", "gmc",
  "honda", "hyundai", "infiniti", "jeep", "kia", "lexus", "lincoln", "mazda", "mercedes-benz",
  "mitsubishi", "nissan", "ram", "subaru", "tesla", "toyota", "volkswagen", "volvo",
];

function dealClass(label?: string | null) {
  if (label === "Good Deal") return "good";
  if (label === "Overpriced") return "overpriced";
  return "fair";
}

const PRESETS = {
  camry: {
    year: 2019,
    manufacturer: "toyota",
    model: "camry",
    type: "sedan",
    size: "mid-size",
    paint_color: "silver",
    odometer: 65000,
    condition: "good",
    cylinders: "4 cylinders",
    fuel: "gas",
    transmission: "automatic",
    drive: "fwd",
    title_status: "clean",
    state: "ca",
    asking_price: "15500",
  },
  f150: {
    year: 2021,
    manufacturer: "ford",
    model: "f-150",
    type: "truck",
    size: "full-size",
    paint_color: "white",
    odometer: 42000,
    condition: "excellent",
    cylinders: "8 cylinders",
    fuel: "gas",
    transmission: "automatic",
    drive: "4wd",
    title_status: "clean",
    state: "tx",
    asking_price: "34000",
  },
  civic: {
    year: 2017,
    manufacturer: "honda",
    model: "civic",
    type: "sedan",
    size: "compact",
    paint_color: "grey",
    odometer: 78000,
    condition: "good",
    cylinders: "4 cylinders",
    fuel: "gas",
    transmission: "automatic",
    drive: "fwd",
    title_status: "clean",
    state: "fl",
    asking_price: "18500",
  },
};

export default function HomePage() {
  const apiBase = resolveApiBase();

  const [form, setForm] = useState({
    ...PRESETS.camry,
    save_record: true,
  });

  const [apiStatus, setApiStatus] = useState<{ label: string; state: "checking" | "online" | "offline" }>({
    label: "Checking PHP API",
    state: "checking",
  });
  const [loading, setLoading] = useState(false);
  const [statusTone, setStatusTone] = useState<"idle" | "success" | "error">("idle");
  const [lastSavedId, setLastSavedId] = useState<string | null>(null);
  const resultRef = useRef<HTMLElement>(null);
  const [statusMessage, setStatusMessage] = useState(
    "Requests are sent to the PHP API, which calls the ML service."
  );
  const [prediction, setPrediction] = useState<PredictResponse | null>(null);
  const [metricsRows, setMetricsRows] = useState<MetricRow[]>([]);
  const [splitFilter, setSplitFilter] = useState<"all" | "80/20" | "60/40">("all");
  const [importances, setImportances] = useState<Record<string, number>>({});
  const [valuations, setValuations] = useState<ValuationRecord[]>([]);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [authForm, setAuthForm] = useState({ name: "", email: "", password: "" });
  const [authError, setAuthError] = useState("");
  const [user, setUser] = useState<{ name: string; email: string; token: string } | null>(null);
  const [health, setHealth] = useState<{ php_version?: string; best_model?: string; ml?: boolean } | null>(null);

  async function refreshCatalog() {
    try {
      const res = await fetch(`${apiBase}/api/valuations`);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.items)) {
          setValuations(data.items);
        }
      }
    } catch {
      // ignore offline catalog errors
    }
  }

  useEffect(() => {
    async function init() {
      try {
        const healthRes = await fetch(`${apiBase}/health`);
        if (!healthRes.ok) throw new Error("API down");
        const health = await healthRes.json();
        const connected = Boolean(health.ml_service_connected);
        setHealth({ php_version: health.php_version, best_model: health.best_model, ml: connected });
        setApiStatus({
          label: connected ? "PHP + ML Online" : "PHP Online (ML Offline)",
          state: connected ? "online" : "offline",
        });

        const metaRes = await fetch(`${apiBase}/api/meta`);
        if (metaRes.ok) {
          const meta = await metaRes.json();
          if (Array.isArray(meta.metrics_table)) setMetricsRows(meta.metrics_table);
          if (meta.feature_importances) setImportances(meta.feature_importances);
        }
        await refreshCatalog();
      } catch {
        setApiStatus({ label: "API Offline", state: "offline" });
      }
    }
    init();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiBase]);

  useEffect(() => {
    if (!authModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAuthModalOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [authModalOpen]);

  async function handlePredict(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setStatusTone("idle");
    setStatusMessage("Requesting valuation…");

    try {
      const payload: Record<string, unknown> = {
        ...form,
        year: Number(form.year),
        odometer: Number(form.odometer),
      };
      if (form.asking_price) {
        payload.asking_price = Number(form.asking_price);
      } else {
        delete payload.asking_price;
      }

      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (user?.token) {
        headers.Authorization = `Bearer ${user.token}`;
      }

      const res = await fetch(`${apiBase}/api/predict`, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Prediction failed");

      setPrediction(data);
      setStatusTone("success");
      setStatusMessage(
        data.saved_record_id ? `Valuation complete. Saved to history as ${data.saved_record_id}.` : "Valuation complete."
      );
      setLastSavedId(data.saved_record_id ?? null);
      if (form.save_record) {
        await refreshCatalog();
      }
      if (window.matchMedia("(max-width: 1024px)").matches) {
        resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    } catch (err) {
      setStatusTone("error");
      setStatusMessage(
        err instanceof Error && err.message !== "Failed to fetch"
          ? err.message
          : "Could not reach the valuation service. Check your connection and try again."
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthError("");
    const endpoint = authMode === "register" ? "/api/auth/register" : "/api/auth/login";
    try {
      const res = await fetch(`${apiBase}${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(authForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Authentication failed");
      setUser({ name: data.user.name, email: data.user.email, token: data.token });
      setAuthModalOpen(false);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Authentication error");
    }
  }

  const visibleMetrics =
    splitFilter === "all" ? metricsRows : metricsRows.filter((r) => r.split === splitFilter);
  const topImportances = Object.entries(importances)
    .sort(([, a], [, b]) => b - a)
    .slice(0, 8);
  const maxImportance = Math.max(...topImportances.map(([, v]) => v), 0.01);

  return (
    <>
      <header className="navbar">
        <div className="navbar-inner">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">AV</span>
            <span className="brand-name">AutoValuate</span>
            <span className="brand-divider" />
            <span className="brand-sub">Vehicle valuation</span>
          </div>

          <nav className="nav-links">
            <a href="#estimator">Valuation</a>
            <a href="#benchmarks-section">Benchmarks</a>
            <a href="#catalog-section">History</a>
            <span className={`status-pill ${apiStatus.state}`}>
              <span className="status-dot" />
              <span className="status-label">{apiStatus.label}</span>
            </span>
            <div className="auth-bar">
              {user ? (
                <button
                  type="button"
                  className="user-chip"
                  onClick={() => setUser(null)}
                  title={`Signed in as ${user.email}. Click to sign out.`}
                >
                  <span className="avatar" aria-hidden="true">
                    {user.name
                      .split(" ")
                      .map((w) => w[0])
                      .join("")
                      .slice(0, 2)
                      .toUpperCase()}
                  </span>
                  <span className="user-chip-text">Sign out</span>
                </button>
              ) : (
                <button type="button" className="secondary-btn" onClick={() => setAuthModalOpen(true)}>
                  Sign in
                </button>
              )}
            </div>
          </nav>
        </div>
      </header>

      <div className="page-shell">
        <section className="hero">
          <div className="hero-copy">
            <span className="hero-eyebrow">Valuation workspace</span>
            <h1>Used vehicle fair-value estimator</h1>
            <p className="subtitle">
              Estimate market value and rate a listing&apos;s asking price. Predictions come from a Random Forest
              model trained on 100,000 Craigslist listings and are served through the PHP 8.2 API.
            </p>
            <div className="hero-stats">
              <div><span>Model accuracy (R²)</span><strong>0.8715</strong></div>
              <div><span>Mean absolute error</span><strong>$3,021</strong></div>
              <div><span>Training listings</span><strong>100,000</strong></div>
              <div><span>Models benchmarked</span><strong>5</strong></div>
            </div>
          </div>

          <div className="arch-card" aria-label="Live system architecture">
            <div className="arch-head">
              <span className="arch-title">System status</span>
              <span className="arch-sub">Request path</span>
            </div>
            <div className={`arch-node ${apiStatus.state === "checking" ? "checking" : "online"}`}>
              <span className="arch-dot" />
              <div>
                <strong>Next.js 15 frontend</strong>
                <span>TypeScript UI · port 3000</span>
              </div>
              <span className="arch-state">{apiStatus.state === "checking" ? "Checking" : "Operational"}</span>
            </div>
            <div className="arch-link" />
            <div className={`arch-node php ${health ? "online" : apiStatus.state === "checking" ? "checking" : "offline"}`}>
              <span className="arch-dot" />
              <div>
                <strong>PHP {health?.php_version ?? "8.2"} backend</strong>
                <span>Auth · catalog · orchestration · port 8000</span>
              </div>
              <span className="arch-state">{health ? "Operational" : apiStatus.state === "checking" ? "Checking" : "Unavailable"}</span>
            </div>
            <div className="arch-link" />
            <div className={`arch-node ${health?.ml ? "online" : apiStatus.state === "checking" ? "checking" : "offline"}`}>
              <span className="arch-dot" />
              <div>
                <strong>Python ML service</strong>
                <span>{health?.best_model ?? "Random Forest"} · internal network</span>
              </div>
              <span className="arch-state">{health?.ml ? "Operational" : apiStatus.state === "checking" ? "Checking" : "Unavailable"}</span>
            </div>
          </div>
        </section>

        <section className="intro-bar">
          <div className="preset-bar">
            <span className="preset-label">Sample vehicles</span>
            <button
              type="button"
              className="preset-btn"
              onClick={() => setForm((f) => ({ ...f, ...PRESETS.camry }))}
            >
              2019 Toyota Camry
            </button>
            <button
              type="button"
              className="preset-btn"
              onClick={() => setForm((f) => ({ ...f, ...PRESETS.f150 }))}
            >
              2021 Ford F-150
            </button>
            <button
              type="button"
              className="preset-btn"
              onClick={() => setForm((f) => ({ ...f, ...PRESETS.civic }))}
            >
              2017 Honda Civic
            </button>
          </div>
        </section>

        <main id="estimator" className="content-grid">
          <section className="panel form-panel">
            <form onSubmit={handlePredict}>
              <div className="form-section">
                <div className="form-section-head">
                  <h2>Vehicle</h2>
                  <span>Make, model, and body configuration</span>
                </div>
                <div className="field-grid">
                  <label>
                    <span>Model Year</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={1991}
                      max={2026}
                      value={form.year}
                      onChange={(e) => setForm({ ...form, year: Number(e.target.value) })}
                      required
                    />
                  </label>
                  <label>
                    <span>Manufacturer</span>
                    <input
                      type="text"
                      list="manufacturer-options"
                      autoComplete="off"
                      value={form.manufacturer}
                      onChange={(e) => setForm({ ...form, manufacturer: e.target.value.toLowerCase() })}
                      required
                    />
                    <datalist id="manufacturer-options">
                      {MANUFACTURERS.map((m) => (
                        <option key={m} value={m} />
                      ))}
                    </datalist>
                  </label>
                  <label>
                    <span>Model</span>
                    <input
                      type="text"
                      value={form.model}
                      onChange={(e) => setForm({ ...form, model: e.target.value })}
                      required
                    />
                  </label>
                  <label>
                    <span>Body Type</span>
                    <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                      <option value="sedan">Sedan</option>
                      <option value="suv">SUV</option>
                      <option value="truck">Truck</option>
                      <option value="pickup">Pickup</option>
                      <option value="coupe">Coupe</option>
                      <option value="hatchback">Hatchback</option>
                      <option value="wagon">Wagon</option>
                      <option value="van">Van</option>
                      <option value="unknown">Unknown</option>
                    </select>
                  </label>
                  <label>
                    <span>Size Class</span>
                    <select value={form.size} onChange={(e) => setForm({ ...form, size: e.target.value })}>
                      <option value="compact">Compact</option>
                      <option value="mid-size">Mid-size</option>
                      <option value="full-size">Full-size</option>
                      <option value="sub-compact">Sub-compact</option>
                      <option value="unknown">Unknown</option>
                    </select>
                  </label>
                  <label>
                    <span>Exterior Color</span>
                    <select
                      value={form.paint_color}
                      onChange={(e) => setForm({ ...form, paint_color: e.target.value })}
                    >
                      <option value="white">White</option>
                      <option value="black">Black</option>
                      <option value="silver">Silver</option>
                      <option value="grey">Grey</option>
                      <option value="blue">Blue</option>
                      <option value="red">Red</option>
                      <option value="unknown">Unknown</option>
                    </select>
                  </label>
                </div>
              </div>

              <div className="form-section">
                <div className="form-section-head">
                  <h2>Mechanical and usage</h2>
                  <span>Powertrain specifications and recorded mileage</span>
                </div>
                <div className="field-grid">
                  <label>
                    <span>Odometer (miles)</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={299999}
                      value={form.odometer}
                      onChange={(e) => setForm({ ...form, odometer: Number(e.target.value) })}
                      required
                    />
                  </label>
                  <label>
                    <span>Condition</span>
                    <select
                      value={form.condition}
                      onChange={(e) => setForm({ ...form, condition: e.target.value })}
                    >
                      <option value="new">New</option>
                      <option value="like new">Like New</option>
                      <option value="excellent">Excellent</option>
                      <option value="good">Good</option>
                      <option value="fair">Fair</option>
                      <option value="salvage">Salvage</option>
                      <option value="unknown">Unknown</option>
                    </select>
                  </label>
                  <label>
                    <span>Cylinders</span>
                    <select
                      value={form.cylinders}
                      onChange={(e) => setForm({ ...form, cylinders: e.target.value })}
                    >
                      <option value="3 cylinders">3 Cylinders</option>
                      <option value="4 cylinders">4 Cylinders</option>
                      <option value="5 cylinders">5 Cylinders</option>
                      <option value="6 cylinders">6 Cylinders</option>
                      <option value="8 cylinders">8 Cylinders</option>
                      <option value="other">Other</option>
                      <option value="unknown">Unknown</option>
                    </select>
                  </label>
                  <label>
                    <span>Fuel Type</span>
                    <select value={form.fuel} onChange={(e) => setForm({ ...form, fuel: e.target.value })}>
                      <option value="gas">Gas</option>
                      <option value="diesel">Diesel</option>
                      <option value="hybrid">Hybrid</option>
                      <option value="electric">Electric</option>
                      <option value="other">Other</option>
                    </select>
                  </label>
                  <label>
                    <span>Transmission</span>
                    <select
                      value={form.transmission}
                      onChange={(e) => setForm({ ...form, transmission: e.target.value })}
                    >
                      <option value="automatic">Automatic</option>
                      <option value="manual">Manual</option>
                      <option value="other">Other</option>
                    </select>
                  </label>
                  <label>
                    <span>Drivetrain</span>
                    <select value={form.drive} onChange={(e) => setForm({ ...form, drive: e.target.value })}>
                      <option value="fwd">FWD</option>
                      <option value="rwd">RWD</option>
                      <option value="4wd">4WD</option>
                      <option value="unknown">Unknown</option>
                    </select>
                  </label>
                </div>
              </div>

              <div className="form-section">
                <div className="form-section-head">
                  <h2>Title and asking price</h2>
                  <span>Title status, state market, and asking price</span>
                </div>
                <div className="field-grid">
                  <label>
                    <span>Title Status</span>
                    <select
                      value={form.title_status}
                      onChange={(e) => setForm({ ...form, title_status: e.target.value })}
                    >
                      <option value="clean">Clean</option>
                      <option value="rebuilt">Rebuilt</option>
                      <option value="salvage">Salvage</option>
                      <option value="lien">Lien</option>
                      <option value="missing">Missing</option>
                    </select>
                  </label>
                  <label>
                    <span>State (US 2-letter)</span>
                    <input
                      type="text"
                      maxLength={2}
                      value={form.state.toUpperCase()}
                      pattern="[A-Za-z]{2}"
                      title="Two-letter US state code, e.g. CA"
                      autoCapitalize="characters"
                      onChange={(e) => setForm({ ...form, state: e.target.value.toLowerCase() })}
                      required
                    />
                  </label>
                  <label className="full-span asking-box">
                    <span className="label-with-badge">
                      Asking price (USD, optional)
                      <span className="new-badge">New</span>
                    </span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      value={form.asking_price}
                      onChange={(e) => setForm({ ...form, asking_price: e.target.value })}
                      placeholder="Enter listing price to compute Deal Rating"
                    />
                  </label>
                </div>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={form.save_record}
                    onChange={(e) => setForm({ ...form, save_record: e.target.checked })}
                  />
                  <span>Save this valuation to history</span>
                </label>
              </div>

              <div className="form-actions">
                <button type="submit" className="primary-button" disabled={loading} aria-busy={loading}>
                  {loading && <span className="spinner" aria-hidden="true" />}
                  {loading ? "Calculating…" : "Get valuation"}
                </button>
              </div>
            </form>
          </section>

          <aside
            ref={resultRef}
            className={`panel result-panel ${loading ? "is-loading" : ""}`}
            aria-live="polite"
            aria-busy={loading}
          >
            <span className="result-eyebrow">Estimated fair market value</span>
            <div className={`predicted-price ${prediction ? "" : "is-empty"}`}>
              {prediction ? formatCurrency(prediction.predicted_price) : "$ —"}
            </div>
            <p className="price-range">
              {prediction ? (
                <>
                  Likely range <strong>{formatCurrency(prediction.price_low)}</strong> to{" "}
                  <strong>{formatCurrency(prediction.price_high)}</strong>
                </>
              ) : (
                "Fill in the vehicle details and select Get valuation to see the estimate here."
              )}
            </p>

            {prediction && (
              <div className="range-bar" aria-hidden="true">
                <div className="range-track">
                  <div className="range-fill" />
                  {(() => {
                    const lo = prediction.price_low;
                    const hi = prediction.price_high;
                    const pad = Math.max((hi - lo) * 0.35, 500);
                    const min = lo - pad;
                    const max = hi + pad;
                    const pos = (v: number) => `${Math.min(100, Math.max(0, ((v - min) / (max - min)) * 100))}%`;
                    return (
                      <>
                        <span className="range-zone" style={{ left: pos(lo), width: `calc(${pos(hi)} - ${pos(lo)})` }} />
                        <span className="range-marker predicted" style={{ left: pos(prediction.predicted_price) }} />
                        {prediction.deal_rating && (
                          <span
                            className="range-marker asking"
                            style={{ left: pos(prediction.deal_rating.asking_price) }}
                            title="Asking price"
                          />
                        )}
                      </>
                    );
                  })()}
                </div>
                <div className="range-legend">
                  <span><i className="dot predicted" /> Fair value</span>
                  {prediction.deal_rating && <span><i className="dot asking" /> Asking price</span>}
                  <span><i className="dot zone" /> Likely range</span>
                </div>
              </div>
            )}

            {prediction?.deal_rating && (
              <div className="deal-box">
                <div className="deal-header">
                  <span className="label-with-badge">
                    <strong>Deal Rating</strong>
                    <span className="new-badge">New</span>
                  </span>
                  <span className={`deal-badge ${dealClass(prediction.deal_rating.label)}`}>
                    {prediction.deal_rating.label}
                  </span>
                </div>
                <p className="deal-detail">
                  Asking price ({formatCurrency(prediction.deal_rating.asking_price)}) is{" "}
                  {Math.abs(prediction.deal_rating.difference_pct).toFixed(1)}%{" "}
                  {prediction.deal_rating.difference >= 0 ? "above" : "below"} estimated fair value.
                </p>
                <p className="deal-scale">
                  Good deal: more than 15% below · Fair: within ±15% · Overpriced: more than 15% above
                </p>
              </div>
            )}

            <div className="telemetry-grid">
              <div className="telemetry-item">
                <span className="telemetry-key">Car Age</span>
                <span className="telemetry-val">{prediction ? `${prediction.car_age} yrs` : "--"}</span>
              </div>
              <div className="telemetry-item">
                <span className="telemetry-key label-with-badge">
                  Mileage / Yr
                  <span className="new-badge new-badge-sm">New</span>
                </span>
                <span className="telemetry-val">
                  {prediction ? `${formatNumber(prediction.mileage_per_year)} mi/yr` : "--"}
                </span>
              </div>
              <div className="telemetry-item">
                <span className="telemetry-key">Active Model</span>
                <span className="telemetry-val">{prediction ? prediction.model_name : "--"}</span>
              </div>
            </div>

            <p className={`status-message tone-${statusTone}`} role={statusTone === "error" ? "alert" : undefined}>
              {statusMessage}
            </p>
          </aside>
        </main>

        {metricsRows.length > 0 && (
          <section id="benchmarks-section" className="analytics-grid">
            <div className="panel benchmarks-panel">
              <div className="panel-header">
                <div>
                  <span className="result-eyebrow">Evaluation · 80/20 and 60/40 splits</span>
                  <h2 className="label-with-badge">
                    Model benchmark
                    <span className="new-badge">New</span>
                  </h2>
                </div>
                <div className="split-tabs">
                  {(["all", "80/20", "60/40"] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      className={`split-tab ${splitFilter === tab ? "active" : ""}`}
                      onClick={() => setSplitFilter(tab)}
                    >
                      {tab === "all" ? "All" : tab}
                    </button>
                  ))}
                </div>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Split</th>
                      <th>Model</th>
                      <th className="num">MAE (USD)</th>
                      <th className="num hide-xs">RMSE (USD)</th>
                      <th className="num">R²</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleMetrics.map((row) => (
                      <tr
                        key={`${row.split}-${row.model}`}
                        className={row.model === "Random Forest" ? "best-row" : ""}
                      >
                        <td>{row.split}</td>
                        <td>{row.model}</td>
                        <td className="num">{formatCurrency(row.mae)}</td>
                        <td className="num hide-xs">{formatCurrency(row.rmse)}</td>
                        <td className="num">{row.r2.toFixed(4)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="panel importance-panel">
              <div className="panel-header">
                <div>
                  <span className="result-eyebrow">Model Explainability</span>
                  <h2>Feature importance</h2>
                </div>
              </div>
              <div className="importance-list">
                {topImportances.map(([name, value]) => (
                  <div key={name}>
                    <div className="imp-head">
                      <span className="label-with-badge">
                        {name}
                        {name === "mileage_per_year" && <span className="new-badge new-badge-sm">New</span>}
                      </span>
                      <span>{(value * 100).toFixed(1)}%</span>
                    </div>
                    <div className="imp-track">
                      <div className="imp-fill" style={{ width: `${Math.round((value / maxImportance) * 100)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        <section id="catalog-section" className="panel catalog-panel">
          <div className="panel-header">
            <div>
              <span className="result-eyebrow">Stored by the PHP backend</span>
              <h2>Recent valuations</h2>
            </div>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th className="hide-sm">Record</th>
                  <th>Vehicle</th>
                  <th className="hide-sm">Condition</th>
                  <th className="num hide-xs">Odometer</th>
                  <th className="num">Fair Value</th>
                  <th>Deal Rating</th>
                  <th className="hide-sm">User</th>
                </tr>
              </thead>
              <tbody>
                {valuations.length === 0 && (
                  <tr>
                    <td colSpan={7} className="empty-row">No valuations saved yet. Run one above.</td>
                  </tr>
                )}
                {valuations.map((item) => (
                  <tr key={item.id} className={item.id === lastSavedId ? "is-new" : ""}>
                    <td className="mono hide-sm">{item.id}</td>
                    <td className="vehicle-cell">
                      {item.year} {item.manufacturer} {item.model}
                    </td>
                    <td className="hide-sm">{item.condition}</td>
                    <td className="num hide-xs">{formatNumber(item.odometer)} mi</td>
                    <td className="num">{formatCurrency(item.predicted_price)}</td>
                    <td>
                      {item.deal_label ? (
                        <span
                          className={`deal-badge sm ${dealClass(item.deal_label)}`}
                        >
                          {item.deal_label}
                        </span>
                      ) : (
                        "--"
                      )}
                    </td>
                    <td className="hide-sm">{item.created_by || "guest"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <footer className="site-footer">
        <div>
          <strong>AutoValuate</strong> · Muhammad Haris Shahzad (232067) · BSSE Semester VII DevOps Capstone
        </div>
        <div className="footer-stack">
          <span>PHP 8.2</span><span>Next.js 15</span><span>scikit-learn</span><span>Docker Compose</span>
          <span>GitHub Actions</span><span>AWS EC2</span><span>Ansible</span>
        </div>
      </footer>

      {authModalOpen && (
        <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && setAuthModalOpen(false)}>
          <div className="panel modal-card" role="dialog" aria-modal="true" aria-labelledby="auth-title">
            <div className="panel-header">
              <h2 id="auth-title">{authMode === "login" ? "Sign in" : "Create an account"}</h2>
              <button type="button" className="icon-btn" aria-label="Close" onClick={() => setAuthModalOpen(false)}>
                ×
              </button>
            </div>
            <form onSubmit={handleAuthSubmit}>
              <div className="field-grid">
                {authMode === "register" && (
                  <label className="full-span">
                    <span>Full Name</span>
                    <input
                      type="text"
                      value={authForm.name}
                      onChange={(e) => setAuthForm({ ...authForm, name: e.target.value })}
                      required
                    />
                  </label>
                )}
                <label className="full-span">
                  <span>Email</span>
                  <input
                    type="email"
                    autoComplete="email"
                    value={authForm.email}
                    onChange={(e) => setAuthForm({ ...authForm, email: e.target.value })}
                    required
                  />
                </label>
                <label className="full-span">
                  <span>Password</span>
                  <input
                    type="password"
                    autoComplete={authMode === "login" ? "current-password" : "new-password"}
                    minLength={4}
                    value={authForm.password}
                    onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })}
                    required
                  />
                </label>
              </div>
              {authError && (
                <p className="status-message tone-error" role="alert">
                  {authError}
                </p>
              )}
              <div className="form-actions">
                <button type="submit" className="primary-button">
                  {authMode === "login" ? "Sign in" : "Register"}
                </button>
              </div>
              <p className="auth-switch">
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => setAuthMode(authMode === "login" ? "register" : "login")}
                >
                  {authMode === "login" ? "Need an account? Register" : "Already registered? Sign in"}
                </button>
              </p>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
