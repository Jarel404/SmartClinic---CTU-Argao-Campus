import { useState } from "react";
import { runAction } from "./ActionStatus";
import { confirmAction } from "./ConfirmDialog";
import { css as drCss, Modal, RefreshButton, SheetFrame, issuedDay, stamp } from "./DocumentRequestViews";
import { PersonAvatar } from "./Avatars";
import { Empty } from "./StaffShared";
import { sendJson, useApi } from "./clinicApi";

/* Medical clearance for enrollees.
   NurseClearancePanel: open a clearance for a student and tick the requirements handed in.
   DoctorClearancePanel: decide on the clearances the nurse sent (fit, fit with remarks, not cleared yet).
   IssuedClearancesPanel: the secretary prints issued certificates.
   PatientClearances: the student follows the progress and prints the certificate. */

const css = `
.mc-open { display:grid; grid-template-columns:minmax(0,1.2fr) minmax(0,2fr) auto; gap:12px; align-items:end; }
@media (max-width:760px) { .mc-open { grid-template-columns:minmax(0,1fr); } }
.mc-bar { height:6px; border-radius:6px; background:#dbe7f6; overflow:hidden; }
.mc-bar span { display:block; height:100%; background:#0b72e7; transition:width .3s; }
.mc-bar.full span { background:#14a05a; }
.mc-count { margin:0; color:#5b6b80; font-size:.76rem; }
.dr-chip.screening { background:#eef2f7; color:#4a5565; } .dr-chip.ready { background:#e2efff; color:#0a4fa0; }
.dr-chip.fit { background:#dff5e7; color:#14663a; } .dr-chip.fit_with_remarks { background:#fff4d6; color:#7a5200; }
.dr-chip.not_cleared { background:#fde4e1; color:#8a2a1f; }
.mc-checks { display:grid; gap:6px; margin:0; padding:0; list-style:none; }
.mc-checks label { display:flex; gap:10px; align-items:flex-start; padding:8px 10px; border:1px solid #dbe5f2; border-radius:10px; background:#fff; font-weight:500; color:#12315c; cursor:pointer; }
.mc-checks input { flex:none; width:18px; height:18px; margin:1px 0 0; accent-color:#0b72e7; }
.mc-checks.read label { cursor:default; }
.mc-radios { display:grid; gap:8px; }
.mc-radios label { display:flex; gap:10px; align-items:flex-start; padding:10px 12px; border:1.5px solid #c7d6ea; border-radius:10px; background:#fff; cursor:pointer; font-weight:500; }
.mc-radios label:has(input:checked) { border-color:#0b72e7; background:#eef6ff; }
.mc-radios input { flex:none; width:auto; margin:3px 0 0; accent-color:#0b72e7; }
.mc-radios b { display:block; color:#0c2d57; font-size:.86rem; }
.mc-radios small { color:#5b6b80; font-size:.76rem; font-weight:400; }
.mc-steps { display:flex; gap:6px; flex-wrap:wrap; margin:0; padding:0; list-style:none; }
.mc-steps li { padding:3px 10px; border-radius:20px; background:#eef2f7; color:#5b6b80; font-size:.72rem; font-weight:700; }
.mc-steps li.on { background:#0b72e7; color:#fff; } .mc-steps li.done { background:#dff5e7; color:#14663a; }
.mc-result { display:inline-block; padding:4px 14px; border:2px solid #111; font:700 1rem Georgia, serif; letter-spacing:.04em; text-transform:uppercase; }
.dr-form .mc-checks label, .dr-form .mc-radios label { display:flex; align-items:flex-start; gap:10px; }
.dr-form .mc-checks input, .dr-form .mc-radios input { flex:none; width:18px; height:18px; padding:0; border:0; box-shadow:none; }
.mc-list { margin:6px 0 12px; padding-left:20px; }
`;

const groupsOf = (data) => data?.groups || [];

