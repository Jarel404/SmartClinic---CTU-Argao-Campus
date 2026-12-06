import { useEffect, useState } from "react";
import { runAction } from "./ActionStatus";
import { confirmAction } from "./ConfirmDialog";
import { Empty } from "./StaffShared";
import { sendJson, useApi } from "./clinicApi";

/* Announcements.
   AnnouncementsPanel: the secretary writes, edits and removes announcements.
   AnnouncementCard: everyone reads the current ones on the home page and patient dashboard. */

const manilaToday = () => new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
const day = (date) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const posted = (stamp) => {
  const when = new Date(/Z|[+-]\d\d:\d\d$/.test(stamp) ? stamp : `${stamp}Z`);
  return Number.isNaN(when.getTime())
    ? ""
    : when.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "Asia/Manila" });
};

const css = `
.an-form { display:grid; gap:12px; margin:14px 0 6px; max-width:720px; }
.an-form label { display:grid; gap:4px; font-size:.76rem; font-weight:600; color:var(--navy, #12315c); }
.an-form input, .an-form textarea { width:100%; min-width:0; padding:10px 12px; border:1.5px solid #c7d6ea; border-radius:8px; font:400 .86rem 'Poppins', system-ui, sans-serif; box-sizing:border-box; }
.an-form textarea { min-height:96px; resize:vertical; }
.an-form input:focus, .an-form textarea:focus { outline:none; border-color:#0b72e7; box-shadow:0 0 0 3px #0b72e733; }
.an-row { display:flex; gap:12px; align-items:end; flex-wrap:wrap; }
.an-row label { width:200px; }
.an-count { justify-self:end; font-weight:400; color:#5b6b80; }
.an-list { margin:16px 0 0; padding:0; list-style:none; display:grid; gap:10px; }
.an-list li { display:grid; gap:4px; padding:14px 16px; border:1px solid var(--line, #dbe5f2); border-radius:12px; background:#fff; }
.an-list li.expired { opacity:.6; }
.an-list h3 { margin:0; font-size:.98rem; color:var(--navy, #12315c); }
.an-list p { margin:0; font-size:.86rem; color:#33475f; white-space:pre-line; }
.an-meta { display:flex; gap:10px; flex-wrap:wrap; align-items:center; color:#5b6b80; font-size:.76rem; }
.an-tag { padding:1px 8px; border-radius:20px; background:#eef2f7; color:#5b6b80; font-size:.68rem; font-weight:700; }
.an-actions { display:flex; gap:14px; margin-top:4px; }
.an-msg { margin:8px 0 0; font-size:.82rem; font-weight:600; }
.an-msg.ok { color:#14663a; } .an-msg.bad { color:#9b1c1c; }

.an-card { display:flex; flex-direction:column; min-height:0; padding:20px 22px; border:1px solid #cfe0f7; border-radius:18px; background:#fff; }
.an-card h3 { display:flex; align-items:center; gap:8px; margin:0 0 10px; font-size:1.05rem; }
.an-card h3 svg { color:#0b72e7; }
.an-items { display:grid; gap:10px; margin:0; padding:0; list-style:none; max-height:210px; overflow-y:auto; }
.an-items li { padding:10px 12px; border-radius:12px; background:#f3f7fc; }
.an-items li:first-child { background:#eef6ff; box-shadow:inset 3px 0 0 #0b72e7; }
.an-items strong { display:block; color:#12315c; font-size:.92rem; }
.an-items p { margin:3px 0 0; color:#33475f; font-size:.86rem; line-height:1.45; white-space:pre-line; overflow-wrap:anywhere; }
.an-items small { display:block; margin-top:4px; color:#5b6b80; font-size:.72rem; }
.an-none { margin:auto 0; color:#55606e; font-size:.9rem; text-align:center; }
`;

