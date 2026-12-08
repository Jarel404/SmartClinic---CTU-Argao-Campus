import { runAction } from "./ActionStatus";
import { useState } from "react";
import { BookingModal, BookingsPanel, TodayBookingsCard } from "./BookingsPanel";
import { useBookings } from "./bookingsApi";
import { confirmAction } from "./ConfirmDialog";
import { AnnouncementsPanel } from "./AnnouncementViews";
import { ExamSchedulePanel } from "./ExamScheduleViews";
import { DoctorSchedulePanel } from "./DoctorScheduleViews";
import { IssuedClearancesPanel } from "./ClearanceViews";
import { IssuedDocumentsPanel } from "./DocumentRequestViews";
import {
  ActivityCard, FormEnd, Hero, HoursCard, MiniList, PATIENT_TYPES, PatientHeader, QuickActions, QueueView,
  StaffShell, StatCards, SuccessBody, toMinutes, useModal, useStaffTools,
} from "./StaffShared";

/* Secretary: front desk. Registers and edits patients, manages bookings and
   hours, and sends patients to the nurse. Cannot read clinical notes. */

const TABS = [
  { key: "dashboard", label: "Overview", icon: "home" },
  { key: "bookings", label: "Bookings", icon: "document" },
  { key: "queue", label: "Queue", icon: "queue" },
  { key: "exam", label: "Exams", icon: "calendar" },
  { key: "doctor", label: "Doctor", icon: "steth" },
  { key: "documents", label: "Documents", icon: "file" },
  { key: "announcements", label: "Notices", icon: "megaphone" },
];

