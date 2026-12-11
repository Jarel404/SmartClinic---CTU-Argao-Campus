import { useState } from "react";
import { PatientClearances } from "./ClearanceViews";
import { PatientDocumentRequests } from "./DocumentRequestViews";

/* "My Results", shown inside View Profile. Patients can only read it.

   The visits come from the server (GET /api/me/visits): the patient's
   finished visits, linked to their account by ID number. One visit looks like this
   (everything except id and date is optional):

   {
     id: 1,
     date: "YYYY-MM-DD", time: "9:30 AM",
     service: "Consultation and Treatment",
     reason: "", diagnosis: "",
     provider: "",                       // doctor or nurse
     vitals: { bloodPressure: "", temperature: "", pulseRate: "",
               respiratoryRate: "", weight: "", height: "" },
     medications: [""],
     results: [{ name: "", value: "" }], // lab or physical exam results
     followUp: "", selfCare: "", warningSigns: "",
     documents: [{ title: "", type: "Referral", url: "" }],
   }
*/

const CLINIC_PHONE = "(032) 485-8290";

const TABS = [
  { id: "history", label: "Visit history", icon: "clock" },
  { id: "results", label: "Results", icon: "pulse" },
  { id: "documents", label: "Documents", icon: "file" },
];

const VITALS = [
  { key: "bloodPressure", label: "Blood pressure", unit: "mmHg", icon: "heart" },
  { key: "temperature", label: "Temperature", unit: "°C", icon: "temp" },
  { key: "pulseRate", label: "Pulse rate", unit: "bpm", icon: "pulse" },
  { key: "respiratoryRate", label: "Respiratory rate", unit: "breaths/min", icon: "wind" },
  { key: "weight", label: "Weight", unit: "kg", icon: "scale" },
  { key: "height", label: "Height", unit: "cm", icon: "ruler" },
];

const STEPS = [
  { icon: "pin", title: "Visit the clinic", text: "Book a slot or walk in." },
  { icon: "pulse", title: "Get checked", text: "Clinic staff record your findings." },
  { icon: "file", title: "See it here", text: "Your results appear on this page." },
];

const ICONS = {
  clipboard: "M9 5H5v16h14V5h-4M9 3h6v4H9zM8 12h8M8 16h5",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3.5 2",
  pulse: "M3 12h4l2.5-6 4 12 2.5-6h5",
  file: "M6 3h8l5 5v13H6zM14 3v5h5M9 13h7M9 17h5",
  heart: "M12 20s-8-4.7-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 9c0 6.3-8 11-8 11Z",
  temp: "M10 14V5a2 2 0 0 1 4 0v9a4 4 0 1 1-4 0ZM12 9v8",
  wind: "M3 8h11a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h7",
  scale: "M4 4h16v16H4zM8 10a4.5 4.5 0 0 1 8 0M12 10l1.500-2",
  ruler: "M7 3h10v18H7zM7 7h4M7 11h6M7 15h4",
  pin: "M12 21s-7-6-7-12a7 7 0 0 1 14 0c0 6-7 12-7 12ZM12 11.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5Z",
  calendar: "M4 6h16v14H4zM4 10h16M8 3v5M16 3v5",
  down: "M6 9l6 6 6-6",
  lock: "M6 11h12v10H6zM8.5 11V7.5a3.5 3.5 0 0 1 7 0V11",
  open: "M14 4h6v6M20 4l-9 9M19 14v6H4V5h6",
};

function Icon({ name }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

// Reads "YYYY-MM-DD" as a local date, so the day never shifts.
function niceDate(text) {
  const [y, m, d] = String(text || "").split("-").map(Number);
  if (!y || !m || !d) return text || "";
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function Empty({ icon, title, text, onBook, children }) {
  return (
    <div className="mr-empty">
      <span className="mr-empty-art"><Icon name={icon} /></span>
      <h3>{title}</h3>
      <p>{text}</p>
      {children}
      {onBook && (
        <button type="button" className="vp-btn" onClick={onBook}>
          <Icon name="calendar" />Book a visit
        </button>
      )}
    </div>
  );
}

function Visit({ visit, open, onToggle, index }) {
  const medications = visit.medications?.filter(Boolean) || [];
  const results = visit.results || [];
  const details = [
    ["Reason for visit", visit.reason],
    ["Diagnosis", visit.diagnosis],
    ["Medications", medications.length > 0 && <ul>{medications.map((m, i) => <li key={i}>{m}</li>)}</ul>],
    ["Lab and test results", results.length > 0 && <ul>{results.map((r, i) => <li key={i}>{r.name}: {r.value}</li>)}</ul>],
    ["Follow-up plan", visit.followUp],
    ["Self-care instructions", visit.selfCare],
  ];

  return (
    <li className={open ? "mr-visit open" : "mr-visit"} style={{ "--i": index }}>
      <button type="button" aria-expanded={open} aria-controls={`mr-visit-${visit.id}`} onClick={onToggle}>
        <span>
          <strong>{visit.service || "Clinic visit"}</strong>
          <small>{[niceDate(visit.date), visit.time, visit.provider].filter(Boolean).join(" · ")}</small>
        </span>
        <Icon name="down" />
      </button>

      <div className="mr-more" id={`mr-visit-${visit.id}`}>
        <div>
          <dl>
            {details.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value || "Not recorded"}</dd>
              </div>
            ))}
          </dl>
          {visit.warningSigns && (
            <p className="mr-warning"><b>Get help right away if:</b> {visit.warningSigns}</p>
          )}
          <p className="mr-contact">Questions about this visit? Call the clinic at {CLINIC_PHONE}.</p>
        </div>
      </div>
    </li>
  );
}

