import { useState } from "react";
import {
  ActivityCard, Empty, FormEnd, Hero, HoursCard, Icon, PatientHeader, QuickActions, QueueView, RecordBody,
  RecordsView, StaffShell, StatCards, STAGES, STAFF_STATUS, SuccessBody, CountUp, initials, to12Hour, toMinutes,
  useModal, useStaffTools,
} from "./StaffShared";

/* Admin: runs the clinic (staff, hours, an overview of the day).
   The admin watches the queue but cannot move patients or read clinical notes. */

const TABS = [
  { key: "dashboard", label: "Overview", icon: "home" },
  { key: "queue", label: "Queue", icon: "queue" },
  { key: "staff", label: "Staff", icon: "staff" },
  { key: "documents", label: "Records", icon: "file" },
];

export default function AdminDashboard({ currentUser, onLogout, accessToken }) {
  const { data, update, notify, reset, toast, hours, queue } = useStaffTools(accessToken);
  const { modal, success, formError, setSuccess, setFormError, open, close } = useModal();
  const [view, setView] = useState("dashboard");
  const [filter, setFilter] = useState("All");

  const { patients, documents, staff, schedule } = data;
  const done = patients.filter((p) => p.assigned === "Done").length;
  const onDuty = staff.filter((m) => m.status !== 2).length;
  const doctorsOnDuty = staff.filter((m) => m.role === "Doctor" && m.status !== 2).length;
  const goTo = (next, nextFilter = "All") => {
    setView(next);
    setFilter(nextFilter);
    window.scrollTo(0, 0);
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

  const saveStaff = (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = form.get("name").trim();
    if (!name) return setFormError("Enter the staff member's name.");
    update((prev) => ({
      seq: prev.seq + 1,
      staff: [...prev.staff, { key: prev.seq + 1, name, role: form.get("role"), email: form.get("email").trim(), status: 0 }],
    }));
    setSuccess(`${name} was added to the clinic team.`);
    notify(`${name} was added to the clinic team`);
  };

  const changeStatus = (member) =>
    update((prev) => ({
      staff: prev.staff.map((m) => (m.key === member.key ? { ...m, status: (m.status + 1) % STAFF_STATUS.length } : m)),
    }));

  const teamList = (
    <>
      <ul className="ad-team">
        {staff.map((member) => (
          <li key={member.key} className="ad-person">
            <span className="ad-avatar soft">{initials(member.name)}</span>
            <div><strong>{member.name}</strong><small>{member.role} · {member.email || "No email"}</small></div>
            <button type="button" className={`ad-chip ${STAFF_STATUS[member.status].tone}`}
              onClick={() => changeStatus(member)} title="Change status">
              {STAFF_STATUS[member.status].label}
            </button>
          </li>
        ))}
      </ul>
      <p className="ad-muted ad-tip">Tap a status to change it.</p>
    </>
  );

  const modalBody = () => {
    if (!modal) return null;
    if (success) {
      return (
        <SuccessBody text={success} onDone={close}
          note={modal.type === "staff" ? "This adds them to the team list only. No login account is created yet." : ""} />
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

    if (modal.type === "staff") {
      return (
        <>
          <p className="ad-kicker">Clinic accounts</p><h2>Create staff account</h2>
          <form className="ad-form" onSubmit={saveStaff}>
            <label className="wide">Full name<input name="name" required placeholder="Enter staff name" autoFocus /></label>
            <label>Staff role<select name="role"><option>Secretary</option><option>Nurse</option><option>Doctor</option></select></label>
            <label>Email address<input name="email" type="email" required placeholder="Enter email address" /></label>
            <FormEnd error={formError} onCancel={close} saveLabel="Create" />
          </form>
        </>
      );
    }

    if (modal.type === "patientInfo") {
      const patient = patients.find((p) => p.id === modal.data.id) || modal.data;
      return (
        <>
          <PatientHeader patient={patient} />
          <dl className="ad-details">
            <div><dt>Patient type</dt><dd>{patient.type}</dd></div>
            <div><dt>Visit time</dt><dd>{patient.time}</dd></div>
            <div><dt>Contact number</dt><dd>{patient.phone || "Not provided"}</dd></div>
          </dl>
          <button type="button" className="ad-btn" onClick={close}>Close</button>
        </>
      );
    }

    return <RecordBody doc={modal.data} canRead={false} onClose={close} />;
  };

  const modalNames = {
    schedule: "Manage schedule", staff: "Create staff account", patientInfo: "Patient details", documentView: "Document",
  };

  const actions = [
    { label: "Create staff account", hint: "Add a team member", icon: "staff", onClick: () => open("staff") },
    { label: "Manage schedule", hint: "Set clinic hours", icon: "calendar", onClick: () => open("schedule") },
    { label: "Monitor queue", hint: "See today's patients", icon: "queue", onClick: () => goTo("queue") },
    { label: "Record list", hint: "Documents filed", icon: "file", onClick: () => goTo("documents") },
  ];

  return (
    <StaffShell user={currentUser} roleLabel="Admin" tabs={TABS} view={view} onView={goTo} onLogout={onLogout}
      modal={modalBody()} modalLabel={modal ? modalNames[modal.type] : ""} onCloseModal={close} toast={toast} onReset={reset} notice={queue.error}>

      {view === "dashboard" && (
        <div className="ad-view" key="dashboard">
          <Hero hours={hours} name={currentUser?.name && !/^[\d\s-]*$/.test(currentUser.name) ? currentUser.name : "Admin"}
            text={staff.length ? `${onDuty} of ${staff.length} staff members are on duty.` : "No staff added yet. Create the clinic team to get started."}
            button={{ label: "+ Create staff account", onClick: () => open("staff") }} />

          <StatCards flow items={STAGES.map((stage) => ({
            label: stage.label, icon: stage.icon, tone: stage.tone,
            value: patients.filter((p) => p.assigned === stage.key).length,
            faces: patients.filter((p) => p.assigned === stage.key),
            onClick: () => goTo("queue", stage.key),
          }))} />

          <div className="ad-meter-card">
            <div><strong>Visits completed</strong><span>{done} of {patients.length}</span></div>
            <div className="ad-meter" role="progressbar" aria-label="Visits completed" aria-valuemin="0" aria-valuemax="100"
              aria-valuenow={patients.length ? Math.round((done / patients.length) * 100) : 0}>
              <i style={{ width: `${patients.length ? Math.round((done / patients.length) * 100) : 0}%` }} />
            </div>
          </div>

          <div className="ad-grid">
            <QuickActions actions={actions} />

            <section className="ad-card" style={{ "--i": 2 }}>
              <div className="ad-card-head">
                <h2>Clinic team</h2>
                <span className="ad-chip">{doctorsOnDuty} {doctorsOnDuty === 1 ? "doctor" : "doctors"} on duty</span>
              </div>
              {staff.length === 0 ? (
                <div className="ad-empty small">
                  <span><Icon name="staff" /></span>
                  <p>No staff added yet.</p>
                  <button type="button" className="ad-link" onClick={() => open("staff")}>+ Add staff</button>
                </div>
              ) : teamList}
            </section>

            <ActivityCard activity={data.activity} />
            <HoursCard hours={hours} onEdit={() => open("schedule")} />
          </div>
        </div>
      )}

      {view === "queue" && (
        <QueueView kicker="Patient queue (view only)" patients={patients} filter={filter} onFilter={setFilter}
          onOpen={(patient) => open("patientInfo", patient)} emptyText="The queue is empty. The secretary adds walk-in patients." />
      )}

      {view === "staff" && (
        <section className="ad-view ad-card ad-panel" key="staff">
          <div className="ad-heading">
            <div><p className="ad-kicker">Clinic team</p><h1>Staff</h1></div>
            <button type="button" className="ad-btn" onClick={() => open("staff")}>+ Create staff account</button>
          </div>
          {staff.length === 0 ? (
            <Empty icon="staff" action="+ Create staff account" onAction={() => open("staff")}>No staff added yet.</Empty>
          ) : teamList}
          <p className="ad-muted ad-tip">
            <CountUp value={staff.length} /> team {staff.length === 1 ? "member" : "members"} listed.
            Today's hours: {hours.todaySessions.length
              ? hours.todaySessions.map((s) => `${to12Hour(s.open)} to ${to12Hour(s.close)}`).join(" and ")
              : "closed"}.
          </p>
        </section>
      )}

      {view === "documents" && (
        <RecordsView kicker="Medical records (details hidden)" title="Records" documents={documents}
          onOpen={(doc) => open("documentView", doc)} emptyText="No records yet. The nurse and doctor create them." />
      )}
    </StaffShell>
  );
}