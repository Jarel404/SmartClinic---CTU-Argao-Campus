import { useState } from "react";
import headerLogo from "../assets/CTU Logo.png";

const INITIAL_PATIENTS = [
  { id: "7240141", name: "Angela Reyes", time: "Walk-In", type: "Student", assigned: "Check-In" },
  { id: "7240475", name: "Maria Reyes", time: "9:00 AM", type: "Student", assigned: "With Doctor" },
  { id: "7243052", name: "Jomar Cruz", time: "9:30 AM", type: "Student", assigned: "With Nurse" },
  { id: "7240674", name: "Nino Manila", time: "4:30 PM", type: "Student", assigned: "With Nurse" },
  { id: "7240806", name: "Jose Corazon", time: "5:00 PM", type: "Student", assigned: "With Doctor" },
];

const INITIAL_DOCUMENTS = [
  { id: 1, name: "Angela Reyes", date: "10/12/2026", time: "9:41 AM", type: "Student" },
  { id: 2, name: "Maria Reyes", date: "10/12/2026", time: "9:00 AM", type: "Student" },
];

function Icon({ name }) {
  const paths = {
    queue: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75",
    calendar: "M3 5h18v16H3zM3 9h18M7 2v6M17 2v6",
    patient: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21a8 8 0 0 1 16 0M12 3v18M3 12h18",
    staff: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM19 8v6M16 11h6",
    document: "M14 2H6a2 2 0 0 0-2 2v16h16V8zM14 2v6h6M8 13h8M8 17h8",
    file: "M14 2H6a2 2 0 0 0-2 2v16h16V8zM14 2v6h6M8 13l2 2 4-4",
  };
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d={paths[name]} /></svg>;
}

