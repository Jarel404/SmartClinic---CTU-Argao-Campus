// Helpers and styles shared by the doctor-schedule screens.
export const longDate = (date) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", {
    weekday: "long", month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
  });
export const clock = (hhmm) => {
  const [h, m] = hhmm.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};
export const span = (item) => `${clock(item.startTime)} to ${clock(item.endTime)}`;
export const daysAway = (date, today) => Math.round((new Date(`${date}T00:00:00Z`) - new Date(`${today}T00:00:00Z`)) / 86400000);
export const when = (n) => (n === 0 ? "Today" : n === 1 ? "Tomorrow" : `In ${n} days`);

export const css = `
.dsf { display:grid; grid-template-columns:minmax(150px,200px) minmax(120px,1fr) minmax(120px,1fr) minmax(0,2fr) auto; gap:10px; align-items:end; margin:14px 0 6px; }
.dsf label { display:grid; gap:4px; font-size:.76rem; font-weight:600; color:var(--navy, #12315c); }
.dsf input { width:100%; min-width:0; height:44px; padding:0 12px; border:1.5px solid #c7d6ea; border-radius:8px; font:400 16px 'Poppins', system-ui, sans-serif; background:#fff; color:#12315c; }
.dsf input:focus { outline:none; border-color:#0b72e7; box-shadow:0 0 0 3px #0b72e733; }
.dsf .ad-btn { height:44px; }
.dst { width:100%; border-collapse:collapse; font-size:.86rem; margin-top:10px; }
.dst th { text-align:left; padding:8px 10px; color:var(--muted, #5b6b80); font-size:.72rem; font-weight:600; text-transform:uppercase; letter-spacing:.04em; border-bottom:1px solid var(--line, #dbe5f2); }
.dst td { padding:10px; border-bottom:1px solid var(--line, #dbe5f2); color:var(--navy, #12315c); vertical-align:middle; }
.dst .dsa { display:flex; gap:14px; justify-content:flex-end; white-space:nowrap; }
.dst-wrap { overflow-x:auto; }
.dsm { margin:8px 0 0; font-size:.82rem; font-weight:600; } .dsm.ok { color:#14663a; } .dsm.bad { color:#9b1c1c; }
.dav { margin:0 0 22px; padding:18px 20px; border:1px solid #cfe0f7; border-radius:16px; background:#f6faff; color:#12315c; }
.dav h4 { margin:0 0 4px; font-size:1rem; }
.dav > p { margin:0 0 10px; font-size:.84rem; color:#33475f; line-height:1.5; }
.dav ul { list-style:none; margin:10px 0 0; padding:0; display:grid; gap:8px; }
.dav li { display:grid; grid-template-columns:minmax(0,1fr) auto; gap:2px 12px; align-items:center; padding:10px 12px; border-radius:12px; background:#fff; border:1px solid #dbe7f6; }
.dav li.next { border-color:#0b72e7; box-shadow:0 0 0 2px #0b72e726; }
.dav b { font-size:.88rem; } .dav span { font-size:.86rem; color:#33475f; } .dav small { grid-column:1 / -1; color:#5b6b80; font-size:.78rem; }
.dav .tag { justify-self:end; padding:2px 10px; border-radius:20px; background:#0b72e7; color:#fff; font-size:.68rem; font-weight:700; }
.dav .none { margin:10px 0 0; padding:14px; border-radius:12px; background:#fff; border:1px dashed #b8cbe6; color:#33475f; font-size:.88rem; }
@media (max-width:1000px) { .dsf { grid-template-columns:minmax(0,1fr) minmax(0,1fr); } .dsf label:first-child, .dsf label:nth-child(4) { grid-column:1 / -1; } .dsf .ad-btn { grid-column:1 / -1; } }
@media (max-width:560px) { .dav li { grid-template-columns:minmax(0,1fr); } .dav .tag { justify-self:start; } }
`;

// Readable without logging in.
