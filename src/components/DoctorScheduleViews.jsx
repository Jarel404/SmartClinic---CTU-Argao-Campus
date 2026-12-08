import { useState } from "react";
import { runAction } from "./ActionStatus";
import { confirmAction } from "./ConfirmDialog";
import { Empty } from "./StaffShared";
import { sendJson, useApi } from "./clinicApi";
import { css, longDate, span } from "./doctorSchedule";

/* When the clinic doctor is on campus.
   DoctorSchedulePanel: the secretary (and admin) post, change and remove the days.
   DoctorAvailabilityCard: patients, visitors and the doctor read the upcoming days. */


export function DoctorSchedulePanel({ token }) {
  const { data, error, reload } = useApi(token, "doctor-schedule");
  const [editing, setEditing] = useState(null);
  const [message, setMessage] = useState({ text: "", ok: true });
  const [busy, setBusy] = useState(false);
  const items = data?.schedules || [];
  const today = data?.today || "";

  const submit = async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const body = {
      date: String(values.get("date") || ""),
      startTime: String(values.get("startTime") || ""),
      endTime: String(values.get("endTime") || ""),
      note: String(values.get("note") || "").trim(),
    };
    if (!body.date || !body.startTime || !body.endTime) return setMessage({ text: "Choose the date and both times.", ok: false });
    if (body.endTime <= body.startTime) return setMessage({ text: "The end time must be after the start time.", ok: false });
    const yes = await confirmAction({
      title: editing ? "Save changes?" : "Post this schedule?",
      message: `The doctor will be on campus ${longDate(body.date)}, ${span(body)}. Patients see this right away and the doctor is notified.`,
      confirmLabel: editing ? "Yes, save" : "Yes, post",
    });
    if (!yes) return;
    setBusy(true);
    try {
      await runAction(
        { pending: "Saving the schedule...", success: editing ? "Schedule saved" : "Schedule posted" },
        () => (editing ? sendJson(token, `doctor-schedule/${editing.id}`, "PUT", body) : sendJson(token, "doctor-schedule", "POST", body)),
      );
      setMessage({ text: editing ? "Schedule updated." : "Schedule posted. Patients can see it now.", ok: true });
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
      title: "Remove this day?",
      message: `${longDate(item.date)} will no longer be shown to patients, and the doctor is told it was cancelled.`,
      confirmLabel: "Yes, remove", tone: "danger",
    });
    if (!yes) return;
    try {
      await runAction({ pending: "Removing...", success: "Schedule removed" }, () => sendJson(token, `doctor-schedule/${item.id}`, "DELETE"));
      setMessage({ text: "Schedule removed.", ok: true });
      if (editing?.id === item.id) setEditing(null);
      reload();
    } catch (problem) {
      setMessage({ text: problem.message, ok: false });
    }
  };

  return (
    <section className="ad-view ad-card ad-panel" key="doctor-schedule">
      <style>{css}</style>
      <div className="ad-heading">
        <div><p className="ad-kicker">Doctor on campus</p><h1>Doctor's schedule</h1></div>
      </div>
      <p className="ad-muted">
        The doctor comes only for important events and medical examinations. Post the days they are in the clinic so patients can plan their visit.
      </p>
      {error && <p className="ad-error" role="alert">{error}</p>}

      <form className="dsf" onSubmit={submit} key={editing ? editing.id : "new"} noValidate>
        <label>Date<input name="date" type="date" min={today} defaultValue={editing?.date || ""} /></label>
        <label>From<input name="startTime" type="time" defaultValue={editing?.startTime || "09:00"} /></label>
        <label>Until<input name="endTime" type="time" defaultValue={editing?.endTime || "15:00"} /></label>
        <label>Reason (optional)<input name="note" defaultValue={editing?.note || ""} placeholder="Physical examination day" maxLength={200} /></label>
        <button type="submit" className="ad-btn" disabled={busy}>{editing ? "Save" : "+ Post"}</button>
      </form>
      {editing && <button type="button" className="ad-link" onClick={() => { setEditing(null); setMessage({ text: "", ok: true }); }}>Cancel editing</button>}
      {message.text && <p className={`dsm ${message.ok ? "ok" : "bad"}`} role="status">{message.text}</p>}

      {items.length === 0 ? (
        <Empty icon="calendar">No upcoming doctor schedule. Post the next day the doctor will be on campus.</Empty>
      ) : (
        <div className="dst-wrap">
          <table className="dst">
            <thead><tr><th>Date</th><th>Hours</th><th>Reason</th><th /></tr></thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td><strong>{longDate(item.date)}</strong></td>
                  <td>{span(item)}</td>
                  <td>{item.note || "-"}</td>
                  <td><span className="dsa">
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

