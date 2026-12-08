import { runAction } from "./ActionStatus";
import { useState } from "react";
import {
  ActivityCard, Empty, FormEnd, Hero, HoursCard, Icon, PatientHeader, QuickActions, QueueView, RecordBody,
  RecordsView, StaffShell, StatCards, STAGES, STAFF_STATUS, SuccessBody, CountUp, initials, to12Hour, toMinutes,
  useModal, useStaffTools,
} from "./StaffShared";
import { sendJson, useApi } from "./clinicApi";
import { MedicinesPanel, MedicineModal } from "./InventoryViews";
import { confirmAction } from "./ConfirmDialog";
import { ExamSchedulePanel } from "./ExamScheduleViews";
import { DoctorSchedulePanel } from "./DoctorScheduleViews";
import { AuditPanel } from "./AuditViews";

/* Admin: runs the clinic (staff, hours, an overview of the day).
   The admin watches the queue but cannot move patients or read clinical notes. */

const TABS = [
  { key: "dashboard", label: "Overview", icon: "home" },
  { key: "queue", label: "Queue", icon: "queue" },
  { key: "staff", label: "Staff", icon: "staff" },
  { key: "medicines", label: "Medicines", icon: "pill" },
  { key: "exam", label: "Exams", icon: "calendar" },
  { key: "doctor", label: "Doctor", icon: "steth" },
  { key: "documents", label: "Records", icon: "file" },
  { key: "audit", label: "Audit", icon: "alert" },
];

