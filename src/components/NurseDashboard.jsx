import { useState } from "react";
import {
  ActivityCard, FlagChips, FormEnd, Hero, HoursCard, MiniList, PatientHeader, QuickActions, QueueView, RecordBody,
  RecordsView, StaffShell, StatCards, SuccessBody, VitalsFields, VitalsList, checkVitals, latestOf,
  readVitals, useModal, useStaffTools, vitalFlags,
} from "./StaffShared";
import { confirmAction } from "./ConfirmDialog";
import { runAction } from "./ActionStatus";
import { sendJson, useApi } from "./clinicApi";
import { DispenseView } from "./InventoryViews";
import { NurseClearancePanel } from "./ClearanceViews";
import { StaffRequestsPanel, usePendingRequests } from "./DocumentRequestViews";

/* Nurse: initial checkups. Receives patients from the secretary, records vital
   signs, and sends them on to the doctor. No admin settings or staff tools. */

const TABS = [
  { key: "dashboard", label: "Overview", icon: "home" },
  { key: "queue", label: "Queue", icon: "queue" },
  { key: "documents", label: "Checkups", icon: "heart" },
  { key: "dispense", label: "Dispense", icon: "pill" },
  { key: "requests", label: "Requests", icon: "document" },
  { key: "clearance", label: "Clearance", icon: "file" },
];
const STAGE_KEYS = ["Check-In", "With Nurse", "With Doctor"];
const CHECKUP = "Initial checkup";