export default function AdminDashboard({ currentUser, onLogout }) {
  const [activeView, setActiveView] = useState("dashboard");
  const [patients, setPatients] = useState(INITIAL_PATIENTS);
  const [documents, setDocuments] = useState(INITIAL_DOCUMENTS);
  const [query, setQuery] = useState("");
  const [modal, setModal] = useState(null);
  const [success, setSuccess] = useState("");

  const filteredPatients = patients.filter((patient) =>
    `${patient.name} ${patient.id}`.toLowerCase().includes(query.toLowerCase())
  );
  const filteredDocuments = documents.filter((document) =>
    document.name.toLowerCase().includes(query.toLowerCase())
  );

  const openModal = (name) => {
    setSuccess("");
    setModal(name);
  };

  const savePatient = (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = form.get("name").trim();
    if (!name) return;
    const next = {
      id: form.get("id").trim() || `NEW${patients.length + 1}`,
      name,
      time: "Walk-In",
      type: form.get("type"),
      assigned: form.get("doctor") ? "With Doctor" : "Check-In",
    };
    setPatients((current) => [next, ...current]);
    setSuccess(`${name} was added to the queue.`);
  };

  const closeModal = () => setModal(null);

  return (
    <div className="admin-dashboard" id="admin-dashboard">
      <style>{css}</style>
      <header className="admin-nav">
        <div className="admin-nav-inner">
          <a className="admin-logo" href="#admin-dashboard">
            <img src={headerLogo} alt="" />
            <span><strong>Smart<em>Clinic</em></strong><small>Kahimsug Clinic</small></span>
          </a>
          
          <div className="admin-profile">
            <div className="admin-avatar">
              {(currentUser?.name || "S")
                .charAt(0)
                .toUpperCase()}
            </div>

            <div className="admin-profile-copy">
              <strong>
                {currentUser?.name || "Staff"}
              </strong>

              <small>
                {currentUser?.role
                  ? currentUser.role.charAt(0).toUpperCase() +
                    currentUser.role.slice(1)
                  : "Staff"}
              </small>
            </div>

            <button
              type="button"
              className="admin-logout"
              onClick={onLogout}
            >
              Log out
            </button>
          </div>

        </div>
      </header>

      <main className="admin-content">
        {activeView === "dashboard" && (
          <>
            <div className="admin-welcome">
              <div><p>Administration</p><h1>Admin Dashboard</h1></div>
              <span>{new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}</span>
            </div>

            <section className="admin-stats" aria-label="Clinic queue summary">
              <button type="button" onClick={() => setActiveView("queue")}><strong>{patients.length}</strong><span>Today's waits</span></button>
              <button type="button" onClick={() => setActiveView("queue")}><strong>{patients.filter((p) => p.assigned === "With Doctor").length}</strong><span>Waiting now</span></button>
              <button type="button" onClick={() => setActiveView("queue")}><strong>{patients.filter((p) => p.assigned !== "Check-In").length}</strong><span>Doctor's on duty</span></button>
            </section>

            <section className="admin-grid">
              <div className="admin-card">
                <h2>Quick actions</h2>
                <div className="quick-actions">
                  <button type="button" onClick={() => setActiveView("queue")}><Icon name="queue" /><span>Check-in queue</span><b>›</b></button>
                  <button type="button" onClick={() => openModal("schedule")}><Icon name="calendar" /><span>Manage schedule</span><b>›</b></button>
                  <button type="button" onClick={() => openModal("staff")}><Icon name="staff" /><span>Create staff account</span><b>›</b></button>
                  <button type="button" onClick={() => openModal("patient")}><Icon name="patient" /><span>Add patient</span><b>›</b></button>
                  <button type="button" onClick={() => openModal("document")}><Icon name="document" /><span>Create documentation</span><b>›</b></button>
                  <button type="button" onClick={() => setActiveView("documents")}><Icon name="file" /><span>Patient documents</span><b>›</b></button>
                </div>
              </div>

              <div className="admin-card doctors-card">
                <h2>Doctors on duty today</h2>
                <div className="doctor-row"><span className="doctor-avatar">DB</span><div><strong>Dr. Brylle Banguil</strong><small>General Consultation</small></div><b>Available</b></div>
              </div>
            </section>
          </>
        )}

        {activeView === "queue" && (
          <section className="admin-panel">
            <button type="button" className="back-button" onClick={() => setActiveView("dashboard")}>← Back</button>
            <div className="panel-heading"><div><p>Patient queue</p><h1>Today's patients</h1></div><button type="button" className="primary-action" onClick={() => openModal("patient")}>+ Add patient</button></div>
            <div className="search-box"><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by ID or name" aria-label="Search patients" /><span>⌕</span></div>
            <div className="patient-list">
              {filteredPatients.map((patient) => (
                <article className="patient-row" key={patient.id}>
                  <div><strong>{patient.name}</strong><small>{patient.id}</small></div>
                  <span className="patient-time">{patient.time}</span>
                  <span className="patient-type">{patient.type}</span>
                  <button type="button" className={patient.assigned === "With Doctor" ? "status doctor" : "status"} onClick={() => openModal("patientInfo", patient)}>
                    {patient.assigned}
                  </button>
                </article>
              ))}
            </div>
          </section>
        )}

        {activeView === "documents" && (
          <section className="admin-panel">
            <button type="button" className="back-button" onClick={() => setActiveView("dashboard")}>← Back</button>
            <div className="panel-heading"><div><p>Medical records</p><h1>Documents</h1></div><button type="button" className="primary-action" onClick={() => openModal("document")}>+ Create document</button></div>
            <div className="search-box"><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search ID or name" aria-label="Search documents" /><span>⌕</span></div>
            <div className="document-list">
              {filteredDocuments.map((document) => (
                <article className="document-row" key={document.id}>
                  <div><strong>{document.name}</strong><small>{document.date} · {document.time}</small></div>
                  <span className="document-type">{document.type}</span>
                  <button type="button" onClick={() => openModal("documentView", document)}>View</button>
                </article>
              ))}
            </div>
          </section>
        )}
      </main>

      {modal && (
        <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && closeModal()}>
          <section className="admin-modal" role="dialog" aria-modal="true" aria-label={modal === "patient" ? "Add patient" : "Administration form"}>
            <button type="button" className="modal-close" aria-label="Close" onClick={closeModal}>×</button>
            {success ? (
              <div className="success-state"><span>✓</span><h2>{success}</h2><button type="button" onClick={closeModal}>Done</button></div>
            ) : modal === "patient" ? (
              <>
                <p className="modal-kicker">Patient registration</p><h2>Add patient</h2>
                <form className="admin-form" onSubmit={savePatient}>
                  <label>Full name<input name="name" placeholder="Enter full name" required /></label>
                  <label>Patient type<select name="type"><option>Student</option><option>Personnel</option><option>Visitor</option></select></label>
                  <label>ID number<input name="id" placeholder="Enter ID number" /></label>
                  <label>Contact number<input name="phone" placeholder="Enter contact number" /></label>
                  <label>Reason for visit<input name="reason" placeholder="Enter reason for visit" /></label>
                  <label>Assign to<select name="doctor"><option value="">Next available</option><option>Dr. Banguil</option><option>Dr. Nurse</option></select></label>
                  <div className="form-actions"><button type="button" onClick={closeModal}>Cancel</button><button type="submit" className="save">Save</button></div>
                </form>
              </>
            ) : modal === "document" ? (
              <>
                <p className="modal-kicker">Medical record</p><h2>Create documentation</h2>
                <form className="admin-form" onSubmit={(event) => {
                  event.preventDefault();
                  const form = new FormData(event.currentTarget);
                  setDocuments((current) => [{ id: Date.now(), name: form.get("name"), date: new Date().toLocaleDateString(), time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }), type: form.get("type") }, ...current]);
                  setSuccess("Documentation was created.");
                }}>
                  <label>Patient name<input name="name" placeholder="Enter patient name" required /></label>
                  <label>Patient type<select name="type"><option>Student</option><option>Personnel</option><option>Visitor</option></select></label>
                  <label>Visit notes<textarea name="notes" placeholder="Enter consultation notes" /></label>
                  <div className="form-actions"><button type="button" onClick={closeModal}>Cancel</button><button type="submit" className="save">Save</button></div>
                </form>
              </>
            ) : modal === "schedule" ? (
              <>
                <p className="modal-kicker">Clinic operations</p><h2>Manage schedule</h2>
                <form className="admin-form" onSubmit={(event) => { event.preventEvent?.(); event.preventDefault(); setSuccess("Clinic schedule was updated."); }}>
                  <label>Opening time<input type="time" defaultValue="08:00" /></label>
                  <label>Closing time<input type="time" defaultValue="17:00" /></label>
                  <label>Active days<select defaultValue="Monday to Friday"><option>Monday to Friday</option><option>Monday to Saturday</option></select></label>
                  <div className="form-actions"><button type="button" onClick={closeModal}>Cancel</button><button type="submit" className="save">Save</button></div>
                </form>
              </>
            ) : modal === "staff" ? (
              <>
                <p className="modal-kicker">Clinic accounts</p><h2>Create staff account</h2>
                <form className="admin-form" onSubmit={(event) => { event.preventDefault(); setSuccess("Staff account was created."); }}>
                  <label>Full name<input required placeholder="Enter staff name" /></label>
                  <label>Staff role<select><option>Secretary</option><option>Nurse</option><option>Doctor</option></select></label>
                  <label>Email address<input type="email" required placeholder="Enter email address" /></label>
                  <div className="form-actions"><button type="button" onClick={closeModal}>Cancel</button><button type="submit" className="save">Create</button></div>
                </form>
              </>
            ) : (
              <div className="document-view"><p className="modal-kicker">Patient record</p><h2>{typeof modal === "string" ? "Patient details" : "Document"}</h2></div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

const css = `
@import url('https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap');
.admin-dashboard { --navy:#0c2d57; --blue:#0b72e7; --line:#dde6f1; --muted:#64748b; min-height:100vh; background:#f3f7fc; color:#1b1d21; font:400 15px/1.5 'Poppins',system-ui,sans-serif; }
.admin-dashboard * { box-sizing:border-box; }
.admin-nav { height:78px; background:#fff; border-bottom:1px solid var(--line); }
.admin-nav-inner { max-width:1180px; height:100%; margin:auto; padding:0 24px; display:flex; align-items:center; justify-content:space-between; }
.admin-logo { display:flex; align-items:center; gap:10px; color:var(--navy); text-decoration:none; }
.admin-logo img { width:54px; height:54px; object-fit:contain; }
.admin-logo span { display:flex; flex-direction:column; line-height:1.05; }
.admin-logo strong { font-size:1.45rem; }.admin-logo em { color:#d89b00; font-style:normal; }.admin-logo small { margin-top:4px; font-size:.78rem; }
.admin-profile { display:flex; align-items:center; gap:9px; }.admin-avatar { width:38px; height:38px; display:grid; place-items:center; border-radius:50%; background:var(--navy); color:#fff; font-weight:700; }
.admin-profile-copy { display:flex; flex-direction:column; }.admin-profile-copy small { color:#087b4b; font-weight:600; }
.admin-logout { margin-left:4px; padding:7px 12px; border:1px solid #efb2a8; border-radius:8px; background:#fff; color:#b3261e; cursor:pointer; }
.admin-content { max-width:1180px; margin:auto; padding:32px 24px 56px; }
.admin-welcome { display:flex; align-items:end; justify-content:space-between; margin-bottom:20px; }.admin-welcome p,.panel-heading p { margin:0; color:var(--muted); font-size:.78rem; text-transform:uppercase; letter-spacing:.08em; }.admin-welcome h1,.panel-heading h1 { margin:2px 0 0; color:var(--navy); }.admin-welcome>span { color:var(--muted); }
.admin-stats { display:grid; grid-template-columns:repeat(3,1fr); gap:16px; margin-bottom:20px; }.admin-stats button { min-height:110px; border:1px solid var(--line); border-radius:16px; background:#fff; color:var(--navy); cursor:pointer; }.admin-stats button:hover { border-color:#93bdf0; transform:translateY(-1px); }.admin-stats strong { display:block; color:#087b4b; font-size:2rem; line-height:1; }.admin-stats span { display:block; margin-top:8px; color:var(--muted); font-size:.85rem; font-weight:600; }
.admin-grid { display:grid; grid-template-columns:minmax(0,1.5fr) minmax(280px,.7fr); gap:20px; }.admin-card { padding:24px; border:1px solid var(--line); border-radius:16px; background:#fff; }.admin-card h2 { margin:0 0 16px; color:var(--navy); font-size:1.1rem; }
.quick-actions { display:grid; grid-template-columns:1fr 1fr; gap:10px; }.quick-actions button { height:62px; display:flex; align-items:center; gap:10px; padding:10px 14px; border:1px solid #cfe5d7; border-radius:10px; background:#fff; color:var(--navy); text-align:left; font-weight:600; cursor:pointer; }.quick-actions button:hover { background:#f2fbf5; border-color:#7edc9d; }.quick-actions svg { width:22px; height:22px; fill:none; stroke:#087b4b; stroke-width:1.7; }.quick-actions span { flex:1; }.quick-actions b { color:#087b4b; font-size:1.3rem; }
.doctor-row { display:flex; align-items:center; gap:10px; }.doctor-avatar { width:42px; height:42px; display:grid; place-items:center; border-radius:50%; background:#eef6ff; color:var(--blue); font-weight:700; }.doctor-row div { display:flex; flex:1; flex-direction:column; }.doctor-row small { color:var(--muted); }.doctor-row>b { padding:4px 10px; border-radius:20px; background:#c9f7d9; color:#087b4b; font-size:.72rem; }
.admin-panel { min-height:620px; padding:24px; border:1px solid var(--line); border-radius:16px; background:#fff; }.back-button { padding:6px 0; border:0; background:none; color:var(--muted); font-weight:600; cursor:pointer; }.panel-heading { display:flex; align-items:end; justify-content:space-between; margin:12px 0 18px; }.primary-action { padding:9px 14px; border:0; border-radius:8px; background:var(--blue); color:#fff; font-weight:600; cursor:pointer; }
.search-box { height:44px; display:flex; align-items:center; margin-bottom:12px; border:1.5px solid #b8cce5; border-radius:22px; overflow:hidden; }.search-box input { flex:1; height:100%; border:0; outline:0; padding:0 16px; font:inherit; }.search-box span { width:42px; color:var(--navy); text-align:center; font-size:1.2rem; }
.patient-list,.document-list { border-top:1px solid #edf1f5; }.patient-row,.document-row { min-height:82px; display:grid; grid-template-columns:minmax(180px,1fr) 120px 110px 120px; align-items:center; gap:10px; border-bottom:1px solid #edf1f5; }.patient-row>div,.document-row>div { display:flex; flex-direction:column; }.patient-row small,.document-row small { color:var(--muted); }.patient-time { color:var(--muted); }.patient-type,.document-type { justify-self:start; padding:3px 9px; border-radius:20px; background:#edf5ff; color:var(--navy); font-size:.72rem; font-weight:600; }.status { justify-self:end; padding:5px 10px; border:1px solid #9edfb3; border-radius:20px; background:#eafaf0; color:#087b4b; font-size:.72rem; font-weight:600; }.status.doctor { border-color:#f1cb71; background:#fff2c7; color:#9a6800; }.document-row { grid-template-columns:minmax(180px,1fr) 110px 80px; }.document-row button { justify-self:end; padding:6px 14px; border:0; border-radius:8px; background:#bff0d1; color:#087b4b; font-weight:600; }
.admin-modal-backdrop { position:fixed; inset:0; z-index:100; display:grid; place-items:center; padding:20px; background:rgba(12,45,87,.48); }.admin-modal { position:relative; width:min(520px,100%); max-height:calc(100vh - 40px); overflow-y:auto; padding:26px; border-radius:16px; background:#fff; box-shadow:0 24px 60px rgba(12,45,87,.24); }.modal-close { position:absolute; top:10px; right:12px; width:34px; height:34px; border:0; border-radius:50%; background:#eef3f8; color:var(--navy); font-size:22px; cursor:pointer; }.modal-kicker { margin:0 0 2px; color:var(--muted); font-size:.75rem; text-transform:uppercase; letter-spacing:.08em; }.admin-modal h2 { margin:0 0 18px; color:var(--navy); }.admin-form { display:grid; gap:12px; }.admin-form label { display:grid; gap:6px; color:var(--navy); font-size:.78rem; font-weight:600; }.admin-form input,.admin-form select,.admin-form textarea { width:100%; height:42px; border:1.5px solid #d5deea; border-radius:8px; padding:0 12px; background:#fff; color:var(--navy); font:400 .88rem 'Poppins',system-ui,sans-serif; }.admin-form textarea { height:90px; resize:vertical; padding-top:10px; }.form-actions { display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-top:6px; }.form-actions button { height:42px; border:0; border-radius:8px; background:#eef3f8; color:var(--navy); font-weight:600; cursor:pointer; }.form-actions .save { background:#087b4b; color:#fff; }.success-state { min-height:260px; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; }.success-state span { width:70px; height:70px; display:grid; place-items:center; border:2px solid #19a65b; border-radius:50%; color:#19a65b; font-size:2.4rem; }.success-state h2 { max-width:340px; margin:18px 0; }.success-state button { padding:9px 28px; border:0; border-radius:8px; background:var(--blue); color:#fff; font-weight:600; }
@media (max-width:800px) { .admin-nav-inner { padding:0 16px; }.admin-profile-copy { display:none; }.admin-content { padding:20px 16px 40px; }.admin-welcome>span { display:none; }.admin-stats { grid-template-columns:repeat(3,1fr); gap:8px; }.admin-stats button { min-height:92px; }.admin-grid { grid-template-columns:1fr; }.quick-actions { grid-template-columns:1fr; }.patient-row { grid-template-columns:minmax(150px,1fr) 80px 90px; }.patient-row .patient-time { display:none; }.admin-panel { padding:16px; }.document-row { grid-template-columns:minmax(140px,1fr) 70px 60px; } }
`;