function Progress({ item }) {
  const full = item.missing.length === 0;
  return (
    <>
      <div className={`mc-bar${full ? " full" : ""}`} role="progressbar" aria-valuemin={0} aria-valuemax={item.items.length}
        aria-valuenow={item.received.length} aria-label="Requirements received">
        <span style={{ width: `${(item.received.length / item.items.length) * 100}%` }} />
      </div>
      <p className="mc-count">
        {full ? "All requirements received" : `${item.received.length} of ${item.items.length} requirements received`}
      </p>
    </>
  );
}

function StatusChip({ item }) {
  if (item.status === "issued") return <span className={`dr-chip ${item.decision}`}>{item.decisionLabel}</span>;
  return <span className={`dr-chip ${item.status}`}>{item.status === "ready" ? "With the doctor" : "Collecting requirements"}</span>;
}

function Who({ item }) {
  return (
    <p className="dr-line">
      <b>{item.course || "Course not set"}{item.yearLevel ? ` · ${item.yearLevel}` : ""}</b> · School year {item.schoolYear} · {item.groupLabel}
    </p>
  );
}

// ------------------------------------------------------------------ nurse

function ChecklistForm({ token, item, groups, onDone, onClose }) {
  const [group, setGroup] = useState(item.group);
  const [ticked, setTicked] = useState(item.received);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const items = groups.find((g) => g.key === group)?.items || item.items;
  const kept = ticked.filter((x) => items.includes(x));
  const complete = kept.length === items.length;

  const save = async (event, send) => {
    event.preventDefault();
    const notes = String(new FormData(event.currentTarget.form || event.currentTarget).get("notes") || "").trim();
    if (send) {
      const yes = await confirmAction({
        title: "Send to the doctor?",
        message: `${item.patientName}'s requirements are complete. You can't change the checklist after sending.`,
        confirmLabel: "Yes, send",
      });
      if (!yes) return;
    }
    setBusy(true); setProblem("");
    try {
      await runAction({ pending: send ? "Sending to the doctor..." : "Saving...", success: send ? "Sent to the doctor" : "Checklist saved" }, async () => {
        await sendJson(token, `clearances/${item.id}/checklist`, "PUT", { group, received: kept, notes });
        if (send) await sendJson(token, `clearances/${item.id}/send`, "POST", {});
      });
      onDone();
    } catch (failure) {
      setProblem(failure.message);
    } finally { setBusy(false); }
  };

  return (
    <Modal title="Check the requirements" intro={`${item.patientName} · ID ${item.patientId}`} onClose={onClose}>
      <form className="dr-form" noValidate onSubmit={(event) => save(event, false)}>
        <label>Student's group
          <select value={group} onChange={(event) => setGroup(event.target.value)}>
            {groups.map((g) => <option key={g.key} value={g.key}>{g.label}</option>)}
          </select>
        </label>
        <div className="dr-field">
          <span className="dr-label">Tick what the student handed in ({kept.length} of {items.length})</span>
          <ul className="mc-checks">
            {items.map((name) => (
              <li key={name}>
                <label>
                  <input type="checkbox" checked={ticked.includes(name)}
                    onChange={() => setTicked(ticked.includes(name) ? ticked.filter((x) => x !== name) : [...ticked, name])} />
                  <span>{name}</span>
                </label>
              </li>
            ))}
          </ul>
          {groups.find((g) => g.key === group)?.note && <span className="dr-hint">{groups.find((g) => g.key === group).note}</span>}
        </div>
        <label>Notes (optional)<textarea name="notes" maxLength={300} defaultValue={item.notes} placeholder="Example: X-ray result is from an accredited lab." /></label>
        {problem && <p className="dr-err" role="alert">{problem}</p>}
        <div className="dr-modal-actions">
          <button type="button" className="dr-btn ghost" onClick={onClose}>Back</button>
          <button type="submit" className="dr-btn ghost" disabled={busy}>Save</button>
          <button type="button" className="dr-btn" disabled={busy || !complete}
            title={complete ? "" : "Tick every requirement first"} onClick={(event) => save(event, true)}>Send to doctor</button>
        </div>
      </form>
    </Modal>
  );
}