export default function SecretaryDashboard({ currentUser, onLogout, accessToken }) {
  const { data, notify, moveTo, toast, hours, queue , saveSchedule: saveHours} = useStaffTools(accessToken);
  const { modal, success, formError, setSuccess, setFormError, open, close } = useModal();
  const [view, setView] = useState("dashboard");
  const [filter, setFilter] = useState("All");
  const bookingData = useBookings(accessToken);

  const { patients, schedule } = data;
  // Bookings that already have a visit in today's queue.
  const checkedIn = new Set(patients.map((p) => p.appointmentReference).filter(Boolean));
  const count = (...stages) => patients.filter((p) => stages.includes(p.assigned));
  const waiting = count("Check-In");
  const doctors = data.staff.filter((m) => m.role === "Doctor" && m.status !== 2);
  const goTo = (next, nextFilter = "All") => {
    setView(next);
    setFilter(nextFilter);
    window.scrollTo(0, 0);
  };

  // The secretary's only step in the patient's path.
  const actionFor = (patient) =>
    patient.assigned === "Check-In" ? { label: "Send to nurse", onClick: () => moveTo(patient, "With Nurse") } : null;

  // Only for someone who has not been seen yet. The visit is hidden, not erased from the record.
  const removePatient = async (patient) => {
    const yes = await confirmAction({
      title: "Remove from the queue?",
      message: `${patient.name} will be taken off today's queue. Use this for a mistake or someone who left before being seen.`,
      confirmLabel: "Yes, remove", cancelLabel: "Keep", tone: "danger",
    });
    if (!yes) return;
    try {
      await runAction({ pending: "Removing from the queue...", success: "Removed from the queue" }, () => queue.actions.removeVisit(patient.visitId));
    } catch (error) {
      return notify(error.message);
    }
    close();
    notify(`${patient.name} was removed from the queue`);
  };

  const savePatient = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = form.get("name").trim();
    if (!name) return setFormError("Enter the patient's full name.");
    const editing = modal.data;
    const time = form.get("time");

    const yes = await confirmAction(editing
      ? { title: "Save changes?", message: `${name}'s details will be updated.`, confirmLabel: "Yes, save" }
      : { title: "Add to the queue?", message: `${name} will be added to today's queue.`, confirmLabel: "Yes, add patient" });
    if (!yes) return;
    try {
      if (editing) {
        await runAction({ pending: "Saving changes...", success: "Details updated" }, () => queue.actions.editVisit(editing.visitId, {
          name, type: form.get("type"), phone: form.get("phone").trim(), reason: form.get("reason").trim(),
          ...(time ? { time } : {}),
        }));
        setSuccess(`${name}'s details were updated.`);
      } else {
        await runAction({ pending: "Adding to the queue...", success: "Patient added" }, () => queue.actions.addVisit({
          name, type: form.get("type"), idNumber: form.get("id").trim(), phone: form.get("phone").trim(),
          reason: form.get("reason").trim(), time, stage: form.get("assign"),
        }));
        setSuccess(`${name} was added to the queue.`);
      }
    } catch (error) {
      return setFormError(error.message);
    }
    notify(editing ? `${name}'s details were updated` : `${name} was added to the queue`);
  };

  // An online booking is checked in with the patient's ID number, so their
  // results can be linked to their account and the booking is marked checked in.
  const submitCheckIn = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const booking = modal.data;
    const yes = await confirmAction({
      title: "Check in this patient?",
      message: `${booking.name} will be checked in and added to the queue.`,
      confirmLabel: "Yes, check in",
    });
    if (!yes) return;
    try {
      await runAction({ pending: "Checking in...", success: "Patient checked in" }, () => queue.actions.checkInBooking({
        reference: booking.reference, idNumber: form.get("id").trim(), type: form.get("type") || null,
      }));
    } catch (error) {
      return setFormError(error.message);
    }
    bookingData.reload();
    setSuccess(`${booking.name} was checked in.`);
    notify(`${booking.name} checked in from an online booking`);
  };

  const bookingChanged = (text) => {
    bookingData.reload();
    setSuccess(text);
    notify(text);
  };

  const saveSchedule = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const next = schedule.map((s, i) => ({ ...s, open: form.get(`open${i}`), close: form.get(`close${i}`) }));
    const bad = next.find((s) => !s.open || !s.close || toMinutes(s.close) <= toMinutes(s.open));
    if (bad) return setFormError(`${bad.label}: closing time must be later than opening time.`);
    const yes = await confirmAction({
      title: "Change the clinic hours?",
      message: "Patients will see the new hours, and the booking page will follow them right away.",
      confirmLabel: "Yes, save hours",
    });
    if (!yes) return;
    try {
      await runAction({ pending: "Saving the clinic hours...", success: "Hours saved" }, () => saveHours(next));
    } catch (error) {
      return setFormError(error.message);
    }
    setSuccess("Clinic schedule was updated.");
    notify("Clinic schedule was updated");
  };

  const modalBody = () => {
    if (!modal) return null;
    if (success) return <SuccessBody text={success} onDone={close} />;

    if (modal.type === "patient") {
      const editing = modal.data;
      return (
        <>
          <p className="ad-kicker">{editing ? "Edit patient record" : "Patient registration"}</p>
          <h2>{editing ? "Edit details" : "Add patient"}</h2>
          <form className="ad-form" onSubmit={savePatient} noValidate>
            <label className="wide">Full name<input name="name" defaultValue={editing?.name} placeholder="Enter full name" autoFocus /></label>
            <label>Patient type
              <select name="type" defaultValue={editing?.type}>{PATIENT_TYPES.map((type) => <option key={type}>{type}</option>)}</select>
            </label>
            <label>ID number<input name="id" defaultValue={editing?.idNumber} disabled={Boolean(editing)} placeholder="Enter ID number" /></label>
            <label>Contact number<input name="phone" type="tel" defaultValue={editing?.phone} placeholder="Enter contact number" /></label>
            {!editing && (
              <label>Send to
                <select name="assign">
                  <option value="Check-In">Check-in queue</option>
                  <option value="With Nurse">Nurse</option>
                </select>
              </label>
            )}
            <label>Appointment time (optional)<input name="time" type="time" /></label>
            <label>Reason for visit<input name="reason" defaultValue={editing?.reason} placeholder="Enter reason for visit" /></label>
            <FormEnd error={formError} onCancel={close} saveLabel="Save" />
          </form>
        </>
      );
    }

    if (modal.type === "checkin") {
      const booking = modal.data;
      return (
        <>
          <p className="ad-kicker">Online booking {booking.reference}</p>
          <h2>Check in {booking.name}</h2>
          <form className="ad-form" onSubmit={submitCheckIn} noValidate>
            <label>ID number (optional)<input name="id" defaultValue={booking.idNumber} placeholder="Student or employee ID" autoFocus /></label>
            <label>Patient type
              <select name="type" defaultValue="">
                <option value="">Not sure</option>
                {PATIENT_TYPES.map((type) => <option key={type}>{type}</option>)}
              </select>
            </label>
            <p className="ad-muted wide">With an ID number, this visit's results show up in the patient's own account.</p>
            <FormEnd error={formError} onCancel={close} saveLabel="Check in" />
          </form>
        </>
      );
    }

    if (modal.type === "booking") {
      return (
        <BookingModal key={modal.data.reference} booking={modal.data} token={accessToken} checkedIn={checkedIn}
          onCheckIn={(booking) => open("checkin", booking)} onChanged={bookingChanged} />
      );
    }

    if (modal.type === "schedule") {
      return (
        <>
          <p className="ad-kicker">Clinic operations</p><h2>Manage schedule</h2>
          <form className="ad-form" onSubmit={saveSchedule} noValidate>
            {schedule.map((s, i) => (
              <fieldset key={s.label} className="wide">
                <legend>{s.label}</legend>
                <label>Opens<input type="time" name={`open${i}`} defaultValue={s.open} /></label>
                <label>Closes<input type="time" name={`close${i}`} defaultValue={s.close} /></label>
              </fieldset>
            ))}
            <FormEnd error={formError} onCancel={close} saveLabel="Save" />
          </form>
        </>
      );
    }

    const patient = patients.find((p) => p.id === modal.data.id) || modal.data;
    const action = actionFor(patient);
    return (
      <>
        <PatientHeader patient={patient} />
        <dl className="ad-details">
          <div><dt>Patient type</dt><dd>{patient.type}</dd></div>
          <div><dt>Visit time</dt><dd>{patient.time}</dd></div>
          <div><dt>Contact number</dt><dd>{patient.phone || "Not provided"}</dd></div>
          <div><dt>Reason for visit</dt><dd>{patient.reason || "Not provided"}</dd></div>
        </dl>
        <div className="ad-form-actions">
          <button type="button" onClick={() => open("patient", patient)}>Edit details</button>
          <button type="button" className="save" disabled={!action} onClick={() => { action.onClick(); close(); }}>
            {action ? `${action.label} →` : "With the clinic team"}
          </button>
          {patient.assigned === "Check-In" && (
            <button type="button" className="danger" onClick={() => removePatient(patient)}>Remove from queue</button>
          )}
        </div>
      </>
    );
  };

  const modalNames = { checkin: "Check in a booking", booking: "Online booking details", patient: "Patient details form", schedule: "Manage schedule", patientInfo: "Patient details" };
  const addButton = <button type="button" className="ad-btn" onClick={() => open("patient")}>+ Add patient</button>;
  const next = waiting[0];

  return (
    <StaffShell user={currentUser} roleLabel="Secretary" tabs={TABS} view={view} onView={goTo} onLogout={onLogout}
      modal={modalBody()} modalLabel={modal ? modalNames[modal.type] : ""} onCloseModal={close} toast={toast} notice={queue.error}>

      {view === "dashboard" && (
        <div className="ad-view" key="dashboard">
          <Hero hours={hours} name={currentUser?.name && !/^[\d\s-]*$/.test(currentUser.name) ? currentUser.name : "Secretary"}
            text={next ? `Next in line: ${next.name}` : patients.length ? "Nobody is waiting at check-in." : "No patients yet. Add your first walk-in to start the queue."}
            button={next
              ? { label: "Send to nurse →", onClick: () => moveTo(next, "With Nurse") }
              : { label: "+ Add patient", onClick: () => open("patient") }} />

          <StatCards items={[
            { label: "Today", icon: "calendar", tone: "nurse", value: patients.length, faces: patients, empty: "No visits yet", onClick: () => goTo("queue") },
            { label: "Pending", icon: "queue", tone: "wait", value: waiting.length, faces: waiting, empty: "Nobody waiting", onClick: () => goTo("queue", "Check-In") },
            { label: "Confirmed", icon: "heart", tone: "doc", value: count("With Nurse", "With Doctor").length, faces: count("With Nurse", "With Doctor"), empty: "None in progress", onClick: () => goTo("queue", "With Nurse") },
            { label: "Completed", icon: "check", tone: "done", value: count("Done").length, faces: count("Done"), empty: "None yet", onClick: () => goTo("queue", "Done") },
          ]} />

          <div className="ad-grid">
            <section className="ad-card" style={{ "--i": 1 }}>
              <div className="ad-card-head">
                <h2>Waiting at check-in</h2>
                <button type="button" className="ad-link" onClick={() => open("patient")}>+ Add patient</button>
              </div>
              <MiniList patients={waiting} onOpen={(p) => open("patientInfo", p)} actionFor={actionFor} stackLabel="waiting at check-in"
                empty="Nobody is waiting. New walk-ins will appear here." />
            </section>

            <TodayBookingsCard index={2} {...bookingData} token={accessToken} checkedIn={checkedIn}
              onOpen={(booking) => open("booking", booking)} onCheckIn={(booking) => open("checkin", booking)} onViewAll={() => goTo("bookings")} />

            <QuickActions actions={[
              { label: "Add patient", hint: "Register a walk-in", icon: "patient", onClick: () => open("patient") },
              { label: "Check-in queue", hint: "See who is waiting", icon: "queue", onClick: () => goTo("queue", "Check-In") },
              { label: "Online bookings", hint: "See who booked", icon: "calendar", onClick: () => goTo("bookings") },
              { label: "Manage schedule", hint: "Set clinic hours", icon: "calendar", onClick: () => open("schedule") },
            ]} />

            <section className="ad-card" style={{ "--i": 3 }}>
              <h2>Doctors on duty</h2>
              {doctors.length === 0 ? (
                <p className="ad-muted">No doctors are on duty. The admin adds doctors and sets their status.</p>
              ) : (
                <ul className="ad-team">
                  {doctors.map((d) => (
                    <li key={d.key} className="ad-person">
                      <span className="ad-avatar soft">{d.name.charAt(0).toUpperCase()}</span>
                      <div><strong>{d.name}</strong><small>{d.status === 1 ? "With patient" : "Available"}</small></div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <HoursCard hours={hours} onEdit={() => open("schedule")} index={4} />
            <ActivityCard activity={data.activity} index={5} />
          </div>
        </div>
      )}

      {view === "bookings" && (
        <BookingsPanel {...bookingData} token={accessToken} onReload={bookingData.reload} checkedIn={checkedIn}
          onOpen={(booking) => open("booking", booking)} onCheckIn={(booking) => open("checkin", booking)} />
      )}

      {view === "exam" && <ExamSchedulePanel token={accessToken} />}
      {view === "doctor" && <DoctorSchedulePanel token={accessToken} />}

      {view === "announcements" && <AnnouncementsPanel token={accessToken} />}

      {view === "documents" && (
        <>
          <IssuedDocumentsPanel token={accessToken} />
          <IssuedClearancesPanel token={accessToken} />
        </>
      )}

      {view === "queue" && (
        <QueueView patients={patients} filter={filter} onFilter={setFilter} button={addButton}
          onOpen={(patient) => open("patientInfo", patient)} actionFor={actionFor}
          emptyText="The queue is empty." emptyAction="+ Add patient" onEmptyAction={() => open("patient")} />
      )}
    </StaffShell>
  );
}