import { runAction } from "./ActionStatus";
import { useEffect, useState } from "react";
import { confirmAction } from "./ConfirmDialog";
import { Empty } from "./StaffShared";
import { sendJson, useApi } from "./clinicApi";

/* Physical examination schedule.
   ExamSchedulePanel: secretary and admin post, move and remove the date for each course.
   ExamScheduleCard: students (and visitors) read the posted dates. */

// Courses from the clinic's pre-enrolment post. Staff can also type any other course.
const EXAM_COURSES = [
  "BEEd 1", "BTLEd 1", "BSEd-Math 1", "BSEd-English 1", "BS-Agriculture 1", "BS-Forestry 1",
  "BS-Environmental Science 1", "BS-Hospitality Management 1", "BS-Tourism Management 1",
  "BA-English Language 1", "BA-Literature 1", "BS-Psychology 1", "BS-Information Technology 1",
  "BS-Industrial Engineering 1", "BIT-Automotive Tech 1", "BIT-Computer Tech 1",
  "BIT-Garments Tech 1", "BIT-Drafting Tech 1", "BIT-Electronics Tech 1",
];

const manilaToday = () => new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
const longDate = (date) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", {
    weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
  });

const css = `
.es-form { display:grid; grid-template-columns:200px minmax(0,1fr) minmax(0,1fr) auto; gap:10px; align-items:end; margin:14px 0 6px; }
.es-form label { display:grid; gap:4px; font-size:.76rem; font-weight:600; color:var(--navy, #12315c); }
.es-form input { width:100%; min-width:0; height:42px; padding:0 12px; border:1.5px solid #c7d6ea; border-radius:8px; font:400 .86rem 'Poppins', system-ui, sans-serif; }
.es-form input[type="date"] { padding:0 10px 0 14px; }
.es-form input:focus { outline:none; border-color:#0b72e7; box-shadow:0 0 0 3px #0b72e733; }
.es-form .ad-btn { height:42px; }
.es-table { width:100%; border-collapse:collapse; font-size:.84rem; margin-top:10px; }
.es-table th { text-align:left; padding:8px 10px; color:var(--muted, #5b6b80); font-size:.72rem; font-weight:600; text-transform:uppercase; letter-spacing:.04em; border-bottom:1px solid var(--line, #dbe5f2); }
.es-table td { padding:10px; border-bottom:1px solid var(--line, #dbe5f2); color:var(--navy, #12315c); vertical-align:middle; }
.es-table tr.past td { opacity:.55; }
.es-table .es-actions { display:flex; gap:12px; justify-content:flex-end; white-space:nowrap; }
.es-wrap { overflow-x:auto; }
.es-msg { margin:8px 0 0; font-size:.82rem; font-weight:600; }
.es-msg.ok { color:#14663a; } .es-msg.bad { color:#9b1c1c; }
@media (max-width: 1000px) { .es-form { grid-template-columns:200px minmax(0,1fr) minmax(0,1fr); } .es-form .ad-btn { grid-column:1 / -1; justify-self:start; min-width:120px; } }
@media (max-width: 760px) { .es-form { grid-template-columns:minmax(0,1fr); } .es-form .ad-btn { justify-self:stretch; } }
@media (max-width: 620px) {
  .es-table, .es-table tbody, .es-table tr, .es-table td { display:block; width:100%; }
  .es-table thead { display:none; }
  .es-table tr { margin:0 0 10px; padding:6px 12px; border:1px solid var(--line, #dbe5f2); border-radius:12px; background:#fff; }
  .es-table td { display:grid; grid-template-columns:72px minmax(0,1fr); gap:10px; align-items:start; padding:7px 0; border-bottom:1px solid #eef3fa; overflow-wrap:anywhere; }
  .es-table td[data-label]::before { content:attr(data-label); color:var(--muted, #5b6b80); font-size:.7rem; font-weight:600; text-transform:uppercase; letter-spacing:.04em; padding-top:2px; }
  .es-table td.es-act { display:block; border-bottom:0; padding-bottom:4px; }
  .es-table .es-actions { justify-content:flex-start; gap:18px; }
}

.es-card { margin:0 0 22px; padding:18px 20px; border:1px solid #cfe0f7; border-radius:16px; background:#f6faff; }
.es-card h4 { margin:0 0 8px; font-size:1rem; }
.es-only { display:inline-block; margin:0 0 10px; padding:5px 12px; border-radius:20px; background:#fff4d6; color:#7a5200; font-size:.8rem; font-weight:700; }
.es-list { margin:10px 0 0; padding:0; list-style:none; display:grid; gap:8px; }
.es-list li { display:grid; grid-template-columns:minmax(150px, 210px) minmax(0,1fr); gap:4px 14px; padding:10px 12px; border-radius:12px; background:#fff; border:1px solid #dbe7f6; }
.es-list li.past { opacity:.55; }
.es-list li.next { border-color:#0b72e7; box-shadow:0 0 0 2px #0b72e726; }
.es-list b { color:#12315c; font-size:.88rem; }
.es-list span { color:#33475f; font-size:.86rem; }
.es-list small { grid-column:2; color:#5b6b80; font-size:.78rem; }
.es-empty { margin:10px 0 0; padding:14px; border-radius:12px; background:#fff; border:1px dashed #b8cbe6; color:#33475f; font-size:.88rem; }
.es-tag { display:inline-block; margin-left:8px; padding:1px 8px; border-radius:20px; background:#0b72e7; color:#fff; font-size:.66rem; font-weight:700; vertical-align:middle; }
@media (max-width: 560px) { .es-list li { grid-template-columns:minmax(0,1fr); } .es-list small { grid-column:1; } }
`;