export function NurseClearancePanel({ token }) {
  const { data, error, refresh, refreshing, reload } = useApi(token, "clearances", { every: 15000 });
  const req = useApi(token, "clearance-requirements");
  const [editing, setEditing] = useState(null);
  const [sheet, setSheet] = useState(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState("screening");
  const all = data?.clearances || [];
  const groups = groupsOf(req.data);
  const shown = all.filter((c) => c.status === filter);

  const open = async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    const idNumber = String(values.idNumber || "").trim();
    if (!idNumber) { setProblem("Type the student's ID number."); return; }
    setBusy(true); setProblem("");
    try {
      const opened = await runAction({ pending: "Opening the clearance..." }, () => sendJson(token, "clearances", "POST", { idNumber, group: values.group || "general" }));
      form.reset();
      reload();
      setFilter(opened.status);
      if (opened.status === "screening") setEditing(opened);
    } catch (failure) {
      setProblem(failure.message);
    } finally { setBusy(false); }
  };

  return (
    <section className="ad-view ad-card ad-panel" key="clearance-nurse">
      <style>{drCss}</style><style>{css}</style>
      <div className="ad-heading">
        <div><p className="ad-kicker">Enrollment</p><h1>Medical clearance</h1></div>
        <RefreshButton onClick={refresh} busy={refreshing} />
      </div>
      <p className="ad-muted">Open a clearance for a student, tick the requirements they hand in, then send it to the doctor.</p>
      {error && <p className="ad-error" role="alert">{error}</p>}

      <form className="dr-form mc-open" onSubmit={open} noValidate style={{ marginTop: 12 }}>
        <label>Student ID number<input name="idNumber" placeholder="CTU-2026-0001" maxLength={40} /></label>
        <label>Group
          <select name="group" defaultValue="general">
            {(groups.length ? groups : [{ key: "general", label: "Freshmen, shiftees, transferees and returnees" }]).map((g) => <option key={g.key} value={g.key}>{g.label}</option>)}
          </select>
        </label>
        <button type="submit" className="dr-btn" disabled={busy}>Open</button>
      </form>
      {problem && <p className="dr-err" role="alert">{problem}</p>}

      <div className="dr-tabs" role="group" aria-label="Filter">
        {[["screening", "Collecting"], ["ready", "With the doctor"], ["issued", "Issued"]].map(([key, label]) => (
          <button type="button" key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>
            {label} ({all.filter((c) => c.status === key).length})
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <Empty icon="file">{filter === "screening" ? "Nothing being collected. Open one above using a student's ID number." : filter === "ready" ? "Nothing is waiting for the doctor." : "No certificate has been issued yet."}</Empty>
      ) : (
        <ul className="dr-list">
          {shown.map((item) => (
            <li key={item.id} className="dr-item">
              <div className="dr-top"><strong className="dr-who"><PersonAvatar token={token} idNumber={item.patientId} name={item.patientName} size={34} /><span>{item.patientName} <small>{item.patientId}</small></span></strong><StatusChip item={item} /></div>
              <Who item={item} />
              <Progress item={item} />
              {item.missing.length > 0 && item.status === "screening" && <p className="dr-line"><b>Still needed:</b> {item.missing.join(", ")}</p>}
              <div className="dr-actions">
                {item.status === "screening" && <button type="button" className="dr-btn small" onClick={() => setEditing(item)}>Check requirements</button>}
                {item.status === "issued" && <button type="button" className="dr-btn small" onClick={() => setSheet(item)}>View and print</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {editing && groups.length > 0 && (
        <ChecklistForm token={token} item={editing} groups={groups} onClose={() => setEditing(null)}
          onDone={() => { setEditing(null); reload(); }} />
      )}
      {sheet && <ClearanceSheet item={sheet} onClose={() => setSheet(null)} />}
    </section>
  );
}

// ----------------------------------------------------------------- doctor

const CHOICES = [
  ["fit", "Fit", "Cleared for enrollment with no conditions."],
  ["fit_with_remarks", "Fit, with remarks", "Cleared, but the student must follow your advice."],
  ["not_cleared", "Not cleared yet", "The student needs follow-up before being cleared."],
];

function DecideForm({ token, item, onDone, onClose }) {
  const [choice, setChoice] = useState("fit");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    const remarks = String(new FormData(event.currentTarget).get("remarks") || "").trim();
    if (choice !== "fit" && !remarks) { setProblem("Write the remarks, so the student knows what to do next."); return; }
    const label = CHOICES.find(([key]) => key === choice)[1];
    const yes = await confirmAction({
      title: "Issue the clearance?",
      message: `${item.patientName} will be marked "${label}". This can't be changed afterwards.`,
      confirmLabel: "Yes, issue it", tone: choice === "not_cleared" ? "danger" : undefined,
    });
    if (!yes) return;
    setBusy(true); setProblem("");
    try {
      await runAction({ pending: "Issuing the clearance...", success: "Clearance issued" }, () => sendJson(token, `clearances/${item.id}/decide`, "POST", { decision: choice, remarks }));
      onDone();
    } catch (failure) {
      setProblem(failure.message);
    } finally { setBusy(false); }
  };

  return (
    <Modal title="Medical clearance" intro={`${item.patientName} · ID ${item.patientId}`} onClose={onClose}>
      <form className="dr-form" onSubmit={submit} noValidate>
        <Who item={item} />
        <div className="dr-field">
          <span className="dr-label">Requirements checked by {item.checkedBy || "the nurse"}</span>
          <ul className="mc-checks read">
            {item.items.map((name) => (
              <li key={name}><label><input type="checkbox" checked={item.received.includes(name)} readOnly disabled /><span>{name}</span></label></li>
            ))}
          </ul>
          {item.notes && <span className="dr-hint">Nurse's note: {item.notes}</span>}
        </div>
        <div className="dr-field">
          <span className="dr-label">Your decision</span>
          <div className="mc-radios" role="radiogroup" aria-label="Decision">
            {CHOICES.map(([key, label, hint]) => (
              <label key={key}>
                <input type="radio" name="decision" value={key} checked={choice === key} onChange={() => setChoice(key)} />
                <span><b>{label}</b><small>{hint}</small></span>
              </label>
            ))}
          </div>
        </div>
        <label>{choice === "fit" ? "Remarks (optional)" : "Remarks (required)"}
          <textarea name="remarks" maxLength={500} placeholder="Example: Re-check blood pressure in one month." />
        </label>
        {problem && <p className="dr-err" role="alert">{problem}</p>}
        <div className="dr-modal-actions">
          <button type="button" className="dr-btn ghost" onClick={onClose}>Back</button>
          <button type="submit" className="dr-btn" disabled={busy}>Issue clearance</button>
        </div>
      </form>
    </Modal>
  );
}

export function useWaitingClearances(token) {
  const { data } = useApi(token, "clearances", { every: 20000 });
  return (data?.clearances || []).filter((c) => c.status === "ready").length;
}

export function DoctorClearancePanel({ token }) {
  const { data, error, refresh, refreshing, reload } = useApi(token, "clearances", { every: 15000 });
  const [filter, setFilter] = useState("ready");
  const [deciding, setDeciding] = useState(null);
  const [sheet, setSheet] = useState(null);
  const all = data?.clearances || [];
  const shown = all.filter((c) => c.status === filter);

  return (
    <section className="ad-view ad-card ad-panel" key="clearance-doctor">
      <style>{drCss}</style><style>{css}</style>
      <div className="ad-heading">
        <div><p className="ad-kicker">Enrollment</p><h1>Medical clearance</h1></div>
        <RefreshButton onClick={refresh} busy={refreshing} />
      </div>
      <p className="ad-muted">The nurse sends a student here once every requirement is in. Decide, and the student gets a printable certificate.</p>
      {error && <p className="ad-error" role="alert">{error}</p>}
      <div className="dr-tabs" role="group" aria-label="Filter">
        {[["ready", "Waiting for you"], ["issued", "Issued"]].map(([key, label]) => (
          <button type="button" key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>
            {label} ({all.filter((c) => c.status === key).length})
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <Empty icon="file">{filter === "ready" ? "Nothing is waiting for your decision." : "No certificate has been issued yet."}</Empty>
      ) : (
        <ul className="dr-list">
          {shown.map((item) => (
            <li key={item.id} className="dr-item">
              <div className="dr-top"><strong className="dr-who"><PersonAvatar token={token} idNumber={item.patientId} name={item.patientName} size={34} /><span>{item.patientName} <small>{item.patientId}</small></span></strong><StatusChip item={item} /></div>
              <Who item={item} />
              {item.status === "ready"
                ? <p className="dr-count mc-count">Sent {stamp(item.sentAt)} by {item.checkedBy || "the nurse"}</p>
                : <p className="dr-line"><b>Issued</b> {stamp(item.decidedAt)} by {item.decidedBy}{item.remarks ? ` · ${item.remarks}` : ""}</p>}
              <div className="dr-actions">
                {item.status === "ready" && <button type="button" className="dr-btn small" onClick={() => setDeciding(item)}>Review and decide</button>}
                {item.status === "issued" && <button type="button" className="dr-btn small" onClick={() => setSheet(item)}>View and print</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {deciding && <DecideForm token={token} item={deciding} onClose={() => setDeciding(null)} onDone={() => { setDeciding(null); reload(); }} />}
      {sheet && <ClearanceSheet item={sheet} onClose={() => setSheet(null)} />}
    </section>
  );
}

// -------------------------------------------------------------- secretary

export function IssuedClearancesPanel({ token }) {
  const { data, error, refresh, refreshing } = useApi(token, "clearances", { every: 20000 });
  const [query, setQuery] = useState("");
  const [sheet, setSheet] = useState(null);
  const all = data?.clearances || [];
  const q = query.trim().toLowerCase();
  const shown = all.filter((c) => !q || `${c.patientName} ${c.patientId} ${c.reference}`.toLowerCase().includes(q));

  return (
    <section className="ad-view ad-card ad-panel" key="clearance-issued" style={{ marginTop: 16 }}>
      <style>{drCss}</style><style>{css}</style>
      <div className="ad-heading">
        <div><p className="ad-kicker">Counter service</p><h1>Medical clearances</h1></div>
        <RefreshButton onClick={refresh} busy={refreshing} />
      </div>
      <p className="ad-muted">Certificates already decided by the doctor. Print one when the student comes to the counter.</p>
      {error && <p className="ad-error" role="alert">{error}</p>}
      <div className="dr-form" style={{ marginTop: 12 }}>
        <label>Find a student or reference
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Name, ID number or MC-2026-00012" />
        </label>
      </div>
      {shown.length === 0 ? (
        <Empty icon="file">{all.length === 0 ? "No clearance has been issued yet." : "No clearance matches your search."}</Empty>
      ) : (
        <ul className="dr-list">
          {shown.map((item) => (
            <li key={item.id} className="dr-item">
              <div className="dr-top"><strong className="dr-who"><PersonAvatar token={token} idNumber={item.patientId} name={item.patientName} size={34} /><span>{item.patientName} <small>{item.reference}</small></span></strong><StatusChip item={item} /></div>
              <Who item={item} />
              <p className="dr-line"><b>Issued</b> {stamp(item.decidedAt)} by {item.decidedBy}</p>
              <div className="dr-actions"><button type="button" className="dr-btn small" onClick={() => setSheet(item)}>View and print</button></div>
            </li>
          ))}
        </ul>
      )}
      {sheet && <ClearanceSheet item={sheet} onClose={() => setSheet(null)} />}
    </section>
  );
}

// ---------------------------------------------------------------- student

export function PatientClearances({ token }) {
  const { data, error, loading, refresh, refreshing } = useApi(token, "me/clearances");
  const [sheet, setSheet] = useState(null);
  const items = data?.clearances || [];

  return (
    <div className="dr-patient" style={{ marginTop: 16 }}>
      <style>{drCss}</style><style>{css}</style>
      <div className="dr-head">
        <h3>Medical clearance</h3>
        <RefreshButton onClick={refresh} busy={refreshing} />
      </div>
      {error && <p className="dr-err" role="alert">{error}</p>}
      {loading && !data ? (
        <p className="dr-hint" role="status">Loading your clearance...</p>
      ) : items.length === 0 ? (
        <p className="dr-hint">Your clearance starts when you hand in your medical requirements to the school nurse. Its progress will show here.</p>
      ) : (
        <ul className="dr-list">
          {items.map((item) => (
            <li key={item.id} className="dr-item">
              <div className="dr-top"><strong>School year {item.schoolYear}</strong><StatusChip item={item} /></div>
              <ol className="mc-steps" aria-label="Progress">
                <li className={item.status === "screening" ? "on" : "done"}>1 Requirements</li>
                <li className={item.status === "ready" ? "on" : item.status === "issued" ? "done" : ""}>2 Doctor's review</li>
                <li className={item.status === "issued" ? "done" : ""}>3 Certificate</li>
              </ol>
              <Progress item={item} />
              {item.missing.length > 0 && item.status === "screening" && (
                <>
                  <p className="dr-line"><b>Still to hand in:</b></p>
                  <ul className="mc-list">{item.missing.map((name) => <li key={name}>{name}</li>)}</ul>
                </>
              )}
              {item.notes && item.status === "screening" && <p className="dr-note">Nurse's note: {item.notes}</p>}
              {item.status === "issued" && item.remarks && <p className="dr-note"><b>Doctor's remarks:</b> {item.remarks}</p>}
              {item.status === "issued" && (
                <div className="dr-actions"><button type="button" className="dr-btn small" onClick={() => setSheet(item)}>View and print</button></div>
              )}
            </li>
          ))}
        </ul>
      )}
      {sheet && <ClearanceSheet item={sheet} onClose={() => setSheet(null)} />}
    </div>
  );
}

// ------------------------------------------------------------ certificate

export function ClearanceSheet({ item, onClose }) {
  return (
    <SheetFrame label={`Medical clearance ${item.reference}`} title="Medical Clearance" reference={item.reference}
      issued={issuedDay(item.decidedAt)} verifyCode={item.verifyCode} onClose={onClose}>
      <style>{css}</style>
      <div className="dr-body">
        <p>To whom it may concern:</p>
        <p>This is to certify that <b>{item.patientName}</b> (ID No. {item.patientId})
          {item.course ? <>, <b>{item.course}{item.yearLevel ? `, ${item.yearLevel}` : ""}</b>,</> : null} was examined at the
          {" "}CTU Argao Campus Medical Clinic for School Year <b>{item.schoolYear}</b> and submitted the following medical requirements:</p>
        <ul className="mc-list">{item.received.map((name) => <li key={name}>{name}</li>)}</ul>
        <p>Result of the medical evaluation:</p>
        <p><span className="mc-result">{item.decisionLabel}</span></p>
        {item.remarks && <p><b>Remarks:</b> {item.remarks}</p>}
      </div>
      <div className="dr-sign">
        <span><b>{item.decidedBy}</b><br />Clinic Doctor</span>
      </div>
      <p className="dr-valid">Requirements checked by {item.checkedBy || "the clinic nurse"}, Clinic Nurse. Valid only with the official stamp and signature of the CTU Argao Campus Medical Clinic.</p>
    </SheetFrame>
  );
}