export default function AdminDashboard({ currentUser, onLogout, accessToken }) {
  const { data, notify, saveSchedule: saveHours, toast, hours, queue } = useStaffTools(accessToken);
  const team = useApi(accessToken, "admin/staff", { every: 10000 });
  const medicineList = useApi(accessToken, "medicines", { every: 15000 });
  const movementList = useApi(accessToken, "medicines/movements", { every: 15000 });
  const { modal, success, formError, setSuccess, setFormError, open, close } = useModal();
  const [view, setView] = useState("dashboard");
  const [filter, setFilter] = useState("All");

  const { patients, documents, schedule } = data;
  const staff = team.data?.staff || [];
  const working = staff.filter((m) => m.active);
  const done = patients.filter((p) => p.assigned === "Done").length;
  const onDuty = working.filter((m) => m.status !== 2).length;
  const doctorsOnDuty = working.filter((m) => m.role === "doctor" && m.status !== 2).length;
  const refreshMedicines = () => { medicineList.reload(); movementList.reload(); };

  // Takes the medicine off every list. Old prescriptions and the stock history are kept.
  const deleteMedicine = async (medicine) => {
    const yes = await confirmAction({
      title: `Delete ${medicine.name}?`,
      message: "It will be removed from the medicine list and can no longer be prescribed. Past prescriptions and stock history are kept.",
      confirmLabel: "Yes, delete", cancelLabel: "Keep it", tone: "danger",
    });
    if (!yes) return;
    try {
      await runAction({ pending: "Deleting the medicine...", success: "Medicine deleted" }, () => sendJson(accessToken, `medicines/${medicine.id}`, "DELETE"));
    } catch (error) {
      return notify(error.message);
    }
    refreshMedicines();
    notify(`${medicine.name} was deleted`);
  };
  const goTo = (next, nextFilter = "All") => {
    setView(next);
    setFilter(nextFilter);
    window.scrollTo(0, 0);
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

  const saveStaff = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = {
      fullName: form.get("name").trim(), idNumber: form.get("idNumber").trim(), role: form.get("role"),
      email: form.get("email").trim(), phone: form.get("phone").trim(), password: form.get("password"),
    };
    if (!body.fullName) return setFormError("Enter the staff member's name.");
    if (!body.idNumber) return setFormError("Enter the staff member's ID number.");
    if (body.password.length < 8) return setFormError("The temporary password needs at least 8 characters.");
    const yes = await confirmAction({
      title: "Create this staff account?",
      message: `${body.fullName} will be able to log in as ${body.role} with the temporary password.`,
      confirmLabel: "Yes, create account",
    });
    if (!yes) return;
    try {
      await runAction({ pending: "Creating the account...", success: "Account created" }, () => sendJson(accessToken, "admin/staff", "POST", body));
    } catch (error) {
      return setFormError(error.message);
    }
    team.reload();
    setSuccess(`${body.fullName} was added to the clinic team.`);
    notify(`${body.fullName} was added to the clinic team`);
  };

  const changeStatus = async (member) => {
    const nextDuty = STAFF_STATUS[(member.status + 1) % STAFF_STATUS.length].label;
    const yes = await confirmAction({
      title: "Change duty status?",
      message: `${member.name} will be set to "${nextDuty}".`,
      confirmLabel: "Yes, change",
    });
    if (!yes) return;
    try {
      await runAction({ pending: "Updating duty status...", success: "Duty status updated" }, () => sendJson(accessToken, `admin/staff/${member.accountId}/duty`, "PATCH",
        { duty: STAFF_STATUS[(member.status + 1) % STAFF_STATUS.length].label }));
      team.reload();
    } catch (error) {
      notify(error.message);
    }
  };

  const toggleActive = async (member) => {
    const yes = await confirmAction(member.active
      ? { title: `Deactivate ${member.name}?`, message: "They will be signed out and cannot log in until reactivated.", confirmLabel: "Yes, deactivate", tone: "danger" }
      : { title: `Reactivate ${member.name}?`, message: "They will be able to log in again.", confirmLabel: "Yes, reactivate" });
    if (!yes) return;
    try {
      await runAction({ pending: "Updating the account...", success: "Account updated" }, () => sendJson(accessToken, `admin/staff/${member.accountId}/active`, "PATCH", { active: !member.active }));
      team.reload();
      notify(member.active ? `${member.name} was deactivated` : `${member.name} was reactivated`);
    } catch (error) {
      notify(error.message);
    }
  };

  const teamList = (
    <>
      {team.error && <p className="ad-error" role="alert">{team.error}</p>}
      <ul className="ad-team">
        {staff.map((member) => (
          <li key={member.accountId} className={member.active ? "ad-person" : "ad-person inactive"}>
            <span className="ad-avatar soft">{initials(member.name)}</span>
            <div><strong>{member.name}</strong><small>{member.role.charAt(0).toUpperCase() + member.role.slice(1)} · ID {member.idNumber}</small></div>
            {member.active ? (
              <button type="button" className={`ad-chip ${STAFF_STATUS[member.status].tone}`}
                onClick={() => changeStatus(member)} title="Change status">
                {STAFF_STATUS[member.status].label}
              </button>
            ) : <span className="ad-chip off">Deactivated</span>}
            <button type="button" className="ad-link" onClick={() => toggleActive(member)}>
              {member.active ? "Deactivate" : "Reactivate"}
            </button>
          </li>
        ))}
      </ul>
      <p className="ad-muted ad-tip">Tap a status to change it. Deactivated accounts cannot log in.</p>
    </>
  );

  const modalBody = () => {
    if (!modal) return null;
    if (success) {
      return (
        <SuccessBody text={success} onDone={close}
          note={modal.type === "staff" ? "They can now log in with the ID number and temporary password you set." : ""} />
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
          <form className="ad-form" onSubmit={saveStaff} noValidate>
            <label className="wide">Full name<input name="name" required placeholder="Enter staff name" autoFocus /></label>
            <label>Staff role<select name="role"><option value="secretary">Secretary</option><option value="nurse">Nurse</option><option value="doctor">Doctor</option></select></label>
            <label>ID number (used to log in)<input name="idNumber" required placeholder="For example SC-NURSE-002" /></label>
            <label>Email address<input name="email" type="email" required placeholder="Enter email address" /></label>
            <label>Contact number (optional)<input name="phone" type="tel" placeholder="Enter contact number" /></label>
            <label className="wide">Temporary password<input name="password" type="text" required minLength={8} autoComplete="off" placeholder="At least 8 characters" /></label>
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

    if (modal.type === "medicine" || modal.type === "restock") {
      return (
        <MedicineModal mode={modal.type} medicine={modal.data} token={accessToken} formError={formError}
          setFormError={setFormError} onSaved={(text) => { refreshMedicines(); setSuccess(text); notify(text); }} onCancel={close} />
      );
    }

    return <RecordBody doc={modal.data} canRead={false} onClose={close} />;
  };

  const modalNames = {
    schedule: "Manage schedule", staff: "Create staff account", medicine: "Medicine form", restock: "Restock medicine", patientInfo: "Patient details", documentView: "Document",
  };

  const actions = [
    { label: "Create staff account", hint: "Add a team member", icon: "staff", onClick: () => open("staff") },
    { label: "Manage schedule", hint: "Set clinic hours", icon: "calendar", onClick: () => open("schedule") },
    { label: "Monitor queue", hint: "See today's patients", icon: "queue", onClick: () => goTo("queue") },
    { label: "Record list", hint: "Documents filed", icon: "file", onClick: () => goTo("documents") },
  ];

  return (
    <StaffShell user={currentUser} roleLabel="Admin" tabs={TABS} view={view} onView={goTo} onLogout={onLogout}
      modal={modalBody()} modalLabel={modal ? modalNames[modal.type] : ""} onCloseModal={close} toast={toast} notice={queue.error}>

      {view === "dashboard" && (
        <div className="ad-view" key="dashboard">
          <Hero hours={hours} name={currentUser?.name && !/^[\d\s-]*$/.test(currentUser.name) ? currentUser.name : "Admin"}
            text={working.length ? `${onDuty} of ${working.length} staff members are on duty.` : "No staff added yet. Create the clinic team to get started."}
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

      {view === "exam" && <ExamSchedulePanel token={accessToken} />}
      {view === "doctor" && <DoctorSchedulePanel token={accessToken} />}
      {view === "audit" && <AuditPanel token={accessToken} />}

      {view === "medicines" && (
        <MedicinesPanel medicines={medicineList.data?.medicines || []} movements={movementList.data?.movements || []}
          error={medicineList.error} onAdd={() => open("medicine")} onEdit={(m) => open("medicine", m)} onRestock={(m) => open("restock", m)} onDelete={deleteMedicine} />
      )}

      {view === "documents" && (
        <RecordsView kicker="Medical records (details hidden)" title="Records" documents={documents}
          onOpen={(doc) => open("documentView", doc)} emptyText="No records yet. The nurse and doctor create them." />
      )}
    </StaffShell>
  );
}