export function ExamSchedulePanel({ token }) {
  const { data, error, reload } = useApi(token, "exam-schedules");
  const [editing, setEditing] = useState(null);
  const [message, setMessage] = useState({ text: "", ok: true });
  const [busy, setBusy] = useState(false);
  const schedules = data?.schedules || [];
  const today = manilaToday();

  const submit = async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const body = {
      examDate: String(values.get("examDate") || ""),
      course: String(values.get("course") || "").trim(),
      note: String(values.get("note") || "").trim(),
    };
    if (!body.examDate || !body.course) {
      setMessage({ text: "Choose the date and the course.", ok: false });
      return;
    }
    const yes = await confirmAction(editing
      ? { title: "Save changes?", message: `${body.course} will be moved to ${longDate(body.examDate)}.`, confirmLabel: "Yes, save" }
      : { title: "Post this schedule?", message: `Students will see ${body.course} on ${longDate(body.examDate)} right away.`, confirmLabel: "Yes, post" });
    if (!yes) return;
    setBusy(true);
    try {
      if (editing) await runAction({ pending: "Saving the schedule...", success: "Schedule saved" }, () => sendJson(token, `exam-schedules/${editing.id}`, "PUT", body));
      else await runAction({ pending: "Posting the schedule...", success: "Schedule posted" }, () => sendJson(token, "exam-schedules", "POST", body));
      setMessage({ text: editing ? "Schedule updated." : "Schedule posted. Students can see it now.", ok: true });
      setEditing(null);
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
      title: "Remove this schedule?",
      message: `${item.course} on ${longDate(item.examDate)} will no longer be shown to students.`,
      confirmLabel: "Yes, remove",
      tone: "danger",
    });
    if (!yes) return;
    try {
      await runAction({ pending: "Removing the schedule...", success: "Schedule removed" }, () => sendJson(token, `exam-schedules/${item.id}`, "DELETE"));
      setMessage({ text: "Schedule removed.", ok: true });
      if (editing?.id === item.id) setEditing(null);
      reload();
    } catch (problem) {
      setMessage({ text: problem.message, ok: false });
    }
  };

  return (
    <section className="ad-view ad-card ad-panel" key="exam-schedule">
      <style>{css}</style>
      <div className="ad-heading">
        <div><p className="ad-kicker">Pre-enrolment</p><h1>Physical exam schedule</h1></div>
      </div>
      <p className="ad-muted">
        Post the date each course comes to submit the medical requirements. Students see this on their dashboard.
      </p>
      {error && <p className="ad-error" role="alert">{error}</p>}

      {/* The key resets the form when switching between adding and editing. */}
      <form className="es-form" onSubmit={submit} key={editing ? editing.id : "new"} noValidate>
        <label>Date<input name="examDate" type="date" defaultValue={editing?.examDate || ""} /></label>
        <label>Course
          <input name="course" list="es-courses" defaultValue={editing?.course || ""} placeholder="BS-Information Technology 1" maxLength={80} />
        </label>
        <label>Note (optional)
          <input name="note" defaultValue={editing?.note || ""} placeholder="Kahimsug Center, 8 AM to 4 PM" maxLength={200} />
        </label>
        <button type="submit" className="ad-btn" disabled={busy}>{editing ? "Save" : "+ Post"}</button>
        <datalist id="es-courses">{EXAM_COURSES.map((c) => <option key={c} value={c} />)}</datalist>
      </form>
      {editing && (
        <button type="button" className="ad-link" onClick={() => { setEditing(null); setMessage({ text: "", ok: true }); }}>
          Cancel editing
        </button>
      )}
      {message.text && <p className={`es-msg ${message.ok ? "ok" : "bad"}`} role="status">{message.text}</p>}

      {schedules.length === 0 ? (
        <Empty icon="calendar">No schedule posted yet. Add the first course above.</Empty>
      ) : (
        <div className="es-wrap">
          <table className="es-table">
            <thead><tr><th>Date</th><th>Course</th><th>Note</th><th /></tr></thead>
            <tbody>
              {schedules.map((item) => (
                <tr key={item.id} className={item.examDate < today ? "past" : ""}>
                  <td data-label="Date">{longDate(item.examDate)}</td>
                  <td data-label="Course"><strong>{item.course}</strong></td>
                  <td data-label="Note">{item.note || "-"}</td>
                  <td className="es-act"><span className="es-actions">
                    <button type="button" className="ad-link" onClick={() => { setEditing(item); setMessage({ text: "", ok: true }); }}>Edit</button>
                    <button type="button" className="ad-link" onClick={() => remove(item)}>Remove</button>
                  </span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

// Public card: readable without logging in, so it also works on the landing page.
export function ExamScheduleCard() {
  const [state, setState] = useState({ loading: true, failed: false, schedules: [] });

  useEffect(() => {
    let active = true;
    fetch("/api/exam-schedules")
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error("bad response"))))
      .then((data) => active && setState({ loading: false, failed: false, schedules: data.schedules || [] }))
      .catch(() => active && setState({ loading: false, failed: true, schedules: [] }));
    return () => { active = false; };
  }, []);

  const today = manilaToday();
  const nextId = state.schedules.find((item) => item.examDate >= today)?.id;

  return (
    <div className="es-card" id="exam-schedule">
      <style>{css}</style>
      <h4>Physical examination schedule</h4>
      <span className="es-only">For CTU incoming first year students (enrollees) only</span>
      {state.loading ? (
        <p className="es-empty">Loading the schedule...</p>
      ) : state.failed ? (
        <p className="es-empty">The schedule can't be loaded right now. Please try again later.</p>
      ) : state.schedules.length === 0 ? (
        <p className="es-empty">No schedule posted yet. Check again later or ask the clinic.</p>
      ) : (
        <ul className="es-list">
          {state.schedules.map((item) => (
            <li key={item.id} className={item.examDate < today ? "past" : item.id === nextId ? "next" : ""}>
              <b>{longDate(item.examDate)}{item.id === nextId && <span className="es-tag">Next</span>}</b>
              <span>{item.course}</span>
              {item.note && <small>{item.note}</small>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
