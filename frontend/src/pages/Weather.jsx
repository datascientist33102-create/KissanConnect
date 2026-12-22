import { useEffect, useState } from "react";
import { CloudSun, RefreshCw } from "lucide-react";
import { api } from "../api";

const locations = ["Lahore", "Faisalabad", "Multan", "Gujranwala", "Karachi", "Peshawar", "Quetta", "Islamabad"];

export default function Weather() {
  const [district, setDistrict] = useState("Lahore");
  const [forecast, setForecast] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  async function load() {
    setLoading(true); setError("");
    try { setForecast(await api(`/weather?district=${encodeURIComponent(district)}`)); }
    catch (err) { setError(err.message); setForecast(null); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, [district]);
  const daily = forecast?.data?.daily;
  return <PageShell eyebrow="LOCAL FORECAST" title="Weather for your area" intro="A five-day forecast from Open-Meteo. Forecast conditions may differ from what you observe in the field.">
    <div className="tool-toolbar"><label>Location<select value={district} onChange={(event) => setDistrict(event.target.value)}>{locations.map((name) => <option key={name}>{name}</option>)}</select></label><button className="button button-soft" onClick={load} disabled={loading}><RefreshCw size={16} /> {loading ? "Updating…" : "Refresh"}</button></div>
    {error && <Notice kind="error">{error}</Notice>}
    {daily && <><div className="weather-overview"><CloudSun size={38} /><div><strong>{district}</strong><span>Five-day daily outlook</span></div><a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Source: Open-Meteo</a></div><div className="forecast-grid">{daily.time.map((date, index) => <article className="forecast-card" key={date}><span className="forecast-day">{new Date(`${date}T12:00:00`).toLocaleDateString("en-PK", { weekday: "short" })}</span><strong>{new Date(`${date}T12:00:00`).toLocaleDateString("en-PK", { day: "numeric", month: "short" })}</strong><div className="temp-range">{Math.round(daily.temperature_2m_max[index])}° <span>/ {Math.round(daily.temperature_2m_min[index])}°</span></div><span className="rain-chance">Rain chance {daily.precipitation_probability_max[index] ?? 0}%</span></article>)}</div></>}
    <p className="source-footnote">Weather data attribution: Open-Meteo. Current location coverage is limited to the listed cities.</p>
  </PageShell>;
}

export function PageShell({ eyebrow, title, intro, children }) { return <section className="page wrap"><div className="page-heading"><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{intro}</p></div><div className="page-content">{children}</div></section>; }
export function Notice({ kind = "info", children }) { return <div className={`notice notice-${kind}`} role="status">{children}</div>; }