export default function NurseDashboard({ currentUser, onLogout, accessToken }) {
  const { data, notify, moveTo, toast, hours, queue } = useStaffTools(accessToken);
  const { modal, success, formError, setSuccess, setFormError, open, close } = useModal();
  const [view, setView] = useState("dashboard");
  const [filter, setFilter] = useState("All");
  const rx = useApi(accessToken, "prescriptions/today", { every: 8000 });
  const [givingId, setGivingId] = useState(null);
  const pendingRequests = usePendingRequests(accessToken);

  const { patients, documents } = data;
  const mine = patients.filter((p) => p.assigned === "With Nurse");
  const checkups = documents.filter((d) => d.type === CHECKUP);
  const checkupOf = (patient) => latestOf(documents, patient.id, CHECKUP);
  const flagsFor = (patient) => vitalFlags(checkupOf(patient)?.vitals);
  const attention = patients.filter((p) => flagsFor(p).length > 0 && p.assigned !== "Done");
  const goTo = (next, nextFilter = "All") => {
    setView(next);
    setFilter(nextFilter);
    window.scrollTo(0, 0);
  };

  // The nurse's step: record vitals first, then send the patient to the doctor.
  const actionFor = (patient) => {
    if (patient.assigned !== "With Nurse") return null;
    return checkupOf(patient)
      ? {
          label: "Send to doctor", onClick: () => moveTo(patient, "With Doctor"),
          secondary: { label: "Complete visit", onClick: () => open("complete", patient), title: "Finish the visit without a doctor" },
        }
      : { label: "Record vitals", onClick: () => open("checkup", patient) };
  };

  const give = async (prescription) => {
    const yes = await confirmAction({
      title: "Give this medicine?",
      message: "The stock will be reduced and the prescription marked as given. This can't be undone.",
      confirmLabel: "Yes, give medicine",
    });
    if (!yes) return;
    setGivingId(prescription.id);
    try {
      const result = await runAction({ pending: "Giving the medicine...", success: "Medicine given" },
        () => sendJson(accessToken, `prescriptions/${prescription.id}/dispense`, "POST", {}));
      notify(result.message);
    } catch (error) {
      notify(error.message);
    } finally {
      setGivingId(null);
      rx.reload();
    }
  };

  const saveCheckup = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const patient = patients.find((p) => p.id === form.get("patient"));
    if (!patient) return setFormError("Choose a patient.");
    const vitals = readVitals(form);
    if (Object.keys(vitals).length === 0) return setFormError("Enter at least one vital sign.");
    const problem = checkVitals(vitals);
    if (problem) return setFormError(problem);

    const yes = await confirmAction({
      title: "Save this checkup?",
      message: `The vital signs for ${patient.name} will be saved to the record.`,
      confirmLabel: "Yes, save checkup",
    });
    if (!yes) return;
    try {
      await runAction({ pending: "Saving the checkup..." },
        () => queue.actions.recordVitals(patient.visitId, { ...vitals, notes: form.get("notes").trim() }));
    } catch (error) {
      return setFormError(error.message);
    }
    const flags = vitalFlags(vitals);
    setSuccess(`Checkup recorded for ${patient.name}.`);
    notify(flags.length ? `Checkup recorded for ${patient.name} (${flags.join(", ").toLowerCase()})` : `Checkup recorded for ${patient.name}`);
  };

  const finishVisit = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const patient = patients.find((p) => p.id === modal.data.id) || modal.data;
    const outcome = form.get("outcome");
    const note = String(form.get("note") || "").trim();
    if (note.length < 3) return setFormError("Write a short note about what was done.");
    const flags = flagsFor(patient);
    const yes = await confirmAction({
      title: "Complete this visit?",
      message: flags.length
        ? `${patient.name}'s readings need attention (${flags.join(", ").toLowerCase()}). The visit will be closed without a doctor.`
        : `${patient.name}'s visit will be closed without a doctor and leave the queue.`,
      confirmLabel: "Yes, complete visit",
    });
    if (!yes) return;
    try {
      await runAction({ pending: "Completing the visit...", success: "Visit completed" },
        () => queue.actions.completeVisit(patient.visitId, { outcome, note }));
    } catch (error) {
      return setFormError(error.message);
    }
    setSuccess(`${patient.name}'s visit is complete.`);
    notify(`${patient.name}'s visit was completed by the nurse (${outcome})`);
  };

  const modalBody = () => {
    if (!modal) return null;
    if (success) return <SuccessBody text={success} onDone={close} />;

    if (modal.type === "checkup") {
      return (
        <>
          <p className="ad-kicker">Initial checkup</p><h2>Record vital signs</h2>
          {mine.length === 0 ? (
            <>
              <p className="ad-muted">No patients are with the nurse yet. The secretary sends them from check-in.</p>
              <button type="button" className="ad-btn" onClick={close}>Close</button>
            </>
          ) : (
            <form className="ad-form" onSubmit={saveCheckup} noValidate>
              <label className="wide">Patient
                <select name="patient" defaultValue={modal.data?.id || mine[0].id}>
                  {mine.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.displayId})</option>)}
                </select>
              </label>
              <VitalsFields />
              <label className="wide">Notes (optional)<textarea name="notes" placeholder="Complaints, observations or anything the doctor should know" /></label>
              <FormEnd error={formError} onCancel={close} saveLabel="Save checkup" />
            </form>
          )}
        </>
      );
    }

    if (modal.type === "complete") {
      const patient = patients.find((p) => p.id === modal.data.id) || modal.data;
      const flags = flagsFor(patient);
      return (
        <>
          <p className="ad-kicker">Without a doctor</p><h2>Complete visit</h2>
          <p className="ad-muted">{patient.name} ({patient.displayId}) will be marked done and the patient is notified. Use this when no doctor consultation is needed.</p>
          {flags.length > 0 && <p className="ad-error" role="alert">Readings need attention: {flags.join(", ").toLowerCase()}. Consider sending this patient to the doctor.</p>}
          <form className="ad-form" onSubmit={finishVisit} noValidate>
            <label className="wide">What happened
              <select name="outcome" defaultValue="Treated by nurse">
                <option>Treated by nurse</option>
                <option>Advice given</option>
                <option>Medicine given</option>
                <option>Referred elsewhere</option>
              </select>
            </label>
            <label className="wide">Note (required)<textarea name="note" maxLength={500} placeholder="What was done, for example: BP rechecked, advised rest and fluids" /></label>
            <FormEnd error={formError} onCancel={close} saveLabel="Complete visit" />
          </form>
        </>
      );
    }

    if (modal.type === "patientInfo") {
      const patient = patients.find((p) => p.id === modal.data.id) || modal.data;
      const checkup = checkupOf(patient);
      const action = actionFor(patient);
      return (
        <>
          <PatientHeader patient={patient} />
          <dl className="ad-details">
            <div><dt>Patient type</dt><dd>{patient.type}</dd></div>
            <div><dt>Visit time</dt><dd>{patient.time}</dd></div>
            <div><dt>Reason for visit</dt><dd>{patient.reason || "Not provided"}</dd></div>
          </dl>
          <h3>Latest vital signs</h3>
          {checkup ? <><FlagChips flags={flagsFor(patient)} /><VitalsList vitals={checkup.vitals} /></> : <p className="ad-muted">No checkup recorded yet.</p>}
          <div className="ad-form-actions">
            <button type="button" disabled={patient.assigned !== "With Nurse"} onClick={() => open("checkup", patient)}>
              {checkup ? "Record again" : "Record vitals"}
            </button>
            {patient.assigned === "With Nurse" && (
              <button type="button" disabled={!checkup} title={checkup ? "Finish the visit without a doctor" : "Record vital signs first"}
                onClick={() => open("complete", patient)}>Complete visit</button>
            )}
            <button type="button" className="save" disabled={!action || !checkup} title={checkup ? "" : "Record vital signs first"}
              onClick={() => { action.onClick(); close(); }}>
              {patient.assigned === "With Nurse" ? "Send to doctor →" : "Not with nurse"}
            </button>
          </div>
        </>
      );
    }

    return <RecordBody doc={modal.data} canRead onClose={close} />;
  };

  const modalNames = { checkup: "Record vital signs", patientInfo: "Patient details", documentView: "Checkup", complete: "Complete visit" };
  const first = mine[0];
  const needsVitals = first && !checkupOf(first);

  return (
    <StaffShell user={currentUser} roleLabel="Nurse" tabs={TABS.map((t) => (t.key === "requests" ? { ...t, badge: pendingRequests } : t))} view={view} onView={goTo} onLogout={onLogout}
      modal={modalBody()} modalLabel={modal ? modalNames[modal.type] : ""} onCloseModal={close} toast={toast} notice={queue.error}>

      {view === "dashboard" && (
        <div className="ad-view" key="dashboard">
          <Hero hours={hours} name={currentUser?.name && !/^[\d\s-]*$/.test(currentUser.name) ? currentUser.name : "Nurse"}
            text={first ? `Next patient: ${first.name}` : "No patients are waiting for a checkup."}
            button={first
              ? needsVitals
                ? { label: "Record vitals →", onClick: () => open("checkup", first) }
                : { label: "Send to doctor →", onClick: () => moveTo(first, "With Doctor") }
              : null} />

          <StatCards items={[
            { label: "Waiting for you", icon: "heart", tone: "nurse", value: mine.length, faces: mine, empty: "Nobody waiting", onClick: () => goTo("queue", "With Nurse") },
            { label: "At check-in", icon: "queue", tone: "wait", value: patients.filter((p) => p.assigned === "Check-In").length, faces: patients.filter((p) => p.assigned === "Check-In"), empty: "Nobody yet", onClick: () => goTo("queue", "Check-In") },
            { label: "Checkups today", icon: "check", tone: "done", value: checkups.length, empty: "None yet", onClick: () => goTo("documents") },
            { label: "Needs attention", icon: "alert", tone: "alert", value: attention.length, faces: attention, empty: "All readings normal", onClick: () => goTo("queue") },
          ]} />

          <div className="ad-grid">
            <section className="ad-card" style={{ "--i": 1 }}>
              <div className="ad-card-head">
                <h2>Waiting for a checkup</h2>
                <button type="button" className="ad-link" onClick={() => open("checkup")}>Record vitals</button>
              </div>
              <MiniList patients={mine} onOpen={(p) => open("patientInfo", p)} actionFor={actionFor} flagsFor={flagsFor} stackLabel="waiting for a checkup"
                empty="No patients yet. The secretary sends them from check-in." />
            </section>

            <QuickActions actions={[
              { label: "Record vitals", hint: "Start a checkup", icon: "heart", onClick: () => open("checkup", first) },
              { label: "Patient queue", hint: "Who is where", icon: "queue", onClick: () => goTo("queue") },
              { label: "Checkups", hint: "Recorded today", icon: "file", onClick: () => goTo("documents") },
            ]} />

            <section className="ad-card" style={{ "--i": 3 }}>
              <h2>Needs attention</h2>
              <MiniList patients={attention} onOpen={(p) => open("patientInfo", p)} flagsFor={flagsFor}
                empty="No unusual readings. Flagged vital signs will appear here." />
              <p className="ad-muted ad-tip">Flags are reminders to check again. They are not a diagnosis.</p>
            </section>

            <HoursCard hours={hours} index={4} />
            <ActivityCard activity={data.activity} index={5} />
          </div>
        </div>
      )}

      {view === "queue" && (
        <QueueView kicker="Patients" title="Patient queue" patients={patients} filter={filter} onFilter={setFilter}
          stageKeys={STAGE_KEYS} onOpen={(patient) => open("patientInfo", patient)} actionFor={actionFor} flagsFor={flagsFor}
          emptyText="The queue is empty. The secretary registers patients." />
      )}

      {view === "requests" && <StaffRequestsPanel token={accessToken} role="nurse" />}

      {view === "clearance" && <NurseClearancePanel token={accessToken} />}

      {view === "dispense" && (
        <DispenseView prescriptions={rx.data?.prescriptions || []} error={rx.error} onGive={give} busyId={givingId} />
      )}

      {view === "documents" && (
        <RecordsView kicker="Vital signs" title="Checkups" documents={checkups}
          button={<button type="button" className="ad-btn" onClick={() => open("checkup")}>+ Record vitals</button>}
          onOpen={(doc) => open("documentView", doc)} emptyText="No checkups yet." emptyAction="+ Record vitals" onEmptyAction={() => open("checkup")} />
      )}
    </StaffShell>
  );
}