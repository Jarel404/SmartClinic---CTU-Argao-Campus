import { useState } from "react";
import {
  ActivityCard, FlagChips, FormEnd, Hero, HoursCard, MiniList, PatientHeader, QuickActions, QueueView, RecordBody,
  RecordsView, StaffShell, StatCards, SuccessBody, VitalsList, latestOf, makeDocument, useModal, useStaffTools,
  vitalFlags,
} from "./StaffShared";

/* Doctor: consultations. Sees patients sent by the nurse, reads the checkup,
   writes the consultation and completes the visit. No staff or admin tools. */

const TABS = [
  { key: "dashboard", label: "Overview", icon: "home" },
  { key: "queue", label: "My patients", icon: "queue" },
  { key: "documents", label: "Records", icon: "file" },
];
const STAGE_KEYS = ["With Doctor", "Done"];
const CHECKUP = "Initial checkup";
const CONSULT = "Consultation";

export default function DoctorDashboard({ currentUser, onLogout }) {
  const { data, update, notify, moveTo, toast, hours } = useStaffTools("Doctor");
  const { modal, success, formError, setSuccess, setFormError, open, close } = useModal();
  const [view, setView] = useState("dashboard");
  const [filter, setFilter] = useState("All");

  const { patients, documents } = data;
  const waiting = patients.filter((p) => p.assigned === "With Doctor");
  const seen = patients.filter((p) => p.assigned === "Done");
  const consultations = documents.filter((d) => d.type === CONSULT);
  const checkupOf = (patient) => latestOf(documents, patient.id, CHECKUP);
  const consultOf = (patient) => latestOf(documents, patient.id, CONSULT);
  const flagsFor = (patient) => vitalFlags(checkupOf(patient)?.vitals);
  const attention = waiting.filter((p) => flagsFor(p).length > 0);
  const goTo = (next, nextFilter = "All") => {
    setView(next);
    setFilter(nextFilter);
    window.scrollTo(0, 0);
  };

  // The doctor's step: write the consultation first, then complete the visit.
  const actionFor = (patient) => {
    if (patient.assigned !== "With Doctor") return null;
    return consultOf(patient)
      ? { label: "Complete visit", onClick: () => moveTo(patient, "Done") }
      : { label: "Open chart", onClick: () => open("patientInfo", patient) };
  };

  const saveConsultation = (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const patient = patients.find((p) => p.id === modal.data.id);
    const diagnosis = form.get("diagnosis").trim();
    if (!diagnosis) return setFormError("Enter the diagnosis or assessment.");

    update((prev) => ({
      seq: prev.seq + 1,
      documents: [makeDocument(prev.seq + 1, {
        patientId: patient.id, name: patient.name, type: CONSULT, by: "doctor",
        reason: patient.reason, diagnosis,
        medications: form.get("medications").split("\n").map((m) => m.trim()).filter(Boolean),
        followUp: form.get("followUp").trim(), selfCare: form.get("selfCare").trim(),
        warningSigns: form.get("warningSigns").trim(), notes: form.get("notes").trim(),
      }), ...prev.documents],
    }));
    setSuccess(`Consultation saved for ${patient.name}.`);
    notify(`Consultation saved for ${patient.name}`);
  };

  const modalBody = () => {
    if (!modal) return null;
    if (success) return <SuccessBody text={success} onDone={close} />;

    if (modal.type === "consult") {
      return (
        <>
          <p className="ad-kicker">Consultation</p><h2>Write consultation for {modal.data.name}</h2>
          <form className="ad-form" onSubmit={saveConsultation} noValidate>
            <label className="wide">Diagnosis or assessment<input name="diagnosis" placeholder="Enter diagnosis" autoFocus /></label>
            <label className="wide">Medicines (one per line)<textarea name="medications" placeholder={"Paracetamol 500 mg, every 6 hours\nOral rehydration salts"} /></label>
            <label className="wide">Follow-up plan<input name="followUp" placeholder="For example, return in 3 days if not better" /></label>
            <label className="wide">Self-care instructions<input name="selfCare" placeholder="Rest, fluids, diet" /></label>
            <label className="wide">Warning signs<input name="warningSigns" placeholder="When the patient should come back right away" /></label>
            <label className="wide">Notes (optional)<textarea name="notes" placeholder="Anything else for the record" /></label>
            <FormEnd error={formError} onCancel={close} saveLabel="Save consultation" />
          </form>
        </>
      );
    }

    if (modal.type === "patientInfo") {
      const patient = patients.find((p) => p.id === modal.data.id) || modal.data;
      const checkup = checkupOf(patient);
      const consult = consultOf(patient);
      const mineNow = patient.assigned === "With Doctor";
      return (
        <>
          <PatientHeader patient={patient} kicker="Patient chart" />
          <dl className="ad-details">
            <div><dt>Patient type</dt><dd>{patient.type}</dd></div>
            <div><dt>Contact number</dt><dd>{patient.phone || "Not provided"}</dd></div>
            <div><dt>Reason for visit</dt><dd>{patient.reason || "Not provided"}</dd></div>
          </dl>
          <h3>Nurse's checkup</h3>
          {checkup ? (
            <><FlagChips flags={flagsFor(patient)} /><VitalsList vitals={checkup.vitals} />
              {checkup.notes && <p className="ad-notes">{checkup.notes}</p>}</>
          ) : <p className="ad-muted">No checkup was recorded.</p>}
          {consult && (
            <button type="button" className="ad-link" onClick={() => open("documentView", consult)}>View this patient's consultation →</button>
          )}
          <div className="ad-form-actions">
            <button type="button" disabled={!mineNow} onClick={() => open("consult", patient)}>
              {consult ? "Write another note" : "Write consultation"}
            </button>
            <button type="button" className="save" disabled={!mineNow || !consult} title={consult ? "" : "Write the consultation first"}
              onClick={() => { moveTo(patient, "Done"); close(); }}>
              {patient.assigned === "Done" ? "Visit complete" : "Complete visit →"}
            </button>
          </div>
        </>
      );
    }

    return <RecordBody doc={modal.data} canRead onClose={close} />;
  };

  const modalNames = { consult: "Write consultation", patientInfo: "Patient chart", documentView: "Record" };
  const next = waiting[0];

  return (
    <StaffShell user={currentUser} roleLabel="Doctor" tabs={TABS} view={view} onView={goTo} onLogout={onLogout}
      modal={modalBody()} modalLabel={modal ? modalNames[modal.type] : ""} onCloseModal={close} toast={toast}>

      {view === "dashboard" && (
        <div className="ad-view" key="dashboard">
          <Hero hours={hours} name={currentUser?.name && !/^[\d\s-]*$/.test(currentUser.name) ? currentUser.name : "Doctor"}
            text={next ? `Next patient: ${next.name}` : "No patients are waiting for the doctor."}
            button={next ? { label: "Open chart →", onClick: () => open("patientInfo", next) } : null} />

          <StatCards items={[
            { label: "Waiting for you", icon: "steth", tone: "doc", value: waiting.length, faces: waiting, empty: "Nobody waiting", onClick: () => goTo("queue", "With Doctor") },
            { label: "Seen today", icon: "check", tone: "done", value: seen.length, faces: seen, empty: "None yet", onClick: () => goTo("queue", "Done") },
            { label: "Needs attention", icon: "alert", tone: "alert", value: attention.length, faces: attention, empty: "All readings normal", onClick: () => goTo("queue", "With Doctor") },
            { label: "Consultations", icon: "file", tone: "nurse", value: consultations.length, empty: "None written", onClick: () => goTo("documents") },
          ]} />

          <div className="ad-grid">
            <section className="ad-card" style={{ "--i": 1 }}>
              <h2>Next patients</h2>
              <MiniList patients={waiting} onOpen={(p) => open("patientInfo", p)} actionFor={actionFor} flagsFor={flagsFor}
                empty="No patients yet. The nurse sends them after the checkup." />
            </section>

            <QuickActions actions={[
              { label: "Open next chart", hint: next ? next.name : "No one waiting", icon: "steth", onClick: () => (next ? open("patientInfo", next) : goTo("queue")) },
              { label: "My patients", hint: "Waiting and seen", icon: "queue", onClick: () => goTo("queue") },
              { label: "Records", hint: "Checkups and notes", icon: "file", onClick: () => goTo("documents") },
            ]} />

            <HoursCard hours={hours} index={3} />
            <ActivityCard activity={data.activity} index={4} />
          </div>
        </div>
      )}

      {view === "queue" && (
        <QueueView kicker="Patients" title="My patients" patients={patients} filter={filter} onFilter={setFilter}
          stageKeys={STAGE_KEYS} onOpen={(patient) => open("patientInfo", patient)} actionFor={actionFor} flagsFor={flagsFor}
          emptyText="No patients yet. The nurse sends them after the checkup." />
      )}

      {view === "documents" && (
        <RecordsView kicker="Clinical records" title="Records" documents={documents}
          onOpen={(doc) => open("documentView", doc)} emptyText="No records yet. Checkups and consultations will appear here." />
      )}
    </StaffShell>
  );
}