export default function MyResults({ visits = [], error = "", onBook, token, startTab }) {
  const [tab, setTab] = useState(TABS.some((t) => t.id === startTab) ? startTab : "history");
  const [openId, setOpenId] = useState(null);

  // Newest visit first.
  const sorted = [...visits].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const documents = sorted.flatMap((v) => (v.documents || []).map((d) => ({ ...d, date: v.date })));
  const results = sorted.flatMap((v) => (v.results || []).map((r) => ({ ...r, date: v.date })));
  const hasVitals = (v) => VITALS.some((item) => v.vitals?.[item.key]);
  const checkup = sorted.find(hasVitals);
  const tabIndex = TABS.findIndex((t) => t.id === tab);

  // Left and right arrow keys move between the tabs.
  const arrowKeys = (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = TABS[(tabIndex + step + TABS.length) % TABS.length].id;
    setTab(next);
    document.getElementById(`mr-tab-${next}`)?.focus();
  };

  return (
    <section id="vp-results" className="vp-content mr" aria-labelledby="mr-title">
      <style>{css}</style>

      <div className="mr-card mr-top">
        <div className="mr-head">
          <span className="vp-icon"><Icon name="clipboard" /></span>
          <div>
            <h2 id="mr-title">My Results</h2>
            <p>Your clinic visits, findings and documents.</p>
            {error && <p role="alert" style={{ color: "#9b1c1c", fontWeight: 600 }}>{error}</p>}
          </div>
          <span className="mr-lock"><Icon name="lock" />View only</span>
        </div>

        <dl className="mr-stats">
          <div><dt>Clinic visits</dt><dd>{sorted.length}</dd></div>
          <div><dt>Last visit</dt><dd>{sorted.length ? niceDate(sorted[0].date) : "None yet"}</dd></div>
          <div><dt>Documents</dt><dd>{documents.length}</dd></div>
        </dl>
      </div>

      <div className="mr-tabs" role="tablist" aria-label="My Results" onKeyDown={arrowKeys}
        style={{ "--tab": tabIndex }}>
        <span className="mr-slider" aria-hidden="true" />
        {TABS.map((t) => (
          <button type="button" role="tab" key={t.id} id={`mr-tab-${t.id}`} aria-selected={tab === t.id}
            aria-controls="mr-panel" tabIndex={tab === t.id ? 0 : -1} onClick={() => setTab(t.id)}>
            <Icon name={t.icon} /><span>{t.label}</span>
          </button>
        ))}
      </div>

      <div id="mr-panel" className="mr-panel" role="tabpanel" aria-labelledby={`mr-tab-${tab}`} key={tab}>
        {tab === "history" && (
          <div className="mr-card">
            {sorted.length === 0 ? (
              <Empty icon="clock" title="No visits yet" onBook={onBook}
                text="After your first clinic visit, your history will show up here.">
                <ol className="mr-steps">
                  {STEPS.map((s, i) => (
                    <li key={s.title} style={{ "--i": i }}>
                      <span><Icon name={s.icon} /></span>
                      <strong>{s.title}</strong>
                      <small>{s.text}</small>
                    </li>
                  ))}
                </ol>
              </Empty>
            ) : (
              <ol className="mr-timeline">
                {sorted.map((visit, i) => (
                  <Visit key={visit.id} visit={visit} index={i} open={openId === visit.id}
                    onToggle={() => setOpenId(openId === visit.id ? null : visit.id)} />
                ))}
              </ol>
            )}
          </div>
        )}

        {tab === "results" && (
          <>
            <div className="mr-card">
              <div className="mr-title-row">
                <h3>Latest vital signs</h3>
                <small>{checkup ? `Taken ${niceDate(checkup.date)}` : "Recorded during your checkup"}</small>
              </div>
              <ul className="mr-vitals">
                {VITALS.map((item, i) => {
                  const value = checkup?.vitals[item.key];
                  return (
                    <li key={item.key} className={value ? "" : "none"} style={{ "--i": i }}>
                      <span><Icon name={item.icon} /></span>
                      <small>{item.label}</small>
                      <strong>{value || "—"}</strong>
                      <em>{value ? item.unit : "Not recorded"}</em>
                    </li>
                  );
                })}
              </ul>
              <svg className="mr-line" viewBox="0 0 600 40" preserveAspectRatio="none" aria-hidden="true">
                <path pathLength="1" d="M0 26H220l14-10 16 18 22-30 22 34 14-12h92l12-8 14 8h174" />
              </svg>
            </div>

            <div className="mr-card">
              <div className="mr-title-row"><h3>Lab and physical exam results</h3></div>
              {results.length === 0 ? (
                <Empty icon="pulse" title="No results yet"
                  text="Test and examination results will be listed here once the clinic records them." />
              ) : (
                <ul className="mr-list">
                  {results.map((r, i) => (
                    <li key={i} style={{ "--i": i }}>
                      <span><strong>{r.name}</strong><small>{niceDate(r.date)}</small></span>
                      <b>{r.value}</b>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}

        {tab === "documents" && (
          <div className="mr-card">
            {token && <PatientDocumentRequests token={token} />}
            {token && <PatientClearances token={token} />}
            {documents.length === 0 && token ? null : documents.length === 0 ? (
              <Empty icon="file" title="No documents yet"
                text="Papers issued to you by the clinic will be kept here.">
                <div className="mr-kinds"><span>Referrals</span><span>Medical certificates</span></div>
              </Empty>
            ) : (
              <ul className="mr-list">
                {documents.map((d, i) => (
                  <li key={i} style={{ "--i": i }}>
                    <span>
                      <strong>{d.title}</strong>
                      <small>{[d.type, niceDate(d.date)].filter(Boolean).join(" · ")}</small>
                    </span>
                    {d.url && (
                      <a href={d.url} target="_blank" rel="noreferrer" aria-label={`Open ${d.title}`}>
                        <Icon name="open" />Open
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      <p className="vp-note">Only authorized clinic personnel should add or change your records.</p>
    </section>
  );
}

const css = `
.mr { align-content:start; scroll-margin-top:90px; animation:mr-in .4s cubic-bezier(.2,.8,.2,1) backwards; }
.vp .mr h3 { margin:0; color:var(--navy); font-family:inherit; font-size:.95rem; font-weight:600; letter-spacing:normal; }
.vp .mr ul, .vp .mr ol { margin:0; padding:0; list-style:none; }
.vp .mr dl, .vp .mr dd { margin:0; }
.mr-card { min-width:0; padding:20px; border:1px solid var(--line); border-radius:16px; background:#fff; }
.mr-top { border-top:6px solid #ffc933; }
.mr-head { display:flex; flex-wrap:wrap; align-items:center; gap:12px; }
.mr-head > div { flex:1; min-width:140px; }
.mr-head p, .mr-title-row small { color:var(--muted); font-size:.78rem; }
.mr-lock { display:inline-flex; align-items:center; gap:6px; padding:3px 12px; border-radius:30px; background:var(--soft); color:var(--blue-text); font-size:.72rem; font-weight:600; }
.vp .mr-lock svg { width:14px; height:14px; }
.mr-stats { display:grid; grid-template-columns:repeat(3, minmax(0, 1fr)); gap:10px; margin-top:16px !important; }
.mr-stats div { display:flex; flex-direction:column; justify-content:space-between; padding:10px 14px; border-radius:12px; background:#f3f7fc; animation:mr-up .4s ease .1s backwards; }
.mr-stats div:nth-child(2) { animation-delay:.18s; }
.mr-stats div:nth-child(3) { animation-delay:.26s; }
.mr-stats dt { color:var(--muted); font-size:.72rem; font-weight:600; }
.mr-stats dd { color:var(--navy); font-size:1.15rem; font-weight:700; }

.mr-tabs { position:relative; display:grid; grid-template-columns:repeat(3, minmax(0, 1fr)); padding:6px; border:1px solid var(--line); border-radius:14px; background:#fff; }
.mr-slider { position:absolute; top:6px; bottom:6px; left:6px; width:calc((100% - 12px) / 3); border-radius:10px; background:var(--blue); box-shadow:0 6px 14px #0b72e740; transform:translateX(calc(var(--tab) * 100%)); transition:transform .4s cubic-bezier(.3,1.3,.5,1); }
.vp .mr-tabs button { position:relative; display:flex; align-items:center; justify-content:center; gap:8px; min-width:0; padding:9px 6px; border:0; border-radius:10px; background:none; color:var(--navy); font-size:.82rem; font-weight:600; transition:color .25s, background .2s; }
.vp .mr-tabs button:hover { background:#0b72e70f; }
.vp .mr-tabs button[aria-selected="true"] { background:none; color:#fff; }
.vp .mr-tabs svg { width:17px; height:17px; }

.mr-panel { display:grid; gap:14px; min-width:0; animation:mr-up .35s ease backwards; }

.mr-empty { display:flex; flex-direction:column; align-items:center; gap:8px; padding:12px 0 4px; text-align:center; }
.mr-empty p { max-width:380px; text-wrap:balance; color:var(--muted); font-size:.82rem; }
.mr-empty .vp-btn { margin-top:8px; }
.mr-empty-art { position:relative; width:76px; height:76px; display:grid; place-items:center; margin:6px 0 8px; border-radius:50%; background:var(--soft); color:var(--blue); animation:mr-float 3s ease-in-out infinite; }
.mr-empty-art::after { content:""; position:absolute; inset:-7px; border:2px dashed #a9cdf6; border-radius:50%; animation:mr-turn 18s linear infinite; }
.vp .mr-empty-art svg { width:34px; height:34px; }

.vp .mr ol.mr-steps { display:grid; grid-template-columns:repeat(3, minmax(0, 1fr)); gap:10px; width:100%; margin-top:10px; }
.mr-steps li { display:flex; flex-direction:column; align-items:center; gap:4px; padding:14px 10px; border:1px solid var(--line); border-radius:12px; transition:transform .2s, border-color .2s, box-shadow .2s; animation:mr-up .4s ease backwards; animation-delay:calc(var(--i) * 120ms + 120ms); }
.mr-steps li:hover { transform:translateY(-4px); border-color:#a9cdf6; box-shadow:0 10px 22px #0b72e71a; }
.mr-steps li > span { width:38px; height:38px; display:grid; place-items:center; border-radius:50%; background:#fff2cc; color:#7a5200; }
.mr-steps strong { color:var(--navy); font-size:.8rem; line-height:1.35; }
.mr-steps small { color:var(--muted); font-size:.72rem; line-height:1.45; }

.mr-title-row { display:flex; flex-wrap:wrap; align-items:baseline; justify-content:space-between; gap:4px 12px; margin-bottom:14px; }
.vp .mr ul.mr-vitals { display:grid; grid-template-columns:repeat(3, minmax(0, 1fr)); gap:10px; }
.mr-vitals li { display:flex; flex-direction:column; padding:14px; border:1px solid var(--line); border-radius:12px; transition:transform .2s, border-color .2s, box-shadow .2s; animation:mr-pop .4s ease backwards; animation-delay:calc(var(--i) * 70ms); }
.mr-vitals li:hover { transform:translateY(-4px); border-color:#a9cdf6; box-shadow:0 10px 22px #0b72e71a; }
.mr-vitals li > span { width:34px; height:34px; display:grid; place-items:center; margin-bottom:8px; border-radius:10px; background:var(--soft); color:var(--blue); }
.mr-vitals li:hover > span { background:var(--blue); color:#fff; }
.mr-vitals small { color:var(--muted); font-size:.72rem; font-weight:600; }
.mr-vitals strong { color:var(--navy); font-size:1.35rem; line-height:1.4; overflow-wrap:anywhere; }
.mr-vitals em { color:var(--muted); font-size:.7rem; font-style:normal; }
.mr-vitals li.none { border-style:dashed; }
.mr-vitals li.none strong { color:#8a95a5; }
.vp .mr .mr-line { display:block; width:100%; height:40px; margin-top:10px; stroke:#f2a900; stroke-width:2.5; }
.mr-line path { vector-effect:non-scaling-stroke; animation:mr-beat 3.5s linear infinite; }

.mr-timeline { display:grid; gap:10px; }
.mr-visit { position:relative; margin-left:22px !important; border:1px solid var(--line); border-radius:12px; transition:border-color .2s, box-shadow .2s; animation:mr-up .35s ease backwards; animation-delay:calc(var(--i) * 80ms); }
.mr-visit::before { content:""; position:absolute; top:22px; left:-22px; width:12px; height:12px; border:3px solid var(--blue); border-radius:50%; background:#fff; }
.mr-visit:not(:last-child)::after { content:""; position:absolute; top:38px; bottom:-30px; left:-17px; width:2px; background:#cfe0f5; }
.mr-visit.open { border-color:#a9cdf6; box-shadow:0 10px 24px #0b72e714; }
.mr-visit.open::before { background:#ffc933; border-color:#ffc933; }
.vp .mr-visit > button { display:flex; align-items:center; justify-content:space-between; gap:12px; width:100%; padding:12px 16px; border:0; border-radius:12px; background:none; text-align:left; }
.vp .mr-visit > button:hover { background:var(--soft); }
.mr-visit > button span { display:flex; flex-direction:column; min-width:0; }
.mr-visit strong { color:var(--navy); }
.mr-visit small { color:var(--muted); font-size:.74rem; }
.mr-visit > button > svg { transition:transform .3s; }
.mr-visit.open > button > svg { transform:rotate(180deg); }
.mr-more { display:grid; grid-template-rows:0fr; visibility:hidden; transition:grid-template-rows .35s ease, visibility .35s; }
.mr-visit.open .mr-more { grid-template-rows:1fr; visibility:visible; }
.mr-more > div { min-height:0; overflow:hidden; }
.vp .mr .mr-more dl { display:grid; grid-template-columns:repeat(auto-fit, minmax(200px, 1fr)); gap:10px; padding:4px 16px 12px; }
.mr-more dl div { min-width:0; padding:8px 12px; border-radius:10px; background:#f3f7fc; overflow-wrap:anywhere; }
.mr-more dt { color:var(--muted); font-size:.72rem; font-weight:600; }
.mr-more dd { color:var(--navy); font-size:.82rem; font-weight:600; }
.vp .mr .mr-more dd ul { padding-left:16px; list-style:disc; }
.vp .mr .mr-warning { margin:0 16px 12px; padding:10px 12px; border:1px solid #efb2a8; border-radius:10px; background:#fff3f1; color:#8a2a1f; font-size:.8rem; }
.vp .mr .mr-contact { padding:0 16px 14px; color:var(--muted); font-size:.74rem; }

.mr-list { display:grid; gap:8px; }
.mr-list li { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:10px 14px; border:1px solid var(--line); border-radius:12px; transition:transform .2s, border-color .2s; animation:mr-up .35s ease backwards; animation-delay:calc(var(--i) * 70ms); }
.mr-list li:hover { transform:translateX(4px); border-color:#a9cdf6; }
.mr-list span { display:flex; flex-direction:column; min-width:0; overflow-wrap:anywhere; }
.mr-list strong { color:var(--navy); }
.mr-list small { color:var(--muted); font-size:.74rem; }
.mr-list b { min-width:0; color:var(--blue-text); text-align:right; overflow-wrap:anywhere; }
.mr-list a { display:inline-flex; flex:none; align-items:center; gap:6px; color:var(--blue-text); font-size:.82rem; font-weight:600; text-decoration:none; }
.vp .mr-list a svg { width:16px; height:16px; }

.mr-kinds { display:flex; flex-wrap:wrap; justify-content:center; gap:8px; margin-top:6px; }
.mr-kinds span { padding:4px 14px; border:1px solid #edcb75; border-radius:30px; background:#fffaeb; color:#7a5200; font-size:.76rem; font-weight:600; }

@keyframes mr-in { from { opacity:0; transform:translateX(36px); } }
@keyframes mr-up { from { opacity:0; transform:translateY(14px); } }
@keyframes mr-pop { from { opacity:0; transform:scale(.8); } 70% { transform:scale(1.04); } }
@keyframes mr-float { 50% { transform:translateY(-8px); } }
@keyframes mr-turn { to { transform:rotate(360deg); } }
@keyframes mr-beat { 0% { stroke-dasharray:1; stroke-dashoffset:1; } 70%, 85% { stroke-dasharray:1; stroke-dashoffset:0; } 100% { stroke-dasharray:1; stroke-dashoffset:-1; } }

@media (max-width:620px) {
  .mr-card { padding:16px; }
  .mr-stats { gap:6px; }
  .mr-stats div { padding:8px 10px; }
  .mr-stats dd { font-size:.95rem; }
  .vp .mr-tabs button { flex-direction:column; gap:3px; font-size:.72rem; }
  .vp .mr ol.mr-steps { grid-template-columns:minmax(0, 1fr); }
  .vp .mr ul.mr-vitals { grid-template-columns:repeat(2, minmax(0, 1fr)); }
}
`;