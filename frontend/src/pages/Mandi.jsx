import { useEffect, useMemo, useState } from "react";
import { ArrowDownWideNarrow, RefreshCw } from "lucide-react";
import { api, money } from "../api";
import { Notice, PageShell } from "./Weather";

const PAGE_SIZE = 25;
export default function Mandi() {
  const [snapshot, setSnapshot] = useState(null); const [error, setError] = useState(""); const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState(""); const [market, setMarket] = useState("all"); const [page, setPage] = useState(1); const [sort, setSort] = useState("market");
  async function load() { setLoading(true); setError(""); try { setSnapshot(await api("/mandi")); } catch (err) { setError(err.message); } finally { setLoading(false); } }
  useEffect(() => { load(); }, []);
  const markets = [...new Set((snapshot?.rates || []).map((row) => row.market))].sort();
  const rows = useMemo(() => (snapshot?.rates || []).filter((row) => (market === "all" || row.market === market) && `${row.crop} ${row.market} ${row.district || ""}`.toLowerCase().includes(query.toLowerCase())).sort((a, b) => sort === "price" ? (a.priceNumeric ?? 0) - (b.priceNumeric ?? 0) : a.market.localeCompare(b.market)), [snapshot, market, query, sort]);
  const visible = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  return <PageShell eyebrow="MARKET INFORMATION" title="Mandi rates" intro="Browse published prices when an AMIS market snapshot is available. Check the unit and report date before comparing prices.">
    <div className="tool-toolbar"><label>Search crop or market<input value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder="e.g. wheat, Lahore" /></label><label>Market<select value={market} onChange={(event) => { setMarket(event.target.value); setPage(1); }}><option value="all">All markets</option>{markets.map((name) => <option key={name}>{name}</option>)}</select></label><button className="button button-soft" onClick={load} disabled={loading}><RefreshCw size={16} /> Refresh</button></div>
    {error && <Notice kind="error">{error}</Notice>}
    {!loading && snapshot?.status === "unavailable" && <Notice>AMIS rates are unavailable right now. No sample prices are shown.</Notice>}
    {snapshot?.status === "stale" && <Notice kind="warning">This snapshot may be out of date. Verify prices with the market source.</Notice>}
    {snapshot?.rates?.length > 0 && <div className="table-card"><div className="table-meta"><span>{rows.length} listed results</span><span>{snapshot.fetchedAt ? `Retrieved ${new Date(snapshot.fetchedAt).toLocaleString()}` : "Retrieval time unknown"}</span><button className="text-button" onClick={() => setSort(sort === "price" ? "market" : "price")}><ArrowDownWideNarrow size={16} /> Sort by {sort === "price" ? "market" : "price"}</button></div><div className="table-scroll"><table><thead><tr><th>Crop</th><th>Market</th><th>Price</th><th>Unit</th><th>Reported</th></tr></thead><tbody>{visible.map((row, index) => { const verified = row.priceNumeric != null && row.unit && row.reportedDate; return <tr key={`${row.market}-${row.crop}-${index}`}><td>{row.crop}</td><td>{row.market}</td><td>{verified ? `Rs ${money(row.priceNumeric)}` : "Not fully reported"}</td><td>{row.unit || "Not reported"}</td><td>{row.reportedDate || "Not reported"}</td></tr>; })}</tbody></table></div><div className="pagination"><button className="button button-soft" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page} of {Math.max(1, Math.ceil(rows.length / PAGE_SIZE))}</span><button className="button button-soft" disabled={page * PAGE_SIZE >= rows.length} onClick={() => setPage(page + 1)}>Next</button></div></div>}
    <p className="source-footnote">Source: <a href={snapshot?.source || "https://amis.pk/"} target="_blank" rel="noreferrer">AMIS Punjab</a>. Market data access and parser output require owner verification.</p>
  </PageShell>;
}
