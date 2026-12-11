import { useEffect, useRef, useState } from "react";
import { useApi, sendJson } from "./clinicApi";

// The signed-in person's token, kept by App.jsx for the whole browser tab.
const readToken = () => {
  try { return sessionStorage.getItem("smartclinic.session") || ""; } catch { return ""; }
};

const ago = (iso) => {
  const seconds = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`;
  return new Date(iso).toLocaleDateString("en-PH", { month: "short", day: "numeric" });
};

// The newest notification the person has seen. Opening the bell counts everything in it as seen,
// so the red number goes away even though the notifications stay unread until they are tapped.
const SEEN_KEY = "smartclinic.bell.seen";
const readSeen = (token) => {
  try { const saved = JSON.parse(sessionStorage.getItem(SEEN_KEY) || "{}"); return saved.token === token ? Number(saved.id) || 0 : 0; } catch { return 0; }
};
const writeSeen = (token, id) => {
  try { sessionStorage.setItem(SEEN_KEY, JSON.stringify({ token, id })); } catch { /* the number just returns after a reload */ }
};

// onOpenItem(item) is called when a notification is tapped, so the page can take the person there.
export default function NotificationBell({ onOpenItem }) {
  const token = readToken();
  const { data, reload } = useApi(token, "notifications", { every: 30000, enabled: Boolean(token) });
  const [open, setOpen] = useState(false);
  const [seenId, setSeenId] = useState(() => readSeen(token));
  const box = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const away = (event) => { if (box.current && !box.current.contains(event.target)) setOpen(false); };
    const esc = (event) => event.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open]);

  if (!token) return null;
  const items = data?.notifications ?? [];
  const unread = items.filter((item) => !item.read && item.id > seenId).length;
  const newestId = items.reduce((top, item) => Math.max(top, item.id), 0);

  const toggle = () => {
    if (!open && newestId > seenId) { setSeenId(newestId); writeSeen(token, newestId); }
    setOpen((v) => !v);
  };
  const readOne = async (item) => {
    setOpen(false);
    onOpenItem?.(item);
    if (item.read) return;
    try { await sendJson(token, `notifications/${item.id}/read`, "POST"); reload(); } catch { /* the next refresh shows the truth */ }
  };
  const readAll = async () => {
    try { await sendJson(token, "notifications/read-all", "POST"); reload(); } catch { /* ignore */ }
  };

  return (
    <div className="nb" ref={box}>
      <style>{css}</style>
      <button type="button" className="nb-btn" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        aria-expanded={open} onClick={toggle}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10.3 20a1.9 1.9 0 0 0 3.4 0" /></svg>
        {unread > 0 && <b>{unread > 9 ? "9+" : unread}</b>}
      </button>
      {open && (
        <div className="nb-panel" role="dialog" aria-label="Notifications">
          <div className="nb-head">
            <strong>Notifications</strong>
            {items.some((item) => !item.read) && <button type="button" onClick={readAll}>Mark all as read</button>}
          </div>
          {items.length === 0 ? <p className="nb-empty">You're all caught up.</p> : (
            <ul>
              {items.map((item) => (
                <li key={item.id} className={item.read ? "" : "new"}>
                  <button type="button" onClick={() => readOne(item)}>
                    <span>{item.message}</span>
                    <small>{ago(item.createdAt)}</small>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

const css = `
.nb { position:relative; display:inline-flex; align-items:center; }
.nb-btn { position:relative; width:44px; height:44px; display:grid; place-items:center; border:1px solid #d9dee8; border-radius:50%; background:#fff; color:#27334d; cursor:pointer; padding:0; }
.nb-btn:hover { background:#f2f5fb; }
.nb-btn svg { width:21px; height:21px; fill:none; stroke:currentColor; stroke-width:1.8; stroke-linecap:round; stroke-linejoin:round; }
.nb-btn b { position:absolute; top:-3px; right:-3px; min-width:19px; height:19px; padding:0 5px; border-radius:10px; background:#d93025; color:#fff; font-size:.68rem; line-height:19px; text-align:center; font-weight:700; }
.nb-panel { position:absolute; top:calc(100% + 8px); right:0; z-index:60; width:min(360px, 92vw); max-height:min(70vh, 460px); overflow:auto; background:#fff; border:1px solid #d9dee8; border-radius:12px; box-shadow:0 14px 34px rgba(16,28,54,.18); text-align:left; white-space:normal; }
.nb-head { display:flex; align-items:center; justify-content:space-between; gap:10px; padding:12px 14px; border-bottom:1px solid #eceff5; position:sticky; top:0; background:#fff; }
.nb-head strong { font-size:.92rem; color:#14213d; }
.nb-head button { border:0; background:none; color:#1a56c4; font-size:.8rem; font-weight:600; cursor:pointer; padding:8px 0; }
.nb-panel ul { list-style:none; margin:0; padding:0; }
.nb-panel li button { display:flex; flex-direction:column; gap:3px; width:100%; text-align:left; padding:12px 14px 12px 22px; border:0; border-bottom:1px solid #f1f3f8; background:#fff; cursor:pointer; position:relative; font:inherit; }
.nb-panel li button:hover { background:#f6f8fc; }
.nb-panel li.new button { background:#f2f7ff; }
.nb-panel li.new button::before { content:""; position:absolute; left:9px; top:19px; width:7px; height:7px; border-radius:50%; background:#1a56c4; }
.nb-panel li span { font-size:.86rem; color:#1d2840; line-height:1.4; }
.nb-panel li small { font-size:.74rem; color:#6b7691; }
.nb-empty { margin:0; padding:26px 14px; text-align:center; color:#6b7691; font-size:.86rem; }
@media (max-width:640px) { .nb-panel { position:fixed; left:4vw; right:4vw; top:64px; width:auto; } }
`;
