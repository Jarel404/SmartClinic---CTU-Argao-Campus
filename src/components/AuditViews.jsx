import { useEffect, useMemo, useState } from "react";
import { Empty } from "./StaffShared";
import { staffRequest } from "./bookingsApi";

/* Admin audit screen: who did what and when. Filter by kind, role, words and dates.
   It holds no medical details, only the event text, the person's name and ID number. */

const ROLES = [["", "Everyone"], ["user", "Patients"], ["secretary", "Secretary"], ["nurse", "Nurse"], ["doctor", "Doctor"], ["admin", "Admin"]];
const ROLE_NAME = { user: "Patient", secretary: "Secretary", nurse: "Nurse", doctor: "Doctor", admin: "Admin" };

const stamp = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-PH", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
};

const csvCell = (value) => `"${String(value ?? "").replace(/"/g, '""')}"`;

export function AuditPanel({ token }) {
  const [filters, setFilters] = useState({ category: "", role: "", q: "", from: "", to: "" });
  const [typed, setTyped] = useState("");
  const [rows, setRows] = useState([]);
  const [categories, setCategories] = useState({});
  const [more, setMore] = useState(false);
  const [state, setState] = useState({ loading: true, error: "" });

  const query = useMemo(() => {
    const p = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => v && p.set(k, v));
    return p;
  }, [filters]);

  // Wait a moment after typing before searching.
  useEffect(() => {
    const t = setTimeout(() => setFilters((f) => (f.q === typed.trim() ? f : { ...f, q: typed.trim() })), 350);
    return () => clearTimeout(t);
  }, [typed]);

  useEffect(() => {
    let active = true;
    setState({ loading: true, error: "" });
    staffRequest(token, `admin/audit?${query}`)
      .then((data) => {
        if (!active) return;
        setRows(data.entries || []);
        setMore(Boolean(data.hasMore));
        setCategories(data.categories || {});
        setState({ loading: false, error: "" });
      })
      .catch((error) => active && setState({ loading: false, error: error.message }));
    return () => { active = false; };
  }, [token, query]);

  const loadMore = async () => {
    const last = rows[rows.length - 1];
    if (!last) return;
    const p = new URLSearchParams(query);
    p.set("before", String(last.id));
    setState((s) => ({ ...s, loading: true }));
    try {
      const data = await staffRequest(token, `admin/audit?${p}`);
      setRows((old) => [...old, ...(data.entries || [])]);
      setMore(Boolean(data.hasMore));
      setState({ loading: false, error: "" });
    } catch (error) {
      setState({ loading: false, error: error.message });
    }
  };

  const set = (key) => (event) => setFilters((f) => ({ ...f, [key]: event.target.value }));
  const clear = () => { setTyped(""); setFilters({ category: "", role: "", q: "", from: "", to: "" }); };
  const filtered = Object.values(filters).some(Boolean) || typed;

  const download = () => {
    const lines = [["When", "Kind", "Who", "Role", "ID number", "Event"].map(csvCell).join(",")];
    rows.forEach((r) => lines.push([stamp(r.at), categories[r.category] || r.category, r.actorName, ROLE_NAME[r.role] || r.role, r.actorId, r.text].map(csvCell).join(",")));
    const url = URL.createObjectURL(new Blob([lines.join("\r\n")], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url; a.download = "smartclinic-audit-log.csv"; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="ad-card au">
      <style>{css}</style>
      <header className="ad-card-head">
        <div>
          <span className="ad-kicker">Security and accountability</span>
          <h2>Audit log</h2>
        </div>
        <button type="button" className="ad-btn ghost" onClick={download} disabled={!rows.length}>Download CSV</button>
      </header>

      <div className="au-filters">
        <label>Kind
          <select value={filters.category} onChange={set("category")}>
            <option value="">All kinds</option>
            {Object.entries(categories).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label>Role
          <select value={filters.role} onChange={set("role")}>
            {ROLES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="wide">Search
          <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Name, ID number or words" maxLength={80} />
        </label>
        <label>From<input type="date" value={filters.from} onChange={set("from")} /></label>
        <label>To<input type="date" value={filters.to} onChange={set("to")} /></label>
        {filtered && <button type="button" className="ad-btn ghost" onClick={clear}>Clear</button>}
      </div>

      {state.error && <p className="au-err" role="alert">{state.error}</p>}

      {rows.length === 0 && !state.loading && !state.error && <Empty small>No events match these filters.</Empty>}

      {rows.length > 0 && (
        <ul className="au-list">
          {rows.map((r) => (
            <li key={r.id}>
              <span className={`au-tag ${r.category}`}>{categories[r.category] || r.category}</span>
              <div>
                <strong>{r.text}</strong>
                <small>{r.actorName ? `${r.actorName} · ` : ""}{r.actorId ? `${r.actorId} · ` : ""}{ROLE_NAME[r.role] || r.role || "System"}</small>
              </div>
              <time dateTime={r.at}>{stamp(r.at)}</time>
            </li>
          ))}
        </ul>
      )}

      {state.loading && <p className="au-note">Loading…</p>}
      {more && !state.loading && <button type="button" className="ad-btn au-more" onClick={loadMore}>Load more</button>}
    </section>
  );
}

const css = `
.au-filters { display:grid; grid-template-columns:repeat(auto-fit,minmax(140px,1fr)); gap:10px; align-items:end; margin:14px 0 10px; }
.au-filters label { display:grid; gap:4px; font-size:.76rem; font-weight:600; color:#12315c; }
.au-filters label.wide { grid-column:span 2; }
.au-filters input, .au-filters select { width:100%; min-width:0; height:44px; padding:0 12px; border:1.5px solid #c7d6ea; border-radius:8px; font:400 16px 'Poppins', system-ui, sans-serif; background:#fff; color:#12315c; }
.au-filters input:focus, .au-filters select:focus { outline:none; border-color:#0b72e7; box-shadow:0 0 0 3px #0b72e733; }
.au-filters .ad-btn { height:44px; }
.au-list { list-style:none; margin:8px 0 0; padding:0; display:grid; gap:8px; }
.au-list li { display:grid; grid-template-columns:auto minmax(0,1fr) auto; gap:4px 12px; align-items:center; padding:10px 12px; border:1px solid #dbe7f6; border-radius:12px; background:#fff; color:#12315c; }
.au-list strong { display:block; font-size:.88rem; font-weight:600; overflow-wrap:anywhere; }
.au-list small, .au-list time { font-size:.76rem; color:#5b6b80; }
.au-list time { white-space:nowrap; text-align:right; }
.au-tag { min-width:92px; text-align:center; padding:4px 10px; border-radius:999px; background:#e8f1fd; color:#0b4fa0; font-size:.7rem; font-weight:600; }
.au-tag.login, .au-tag.account { background:#fff1db; color:#8a4b00; }
.au-tag.document, .au-tag.clearance { background:#e3f6ea; color:#14663a; }
.au-err { color:#9b1c1c; font-weight:600; font-size:.84rem; }
.au-note { color:#5b6b80; font-size:.84rem; }
.au-more { margin:14px auto 0; display:block; min-height:44px; }
@media (max-width:640px) {
  .au-filters label.wide { grid-column:1 / -1; }
  .au-list li { grid-template-columns:minmax(0,1fr); }
  .au-list time { text-align:left; }
  .au-tag { justify-self:start; min-width:0; }
}
`;
