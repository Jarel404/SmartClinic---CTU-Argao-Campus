import { useState } from "react";
import { BookingModal, BookingsPanel, TodayBookingsCard } from "./BookingsPanel";
import { useBookings } from "./bookingsApi";
import {
  ActivityCard, FormEnd, Hero, HoursCard, MiniList, PATIENT_TYPES, PatientHeader, QuickActions, QueueView,
  StaffShell, StatCards, SuccessBody, toMinutes, to12Hour, useModal, useStaffTools,
} from "./StaffShared";

/* Secretary: front desk. Registers and edits patients, manages bookings and
   hours, and sends patients to the nurse. Cannot read clinical notes. */

const TABS = [
  { key: "dashboard", label: "Appointments", icon: "calendar" },
  { key: "bookings", label: "Bookings", icon: "document" },
  { key: "queue", label: "Queue", icon: "queue" },
];

export default function SecretaryDashboard({ currentUser, onLogout, accessToken }) {
  const { data, update, notify, moveTo, toast, hours } = useStaffTools("Secretary");
  const { modal, success, formError, setSuccess, setFormError, open, close } = useModal();
  const [view, setView] = useState("dashboard");
  const [filter, setFilter] = useState("All");
  const bookingData = useBookings(accessToken);

  const { patients, schedule } = data;
  // A booking's reference is used as the patient ID once it is checked in.
  const checkedIn = new Set(patients.map((p) => p.id));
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

  const savePatient = (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = form.get("name").trim();
    if (!name) return setFormError("Enter the patient's full name.");
    const editing = modal.data;

    if (editing) {
      update((prev) => ({
        patients: prev.patients.map((p) => p.id === editing.id ? {
          ...p, name, type: form.get("type"), phone: form.get("phone").trim(), reason: form.get("reason").trim(),
          time: form.get("time") ? to12Hour(form.get("time")) : p.time,
        } : p),
      }));
      setSuccess(`${name}'s details were updated.`);
      notify(`${name}'s details were updated`);
      return;
    }

    const typedId = form.get("id").trim();
    if (typedId && patients.some((p) => p.id === typedId)) {
      return setFormError("That ID number is already in today's queue.");
    }
    update((prev) => ({
      seq: prev.seq + 1,
      patients: [...prev.patients, { // first come, first served
        id: typedId || `NEW${prev.seq + 1}`,
        name,
        time: form.get("time") ? to12Hour(form.get("time")) : "Walk-In",
        type: form.get("type"),
        phone: form.get("phone").trim(),
        reason: form.get("reason").trim(),
        assigned: form.get("assign"),
      }],
    }));
    setSuccess(`${name} was added to the queue.`);
    notify(`${name} was added to the queue`);
  };

  // Copies an online booking into today's queue at the check-in stage.
  const checkInBooking = (booking) => {
    if (patients.some((p) => p.id === booking.reference)) {
      notify(`${booking.name} is already in the queue`);
      return;
    }
    update((prev) => ({
      seq: prev.seq + 1,
      patients: [...prev.patients, {
        id: booking.reference,
        name: booking.name,
        time: to12Hour(booking.time),
        type: "Other",
        phone: booking.phone,
        reason: booking.notes ? `${booking.serviceName}: ${booking.notes}` : booking.serviceName,
        assigned: "Check-In",
      }],
    }));
    notify(`${booking.name} checked in from an online booking`);
  };

  const bookingChanged = (text) => {
    bookingData.reload();
    setSuccess(text);
    notify(text);
  };

  const saveSchedule = (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const next = schedule.map((s, i) => ({ ...s, open: form.get(`open${i}`), close: form.get(`close${i}`) }));
    const bad = next.find((s) => !s.open || !s.close || toMinutes(s.close) <= toMinutes(s.open));
    if (bad) return setFormError(`${bad.label}: closing time must be later than opening time.`);
    update({ schedule: next });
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
            <label>ID number<input name="id" defaultValue={editing?.id} disabled={Boolean(editing)} placeholder="Enter ID number" /></label>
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

    if (modal.type === "booking") {
      return (
        <BookingModal key={modal.data.reference} booking={modal.data} token={accessToken} checkedIn={checkedIn}
          onCheckIn={checkInBooking} onClose={close} onChanged={bookingChanged} />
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
        </div>
      </>
    );
  };

  const modalNames = { booking: "Online booking details", patient: "Patient details form", schedule: "Manage schedule", patientInfo: "Patient details" };
  const addButton = <button type="button" className="ad-btn" onClick={() => open("patient")}>+ Add patient</button>;
  const next = waiting[0];

  return (
    <StaffShell user={currentUser} roleLabel="Secretary" tabs={TABS} view={view} onView={goTo} onLogout={onLogout}
      modal={modalBody()} modalLabel={modal ? modalNames[modal.type] : ""} onCloseModal={close} toast={toast}>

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
              <MiniList patients={waiting} onOpen={(p) => open("patientInfo", p)} actionFor={actionFor}
                empty="Nobody is waiting. New walk-ins will appear here." />
            </section>

            <TodayBookingsCard index={2} {...bookingData} checkedIn={checkedIn}
              onOpen={(booking) => open("booking", booking)} onCheckIn={checkInBooking} onViewAll={() => goTo("bookings")} />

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
        <BookingsPanel {...bookingData} onReload={bookingData.reload} checkedIn={checkedIn}
          onOpen={(booking) => open("booking", booking)} onCheckIn={checkInBooking} />
      )}

      {view === "queue" && (
        <QueueView patients={patients} filter={filter} onFilter={setFilter} button={addButton}
          onOpen={(patient) => open("patientInfo", patient)} actionFor={actionFor}
          emptyText="The queue is empty." emptyAction="+ Add patient" onEmptyAction={() => open("patient")} />
      )}
    </StaffShell>
  );
}