export function AnnouncementsPanel({ token }) {
  const { data, error, reload } = useApi(token, "announcements/manage");
  const [editing, setEditing] = useState(null);
  const [message, setMessage] = useState({ text: "", ok: true });
  const [busy, setBusy] = useState(false);
  const [length, setLength] = useState(0);
  const items = data?.announcements || [];

  const submit = async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const body = {
      title: String(values.get("title") || "").trim(),
      message: String(values.get("message") || "").trim(),
      showUntil: String(values.get("showUntil") || ""),
    };
    if (!body.title || !body.message) {
      setMessage({ text: "Write a title and the announcement.", ok: false });
      return;
    }
    const yes = await confirmAction(editing
      ? { title: "Save changes?", message: "The announcement will be updated for everyone.", confirmLabel: "Yes, save" }
      : { title: "Post this announcement?", message: "Students and visitors will see it on the home page right away.", confirmLabel: "Yes, post" });
    if (!yes) return;
    setBusy(true);
    try {
      if (editing) await runAction({ pending: "Saving...", success: "Announcement saved" }, () => sendJson(token, `announcements/${editing.id}`, "PUT", body));
      else await runAction({ pending: "Posting...", success: "Announcement posted" }, () => sendJson(token, "announcements", "POST", body));
      setMessage({ text: editing ? "Announcement updated." : "Announcement posted. It is on the home page now.", ok: true });
      setEditing(null);
      setLength(0);
      form.reset();
      reload();
    } catch (problem) {
      setMessage({ text: problem.message, ok: false });
    } finally {
      setBusy(false);
    }
  };

  const remove = async (item) => {
    const yes = await confirmAction({
      title: "Remove this announcement?",
      message: `"${item.title}" will no longer be shown on the home page.`,
      confirmLabel: "Yes, remove", cancelLabel: "Keep it", tone: "danger",
    });
    if (!yes) return;
    try {
      await runAction({ pending: "Removing...", success: "Announcement removed" }, () => sendJson(token, `announcements/${item.id}`, "DELETE"));
      setMessage({ text: "Announcement removed.", ok: true });
      if (editing?.id === item.id) setEditing(null);
      reload();
    } catch (problem) {
      setMessage({ text: problem.message, ok: false });
    }
  };

  return (
    <section className="ad-view ad-card ad-panel" key="announcements">
      <style>{css}</style>
      <div className="ad-heading">
        <div><p className="ad-kicker">Home page</p><h1>Announcements</h1></div>
      </div>
      <p className="ad-muted">
        What you post here appears in the Announcements box on the home page and the patient dashboard.
        Add a last day if it should disappear by itself.
      </p>
      {error && <p className="ad-error" role="alert">{error}</p>}

      <form className="an-form" onSubmit={submit} key={editing ? editing.id : "new"} noValidate>
        <label>Title<input name="title" defaultValue={editing?.title || ""} maxLength={100} placeholder="Clinic closed on Friday" /></label>
        <label>Announcement
          <textarea name="message" defaultValue={editing?.message || ""} maxLength={600}
            onChange={(event) => setLength(event.target.value.length)}
            placeholder="The clinic will be closed for the staff seminar. For emergencies, go to the guard house." />
          <span className="an-count">{(length || editing?.message?.length || 0)} / 600</span>
        </label>
        <div className="an-row">
          <label>Show until (optional)
            <input name="showUntil" type="date" min={manilaToday()} defaultValue={editing?.showUntil || ""} />
          </label>
          <button type="submit" className="ad-btn" disabled={busy}>{editing ? "Save" : "+ Post"}</button>
          {editing && (
            <button type="button" className="ad-link" onClick={() => { setEditing(null); setLength(0); setMessage({ text: "", ok: true }); }}>
              Cancel editing
            </button>
          )}
        </div>
      </form>
      {message.text && <p className={`an-msg ${message.ok ? "ok" : "bad"}`} role="status">{message.text}</p>}

      {items.length === 0 ? (
        <Empty icon="document">No announcements yet. Post the first one above.</Empty>
      ) : (
        <ul className="an-list">
          {items.map((item) => (
            <li key={item.id} className={item.expired ? "expired" : ""}>
              <h3>{item.title}</h3>
              <p>{item.message}</p>
              <div className="an-meta">
                <span>Posted {posted(item.postedAt)}</span>
                <span>{item.showUntil ? `Shown until ${day(item.showUntil)}` : "Shown until removed"}</span>
                {item.expired && <span className="an-tag">Ended</span>}
              </div>
              <div className="an-actions">
                <button type="button" className="ad-link" onClick={() => { setEditing(item); setLength(item.message.length); setMessage({ text: "", ok: true }); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Edit</button>
                <button type="button" className="ad-link" onClick={() => remove(item)}>Remove</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// Readable without logging in, so it works on the landing page too.
export function AnnouncementCard() {
  const [state, setState] = useState({ loading: true, failed: false, items: [] });

  useEffect(() => {
    let active = true;
    fetch("/api/announcements")
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error("bad response"))))
      .then((data) => active && setState({ loading: false, failed: false, items: data.announcements || [] }))
      .catch(() => active && setState({ loading: false, failed: true, items: [] }));
    return () => { active = false; };
  }, []);

  return (
    <section className="an-card" aria-labelledby="an-title">
      <style>{css}</style>
      <h3 id="an-title">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 10v4h3l6 4V6L7 10zM16.5 9a4 4 0 0 1 0 6" />
        </svg>
        Announcements
      </h3>
      {state.loading ? (
        <p className="an-none">Loading...</p>
      ) : state.failed ? (
        <p className="an-none">Announcements can't be loaded right now.</p>
      ) : state.items.length === 0 ? (
        <p className="an-none">No announcements right now. Check back later.</p>
      ) : (
        <ul className="an-items">
          {state.items.map((item) => (
            <li key={item.id}>
              <strong>{item.title}</strong>
              <p>{item.message}</p>
              <small>Posted {posted(item.postedAt)}{item.showUntil ? ` · until ${day(item.showUntil)}` : ""}</small>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
