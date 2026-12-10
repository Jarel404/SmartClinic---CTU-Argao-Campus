import QrCode from "./QrCode";
import { runAction } from "./ActionStatus";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import ctuLogo from "../assets/CTU Logo.png";
import { confirmAction } from "./ConfirmDialog";
import { PersonAvatar } from "./Avatars";
import { Empty } from "./StaffShared";
import { sendJson, useApi } from "./clinicApi";

/* Document requests.
   PatientDocumentRequests: a patient asks for an excuse slip or a referral letter (My Results > Documents).
   StaffRequestsPanel: the nurse (excuse slips) and the doctor (both) issue or decline them.
   IssuedDocumentsPanel: the secretary finds and prints a document that was already issued.
   DocumentSheet: the printable page. It never shows the patient's private reason. */

const TYPES = { excuse: "Excuse slip", referral: "Referral letter" };
const STATUS = { pending: "Pending", issued: "Issued", declined: "Declined", cancelled: "Cancelled" };
const today = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
const niceDate = (iso) =>
  iso ? new Date(`${String(iso).slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "";
const niceRange = (a, b) => (!a ? "" : !b || a === b ? niceDate(a) : `${niceDate(a)} to ${niceDate(b)}`);
// The server sends UTC time without a zone; show it in Philippine time.
export const issuedDay = (iso) => (iso ? new Date(`${String(iso).replace(" ", "T").slice(0, 19)}Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "Asia/Manila" }) : "");
export const stamp = (iso) => (iso ? new Date(`${String(iso).replace(" ", "T").slice(0, 19)}Z`).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" }) : "");

export const css = `
.dr-head { display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; margin-bottom:12px; }
.dr-head h3 { margin:0; font-size:1rem; color:#0c2d57; }
.dr-btn { min-height:40px; padding:0 16px; border:0; border-radius:10px; background:#0b72e7; color:#fff; font:600 .84rem 'Poppins', system-ui, sans-serif; cursor:pointer; white-space:nowrap; }
.dr-btn:hover { background:#095cb9; } .dr-btn:disabled { opacity:.6; cursor:default; }
.dr-btn.ghost { border:1px solid #c7d6ea; background:#fff; color:#0c2d57; } .dr-btn.ghost:hover { background:#f1f6fd; }
.dr-btn.red { border:1px solid #efb2a8; background:#fff; color:#b3261e; } .dr-btn.red:hover { background:#fdf0ee; }
.dr-refresh svg { width:15px; height:15px; margin-right:6px; vertical-align:-3px; }
.dr-refresh.spinning svg { animation:dr-turn .8s linear infinite; }
@keyframes dr-turn { to { transform:rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .dr-refresh.spinning svg { animation:none; } }
.dr-btn.small { min-height:34px; padding:0 12px; font-size:.8rem; }
.dr-list { margin:0; padding:0; list-style:none; display:grid; gap:10px; }
.dr-item { display:grid; gap:8px; padding:14px 16px; border:1px solid #dbe5f2; border-radius:14px; background:#fff; }
.dr-who { display:flex; align-items:center; gap:10px; }
.dr-top { display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap; }
.dr-top strong { color:#0c2d57; font-size:.92rem; }
.dr-top small { color:#5b6b80; font-size:.76rem; }
.dr-chip { display:inline-block; padding:2px 10px; border-radius:20px; font-size:.72rem; font-weight:700; }
.dr-chip.pending { background:#fff4d6; color:#7a5200; } .dr-chip.issued { background:#dff5e7; color:#14663a; }
.dr-chip.declined { background:#fde4e1; color:#8a2a1f; } .dr-chip.cancelled { background:#eceff3; color:#4a5565; }
.dr-line { margin:0; color:#33475f; font-size:.84rem; line-height:1.5; overflow-wrap:anywhere; }
.dr-line b { color:#0c2d57; }
.dr-note { margin:0; padding:8px 12px; border-radius:10px; background:#f1f6fd; color:#33475f; font-size:.82rem; }
.dr-warn { margin:0; padding:8px 12px; border-radius:10px; background:#fff4d6; color:#7a5200; font-size:.8rem; font-weight:600; }
.dr-actions { display:flex; gap:8px; flex-wrap:wrap; }
.dr-tabs { display:flex; gap:8px; margin:6px 0 14px; }
.dr-tabs button { min-height:36px; padding:0 14px; border:1px solid #c7d6ea; border-radius:20px; background:#fff; color:#0c2d57; font:600 .8rem 'Poppins', system-ui, sans-serif; cursor:pointer; }
.dr-tabs button[aria-pressed="true"] { border-color:#0b72e7; background:#0b72e7; color:#fff; }
.dr-form { display:grid; gap:12px; margin:0 0 16px; padding:16px; border:1px solid #cfe0f7; border-radius:14px; background:#f6faff; }
.dr-field { display:grid; gap:6px; }
.dr-label { font-size:.78rem; font-weight:600; color:#12315c; }
.dr-form label { display:grid; gap:4px; font-size:.78rem; font-weight:600; color:#12315c; }
.dr-form input, .dr-form select, .dr-form textarea { width:100%; min-width:0; padding:10px 12px; border:1.5px solid #c7d6ea; border-radius:8px; background:#fff; font:400 .86rem 'Poppins', system-ui, sans-serif; color:#1b1d21; }
.dr-form textarea { min-height:84px; resize:vertical; }
.dr-form input:focus, .dr-form select:focus, .dr-form textarea:focus { outline:none; border-color:#0b72e7; box-shadow:0 0 0 3px #0b72e733; }
.dr-row { display:grid; grid-template-columns:repeat(2, minmax(0,1fr)); gap:12px; }
.dr-row > label { min-width:0; }
.dr-err { margin:0; color:#9b1c1c; font-size:.82rem; font-weight:600; }
.dr-hint { margin:0; color:#5b6b80; font-size:.76rem; font-weight:400; }
.dr-overlay, .dr-overlay *, .dr-overlay *::before, .dr-overlay *::after,
.dr-sheet-wrap, .dr-sheet-wrap *, .dr-patient, .dr-patient * { box-sizing:border-box; }
.dr-overlay { position:fixed; inset:0; z-index:1500; display:grid; place-items:center; padding:16px; background:rgba(12,45,87,.45); overflow:auto; }
.dr-modal { width:min(520px, 100%); max-height:calc(100vh - 32px); overflow-x:hidden; overflow-y:auto; font-family:'Poppins', system-ui, sans-serif; padding:22px; border-radius:18px; background:#fff; box-shadow:0 24px 60px rgba(12,45,87,.3); }
.dr-modal h2 { margin:0 0 4px; font-size:1.1rem; color:#0c2d57; }
.dr-modal .dr-form { padding:0; border:0; background:none; margin:12px 0 0; }
.dr-modal-actions { display:flex; gap:10px; justify-content:flex-end; flex-wrap:wrap; }
.dr-drop { display:grid; justify-items:center; gap:4px; padding:18px 14px; border:2px dashed #9db8dd; border-radius:12px; background:#fff; color:#33475f; text-align:center; cursor:pointer; transition:background .15s, border-color .15s; font-size:.82rem; }
.dr-drop:hover, .dr-drop:focus-visible { outline:none; border-color:#0b72e7; background:#f1f7ff; }
.dr-drop.over { border-color:#0b72e7; background:#e3f0ff; }
.dr-drop strong { color:#0c2d57; font-size:.86rem; } .dr-drop small { color:#5b6b80; font-size:.74rem; }
.dr-drop svg { width:28px; height:28px; color:#0b72e7; }
.dr-picked { display:flex; align-items:center; justify-content:space-between; gap:10px; padding:10px 12px; border:1px solid #bfe3cb; border-radius:10px; background:#effaf3; color:#14663a; font-size:.82rem; font-weight:600; }
.dr-picked span { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
@media (max-width:560px) { .dr-row { grid-template-columns:minmax(0,1fr); } }

/* The printable page */
.dr-sheet-wrap { position:fixed; inset:0; z-index:1600; overflow:auto; padding:24px 12px; background:rgba(12,45,87,.55); }
.dr-bar { width:min(720px,100%); margin:0 auto 12px; display:flex; flex-wrap:wrap; align-items:center; gap:10px; justify-content:flex-end; }
.dr-bar .dr-btn { min-height:44px; }
.dr-bar-note { flex:1 1 100%; text-align:right; color:#fff; font:600 .8rem 'Poppins', system-ui, sans-serif; }
.dr-sheet { width:min(720px,100%); margin:0 auto; padding:44px 48px 36px; background:#fff; color:#111; font:400 14px/1.6 Georgia, 'Times New Roman', serif; box-shadow:0 18px 50px rgba(0,0,0,.3); }
.dr-letterhead { display:flex; align-items:center; gap:16px; padding-bottom:12px; border-bottom:2px solid #0c2d57; text-align:center; }
.dr-letterhead img { width:70px; height:70px; object-fit:contain; }
.dr-letterhead div { flex:1; line-height:1.35; }
.dr-letterhead small { display:block; font-size:12px; } .dr-letterhead strong { display:block; font-size:17px; letter-spacing:.02em; }
.dr-title { margin:26px 0 4px; text-align:center; font-size:20px; letter-spacing:.12em; text-transform:uppercase; }
.dr-ref { margin:0 0 22px; text-align:center; font-size:12px; color:#444; }
.dr-body p { margin:0 0 14px; text-align:justify; }
.dr-sign { margin-top:56px; width:260px; margin-left:auto; text-align:center; }
.dr-sign span { display:block; border-top:1px solid #111; padding-top:4px; }
.dr-verify { display:flex; align-items:center; gap:14px; margin-top:22px; padding:10px 12px; border:1px solid #bbb; border-radius:8px; font:400 11px/1.5 system-ui, sans-serif; color:#333; }
.dr-verify p { margin:0; } .dr-verify span { word-break:break-all; font-family:ui-monospace, monospace; }
.dr-valid { margin:34px 0 0; padding-top:10px; border-top:1px dashed #999; font-size:11px; color:#555; text-align:center; }
@media print {
  #root { display:none !important; }
  .dr-sheet-wrap { position:static; padding:0; background:#fff; overflow:visible; }
  .dr-bar { display:none; }
  .dr-sheet { width:auto; margin:0; padding:0; box-shadow:none; }
}
`;

const MAX_PDF = 2 * 1024 * 1024;
const sizeText = (bytes) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

// Reads a File as base64 (what the server expects), without the "data:...;base64," prefix.
const readBase64 = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
  reader.onerror = () => reject(new Error("The file could not be read."));
  reader.readAsDataURL(file);
});

// Downloads a PDF through fetch so the login token is sent along.
async function downloadPdf(token, path, fallbackName) {
  const response = await fetch(`/api/${path}`, { headers: { Authorization: `Bearer ${token}` } }).catch(() => null);
  if (!response?.ok) throw new Error("The file could not be downloaded. Please try again.");
  const blob = await response.blob();
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = fallbackName || "document.pdf";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function DownloadButton({ token, path, name, label = "Download PDF", onError, ghost }) {
  const [busy, setBusy] = useState(false);
  return (
    <button type="button" className={`dr-btn small${ghost ? " ghost" : ""}`} disabled={busy}
      onClick={async () => {
        setBusy(true);
        try { await downloadPdf(token, path, name); } catch (failure) { onError?.(failure.message); } finally { setBusy(false); }
      }}>
      {busy ? "Downloading..." : label}
    </button>
  );
}

// Drag a PDF onto the box, or click it to browse. Works with the keyboard too.
function FileDrop({ file, onFile, onError }) {
  const [over, setOver] = useState(false);
  const input = useRef(null);
  const take = (picked) => {
    if (!picked) return;
    if (picked.type !== "application/pdf" && !picked.name.toLowerCase().endsWith(".pdf")) { onError("Only PDF files can be attached."); return; }
    if (picked.size > MAX_PDF) { onError(`That PDF is ${sizeText(picked.size)}. The limit is 2 MB.`); return; }
    onError("");
    onFile(picked);
  };
  if (file) {
    return (
      <div className="dr-picked">
        <span title={file.name}>PDF attached: {file.name} ({sizeText(file.size)})</span>
        <button type="button" className="dr-btn red small" onClick={() => onFile(null)}>Remove</button>
      </div>
    );
  }
  return (
    <div className={`dr-drop${over ? " over" : ""}`} role="button" tabIndex={0}
      aria-label="Attach a PDF. Drag a file here or press Enter to browse."
      onClick={() => input.current?.click()}
      onKeyDown={(event) => (event.key === "Enter" || event.key === " ") && (event.preventDefault(), input.current?.click())}
      onDragOver={(event) => { event.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => { event.preventDefault(); setOver(false); take(event.dataTransfer.files?.[0]); }}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
      </svg>
      <strong>Drag the signed PDF here</strong>
      <small>or click to choose a file. PDF only, up to 2 MB.</small>
      <input ref={input} type="file" accept="application/pdf,.pdf" hidden
        onChange={(event) => { take(event.target.files?.[0]); event.target.value = ""; }} />
    </div>
  );
}

export function Modal({ title, intro, onClose, children }) {
  const box = useRef(null);
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; }); // always the latest callback, without re-running the effect below
  // Runs once when the dialog opens. It must not depend on onClose: callers pass a new function on
  // every render, and re-running this would pull the focus back to the first field after each keystroke.
  useEffect(() => {
    const before = document.activeElement;
    box.current?.querySelector("input, select, textarea, button")?.focus();
    const onKey = (event) => event.key === "Escape" && closeRef.current();
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); before?.focus?.(); };
  }, []);
  return createPortal(
    <div className="dr-overlay" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <style>{css}</style>
      <section className="dr-modal" role="dialog" aria-modal="true" aria-label={title} ref={box}>
        <h2>{title}</h2>
        {intro && <p className="dr-hint">{intro}</p>}
        {children}
      </section>
    </div>,
    document.body,
  );
}

// The printable page: letterhead, Print and Close buttons. Used for every clinic document.
// Saves the sheet as an A4 PDF. The PDF tools are loaded only when the button is pressed.
async function savePdf(sheet, name) {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas"), import("jspdf")]);
  const canvas = await html2canvas(sheet, {
    scale: 2, backgroundColor: "#ffffff", useCORS: true, windowWidth: 1000,
    onclone: (copy) => { // draw it at paper width even on a small phone screen
      const page = copy.querySelector(".dr-sheet");
      page.style.width = "720px"; page.style.maxWidth = "none"; page.style.boxShadow = "none";
      const wrap = copy.querySelector(".dr-sheet-wrap");
      if (wrap) { wrap.style.position = "static"; wrap.style.overflow = "visible"; wrap.style.padding = "0"; }
    },
  });
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  const width = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const height = (canvas.height * width) / canvas.width;
  const image = canvas.toDataURL("image/jpeg", 0.92);
  let shown = 0;
  do { // a long sheet continues on the next page
    if (shown > 0) pdf.addPage();
    pdf.addImage(image, "JPEG", 0, -shown, width, height);
    shown += pageHeight;
  } while (shown < height - 1);
  pdf.save(name);
}

export function SheetFrame({ label, title, reference, issued, verifyCode, onClose, children }) {
  const sheet = useRef(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const download = async () => {
    setSaving(true); setFailed(false);
    try {
      const safe = `${title}-${reference}`.replace(/[^A-Za-z0-9 ._-]+/g, "").trim().replace(/\s+/g, "-") || "document";
      await savePdf(sheet.current, `${safe}.pdf`);
    } catch { setFailed(true); }
    setSaving(false);
  };
  return createPortal(
    <div className="dr-sheet-wrap" role="dialog" aria-modal="true" aria-label={label}>
      <style>{css}</style>
      <div className="dr-bar">
        {failed && <span className="dr-bar-note" role="alert">Could not make the PDF. Try Print, then Save as PDF.</span>}
        <button type="button" className="dr-btn" onClick={download} disabled={saving}>{saving ? "Preparing PDF…" : "Download PDF"}</button>
        <button type="button" className="dr-btn ghost" onClick={() => window.print()}>Print</button>
        <button type="button" className="dr-btn ghost" onClick={onClose}>Close</button>
      </div>
      <article className="dr-sheet" ref={sheet}>
        <header className="dr-letterhead">
          <img src={ctuLogo} alt="" />
          <div>
            <small>Republic of the Philippines</small>
            <strong>CEBU TECHNOLOGICAL UNIVERSITY</strong>
            <small>ARGAO CAMPUS</small>
            <small>Medical Clinic</small>
          </div>
        </header>
        <h1 className="dr-title">{title}</h1>
        <p className="dr-ref">Reference {reference} · Issued {issued}</p>
        {children}
        {verifyCode && (
          <footer className="dr-verify">
            <QrCode text={`${window.location.origin}/?verify=${verifyCode}`} size={96} label="QR code to verify this document" />
            <p><b>Verify this document.</b> Scan the QR code with a phone camera, or open
              {" "}<span>{window.location.host}/?verify={verifyCode}</span>. A genuine document shows a green "Genuine document" page.</p>
          </footer>
        )}
      </article>
    </div>,
    document.body,
  );
}

export function DocumentSheet({ doc, onClose }) {
  const isExcuse = doc.type === "excuse";
  const role = doc.handledRole === "doctor" ? "Clinic Doctor" : "Clinic Nurse";
  return (
    <SheetFrame label={`${doc.typeLabel} ${doc.reference}`} title={doc.typeLabel} reference={doc.reference}
      issued={issuedDay(doc.handledAt)} verifyCode={doc.verifyCode} onClose={onClose}>
        <div className="dr-body">
          {isExcuse ? (
            <>
              <p>To whom it may concern:</p>
              <p>This is to certify that <b>{doc.patientName}</b> (ID No. {doc.patientId}) is excused from class or work
                {" "}on <b>{niceRange(doc.issueFrom, doc.issueTo)}</b> by the CTU Argao Campus Medical Clinic.</p>
            </>
          ) : (
            <>
              <p>To: <b>{doc.referredTo}</b></p>
              <p>This letter refers <b>{doc.patientName}</b> (ID No. {doc.patientId}) of Cebu Technological University,
                {" "}Argao Campus, for further evaluation and management.</p>
            </>
          )}
          {doc.remarks && <p><b>Remarks:</b> {doc.remarks}</p>}
          {isExcuse && <p>This slip was issued upon the patient's request and is for school or work purposes only.</p>}
        </div>
        <div className="dr-sign"><span><b>{doc.handledBy}</b><br />{role}</span></div>
        <p className="dr-valid">Valid only with the official stamp and signature of the CTU Argao Campus Medical Clinic.</p>
    </SheetFrame>
  );
}

function Details({ item, forStaff, token }) {
  return (
    <>
      {forStaff && (
        <p className="dr-line dr-who">
          <PersonAvatar token={token} idNumber={item.patientId} name={item.patientName} size={34} />
          <span><b>{item.patientName}</b> · ID {item.patientId}</span>
        </p>
      )}
      {item.type === "excuse" && item.absentFrom && (
        <p className="dr-line"><b>Absent:</b> {niceRange(item.absentFrom, item.absentTo)}</p>
      )}
      {item.reason !== undefined && <p className="dr-line"><b>Reason:</b> {item.reason}</p>}
      {item.status === "issued" && item.type === "excuse" && (
        <p className="dr-line"><b>Excused:</b> {niceRange(item.issueFrom, item.issueTo)}</p>
      )}
      {item.status === "issued" && item.type === "referral" && <p className="dr-line"><b>Referred to:</b> {item.referredTo}</p>}
      {item.remarks && item.status === "issued" && <p className="dr-line"><b>Remarks:</b> {item.remarks}</p>}
      {item.status === "issued" && item.hasFile && <p className="dr-line"><b>PDF:</b> {item.fileName} ({sizeText(item.fileSize)})</p>}
      {item.message && (
        <p className="dr-note"><b>{item.status === "declined" ? "Reason from the clinic" : "Message from the clinic"}:</b> {item.message}</p>
      )}
    </>
  );
}

// ------------------------------------------------------------------ patient
// Reloads only the list it sits above, not the page.
export function RefreshButton({ onClick, busy }) {
  return (
    <button type="button" className={`dr-btn ghost dr-refresh${busy ? " spinning" : ""}`} onClick={onClick} disabled={busy} aria-label="Refresh the list">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M20 12a8 8 0 1 1-2.5-5.8" /><path d="M20 4v5h-5" />
      </svg>
      {busy ? "Refreshing..." : "Refresh"}
    </button>
  );
}

export function PatientDocumentRequests({ token }) {
  const { data, error, loading, reload, refresh, refreshing } = useApi(token, "me/document-requests");
  const [open, setOpen] = useState(false);
  const [type, setType] = useState("excuse");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState(null);
  const requests = data?.requests || [];
  const hasPending = (kind) => requests.some((r) => r.type === kind && r.status === "pending");

  const submit = async (event) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const body = {
      type,
      reason: String(values.get("reason") || "").trim(),
      absentFrom: String(values.get("absentFrom") || ""),
      absentTo: String(values.get("absentTo") || values.get("absentFrom") || ""),
    };
    if (body.reason.length < 5) { setProblem("Please write a short reason (at least 5 letters)."); return; }
    if (type === "excuse" && !body.absentFrom) { setProblem("Choose the date you were absent."); return; }
    const yes = await confirmAction({
      title: `Send this ${TYPES[type].toLowerCase()} request?`,
      message: "The clinic will review it. You can cancel it while it is still pending.",
      confirmLabel: "Yes, send request",
    });
    if (!yes) return;
    setBusy(true); setProblem("");
    try {
      await runAction({ pending: "Sending your request...", success: "Request sent" }, () => sendJson(token, "me/document-requests", "POST", body));
      setOpen(false); reload();
    } catch (failure) {
      setProblem(failure.message);
    } finally { setBusy(false); }
  };

  const cancel = async (item) => {
    const yes = await confirmAction({
      title: "Cancel this request?", message: `Your ${TYPES[item.type].toLowerCase()} request will be withdrawn.`,
      confirmLabel: "Yes, cancel request", cancelLabel: "Keep it", tone: "danger",
    });
    if (!yes) return;
    try { await runAction({ pending: "Cancelling...", success: "Request cancelled" }, () => sendJson(token, `me/document-requests/${item.id}/cancel`, "POST")); reload(); }
    catch (failure) { setProblem(failure.message); }
  };

  const remove = async (item) => {
    const yes = await confirmAction({
      title: "Delete this request?", message: `It will be removed from your list. The clinic keeps its own record.`,
      confirmLabel: "Yes, delete", cancelLabel: "Keep it", tone: "danger",
    });
    if (!yes) return;
    try { await runAction({ pending: "Deleting...", success: "Request deleted" }, () => sendJson(token, `me/document-requests/${item.id}`, "DELETE")); reload(); }
    catch (failure) { setProblem(failure.message); }
  };

  return (
    <div className="dr-patient">
      <style>{css}</style>
      <div className="dr-head">
        <h3>Document requests</h3>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <RefreshButton onClick={refresh} busy={refreshing} />
          {!open && (
            <button type="button" className="dr-btn" disabled={hasPending("excuse") && hasPending("referral")}
              onClick={() => { setType(hasPending("excuse") ? "referral" : "excuse"); setOpen(true); setProblem(""); }}>
              Request a document
            </button>
          )}
        </div>
      </div>
      {error && <p className="dr-err" role="alert">{error}</p>}

      {open && (
        <form className="dr-form" onSubmit={submit} noValidate>
          <label>Document
            <select value={type} onChange={(event) => { setType(event.target.value); setProblem(""); }}>
              <option value="excuse" disabled={hasPending("excuse")}>Excuse slip{hasPending("excuse") ? " (already pending)" : ""}</option>
              <option value="referral" disabled={hasPending("referral")}>Referral letter{hasPending("referral") ? " (already pending)" : ""}</option>
            </select>
          </label>
          {type === "excuse" && (
            <div className="dr-row">
              <label>First day absent<input type="date" name="absentFrom" defaultValue={today()} /></label>
              <label>Last day absent<input type="date" name="absentTo" defaultValue={today()} /></label>
            </div>
          )}
          <label>Reason
            <textarea name="reason" maxLength={500} placeholder={type === "excuse" ? "Example: I had a fever and could not attend class." : "Example: My cough is not getting better and I need further tests."} />
            <span className="dr-hint">Only the clinic staff who answer your request can read this.</span>
          </label>
          {type === "referral" && <p className="dr-hint">A referral letter is a doctor's decision. The doctor may ask you to come to the clinic first.</p>}
          {problem && <p className="dr-err" role="alert">{problem}</p>}
          <div className="dr-modal-actions">
            <button type="button" className="dr-btn ghost" onClick={() => setOpen(false)}>Cancel</button>
            <button type="submit" className="dr-btn" disabled={busy}>Send request</button>
          </div>
        </form>
      )}
      {!open && problem && <p className="dr-err" role="alert">{problem}</p>}

      {loading && !data ? (
        <p className="dr-hint" role="status">Loading your requests...</p>
      ) : requests.length === 0 && error ? null : requests.length === 0 ? (
        <p className="dr-hint">You haven't requested any document yet. You can ask for an excuse slip or a referral letter.</p>
      ) : (
        <ul className="dr-list">
          {requests.map((item) => (
            <li key={item.id} className="dr-item">
              <div className="dr-top">
                <strong>{item.typeLabel}</strong>
                <span><span className={`dr-chip ${item.status}`}>{STATUS[item.status]}</span> <small>{stamp(item.requestedAt)}</small></span>
              </div>
              <Details item={item} />
              <div className="dr-actions">
                {item.status === "pending" && <button type="button" className="dr-btn red small" onClick={() => cancel(item)}>Cancel request</button>}
                {(item.status === "declined" || item.status === "cancelled") && <button type="button" className="dr-btn red small" onClick={() => remove(item)}>Delete</button>}
                {item.status === "issued" && item.hasFile && (
                  <DownloadButton token={token} path={`me/document-requests/${item.id}/file`} name={item.fileName} onError={setProblem} />
                )}
                {item.status === "issued" && <button type="button" className={`dr-btn small${item.hasFile ? " ghost" : ""}`} onClick={() => setSheet(item)}>View and print</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {sheet && <DocumentSheet doc={sheet} onClose={() => setSheet(null)} />}
    </div>
  );
}

// -------------------------------------------------------------------- staff
function ActionForm({ token, item, mode, onDone, onClose }) {
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [pdf, setPdf] = useState(null);
  const declining = mode === "decline";

  const submit = async (event) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const body = declining
      ? { message: String(values.message || "").trim() }
      : {
          issueFrom: values.issueFrom || "", issueTo: values.issueTo || values.issueFrom || "",
          referredTo: String(values.referredTo || "").trim(), remarks: String(values.remarks || "").trim(),
          message: String(values.message || "").trim(),
        };
    if (declining && body.message.length < 3) { setProblem("Write a short reason so the patient knows why."); return; }
    if (!declining && item.type === "referral" && body.referredTo.length < 2) { setProblem("Write where the patient is referred to."); return; }
    if (!declining && item.type === "excuse" && !body.issueFrom) { setProblem("Choose the first day to excuse."); return; }
    const yes = await confirmAction(declining
      ? { title: "Decline this request?", message: `${item.patientName} will see your reason.`, confirmLabel: "Yes, decline", tone: "danger" }
      : { title: `Issue this ${TYPES[item.type].toLowerCase()}?`, message: pdf ? `${item.patientName} will be able to download your PDF right away.` : `${item.patientName} will be able to view and print it right away.`, confirmLabel: "Yes, issue it" });
    if (!yes) return;
    setBusy(true); setProblem("");
    try {
      if (!declining && pdf) body.attachment = { name: pdf.name, data: await readBase64(pdf) };
      await runAction({ pending: "Saving..." }, () => sendJson(token, `document-requests/${item.id}/${declining ? "decline" : "issue"}`, "POST", body));
      onDone(declining ? "Request declined." : `${TYPES[item.type]} issued.`);
    } catch (failure) {
      setProblem(failure.message);
    } finally { setBusy(false); }
  };

  return (
    <Modal title={declining ? "Decline request" : `Issue ${TYPES[item.type].toLowerCase()}`} onClose={onClose}
      intro={`${item.patientName} · ID ${item.patientId}`}>
      <form className="dr-form" onSubmit={submit} noValidate>
        <p className="dr-line"><b>Patient's reason:</b> {item.reason}</p>
        {!declining && item.type === "excuse" && (
          <div className="dr-row">
            <label>Excused from<input type="date" name="issueFrom" defaultValue={item.absentFrom || today()} /></label>
            <label>Excused until<input type="date" name="issueTo" defaultValue={item.absentTo || item.absentFrom || today()} /></label>
          </div>
        )}
        {!declining && item.type === "referral" && (
          <label>Referred to<input name="referredTo" maxLength={150} placeholder="Hospital, clinic or specialist" /></label>
        )}
        {!declining && <label>Remarks on the document (optional)<textarea name="remarks" maxLength={500} /></label>}
        {!declining && (
          <div className="dr-field">
            <span className="dr-label">Signed PDF (optional)</span>
            <FileDrop file={pdf} onFile={setPdf} onError={setProblem} />
            <span className="dr-hint">If you attach one, the patient downloads this file and can send it straight to the teacher.</span>
          </div>
        )}
        <label>{declining ? "Reason for declining (required)" : "Message to the patient (optional)"}
          <textarea name="message" maxLength={500} placeholder={declining ? "Example: Please come to the clinic first so we can assess you." : "Example: Please bring your ID when you pick up the stamped copy."} />
        </label>
        {problem && <p className="dr-err" role="alert">{problem}</p>}
        <div className="dr-modal-actions">
          <button type="button" className="dr-btn ghost" onClick={onClose}>Back</button>
          <button type="submit" className={declining ? "dr-btn red" : "dr-btn"} disabled={busy}>{declining ? "Decline" : "Issue document"}</button>
        </div>
      </form>
    </Modal>
  );
}

// Number of pending requests, for the badge on the staff tab. Reads again every 15 seconds.
export function usePendingRequests(token) {
  const { data, reload } = useApi(token, "document-requests", { every: 15000 });
  // The Requests screen announces when it answered something, so the badge updates at once.
  useEffect(() => {
    window.addEventListener("document-requests-changed", reload);
    return () => window.removeEventListener("document-requests-changed", reload);
  }, [reload]);
  return (data?.requests || []).filter((r) => r.status === "pending").length;
}

export function StaffRequestsPanel({ token, role }) {
  const { data, error, reload, refresh, refreshing } = useApi(token, "document-requests", { every: 15000 });
  const [filter, setFilter] = useState("all");
  const [action, setAction] = useState(null); // { item, mode }
  const [sheet, setSheet] = useState(null);
  const [notice, setNotice] = useState("");
  const all = data?.requests || [];
  const shown = all.filter((r) => filter === "all" || (filter === "pending" ? r.status === "pending" : r.status !== "pending"));
  const pending = all.filter((r) => r.status === "pending").length;

  const remove = async (item) => {
    const yes = await confirmAction({
      title: "Delete this request?", message: item.status === "issued"
        ? "It will be removed from this list only. The patient keeps the document and it stays under Issued documents."
        : "It will be removed from your list. The patient and the clinic record keep it.",
      confirmLabel: "Yes, delete", cancelLabel: "Keep it", tone: "danger",
    });
    if (!yes) return;
    try { await runAction({ pending: "Deleting...", success: "Request deleted" }, () => sendJson(token, `document-requests/${item.id}`, "DELETE")); reload(); }
    catch (failure) { setNotice(failure.message); }
  };

  return (
    <section className="ad-view ad-card ad-panel" key="requests">
      <style>{css}</style>
      <div className="ad-heading">
        <div><p className="ad-kicker">Patients ask, you answer</p><h1>Document requests</h1></div>
        <RefreshButton onClick={refresh} busy={refreshing} />
      </div>
      <p className="ad-muted">
        {role === "doctor" ? "Excuse slips and referral letters." : "Excuse slips. Referral letters are answered by the doctor."} The patient's reason is private to you.
      </p>
      {error && <p className="ad-error" role="alert">{error}</p>}
      {notice && <p className="dr-note" role="status">{notice}</p>}
      <div className="dr-tabs" role="group" aria-label="Show">
        <button type="button" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>All ({all.length})</button>
        <button type="button" aria-pressed={filter === "pending"} onClick={() => setFilter("pending")}>Pending ({pending})</button>
        <button type="button" aria-pressed={filter === "handled"} onClick={() => setFilter("handled")}>Answered</button>
      </div>
      {shown.length === 0 ? (
        <Empty icon="file">{filter === "handled" ? "Nothing answered yet." : "No requests. New ones from patients will appear here."}</Empty>
      ) : (
        <ul className="dr-list">
          {shown.map((item) => (
            <li key={item.id} className="dr-item">
              <div className="dr-top">
                <strong>{item.typeLabel} <small>{item.reference}</small></strong>
                <span><span className={`dr-chip ${item.status}`}>{item.status === "issued" ? "✓ Issued" : STATUS[item.status]}</span> <small>{stamp(item.requestedAt)}</small></span>
              </div>
              <Details item={item} forStaff token={token} />
              {item.type === "referral" && item.status === "pending" && !item.hasVisit && (
                <p className="dr-warn">No clinic visit on record for this patient. You may ask them to come in for an assessment first.</p>
              )}
              {item.status !== "pending" && item.handledBy && <p className="dr-hint">Handled by {item.handledBy} · {stamp(item.handledAt)}</p>}
              <div className="dr-actions">
                {item.status === "pending" && (
                  <>
                    <button type="button" className="dr-btn small" onClick={() => setAction({ item, mode: "issue" })}>Issue</button>
                    <button type="button" className="dr-btn red small" onClick={() => setAction({ item, mode: "decline" })}>Decline</button>
                  </>
                )}
                {item.status === "issued" && item.hasFile && (
                  <DownloadButton token={token} path={`document-requests/${item.id}/file`} name={item.fileName} onError={setNotice} />
                )}
                {item.status === "issued" && <button type="button" className="dr-btn ghost small" onClick={() => setSheet(item)}>View and print</button>}
                {item.status !== "pending" && <button type="button" className="dr-btn red small" onClick={() => remove(item)}>Delete</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {action && (
        <ActionForm token={token} item={action.item} mode={action.mode} onClose={() => setAction(null)}
          onDone={(text) => { setNotice(text); setAction(null); reload(); window.dispatchEvent(new Event("document-requests-changed")); }} />
      )}
      {sheet && <DocumentSheet doc={sheet} onClose={() => setSheet(null)} />}
    </section>
  );
}

// ---------------------------------------------------------------- secretary
export function IssuedDocumentsPanel({ token }) {
  const { data, error, refresh, refreshing } = useApi(token, "document-requests/issued", { every: 20000 });
  const [sheet, setSheet] = useState(null);
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const all = data?.requests || [];
  const q = query.trim().toLowerCase();
  const shown = all.filter((d) => !q || `${d.patientName} ${d.patientId} ${d.reference}`.toLowerCase().includes(q));

  return (
    <section className="ad-view ad-card ad-panel" key="issued-documents">
      <style>{css}</style>
      <div className="ad-heading">
        <div><p className="ad-kicker">Counter service</p><h1>Issued documents</h1></div>
        <RefreshButton onClick={refresh} busy={refreshing} />
      </div>
      <p className="ad-muted">Documents already signed off by the nurse or doctor. Print one when the patient comes to the counter.</p>
      {error && <p className="ad-error" role="alert">{error}</p>}
      {notice && <p className="dr-err" role="alert">{notice}</p>}
      <div className="dr-form" style={{ marginTop: 12 }}>
        <label>Find a patient or reference
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Name, ID number or DOC-00012" />
        </label>
      </div>
      {shown.length === 0 ? (
        <Empty icon="file">{all.length === 0 ? "No documents have been issued yet." : "No document matches your search."}</Empty>
      ) : (
        <ul className="dr-list">
          {shown.map((item) => (
            <li key={item.id} className="dr-item">
              <div className="dr-top">
                <strong>{item.typeLabel} <small>{item.reference}</small></strong>
                <small>Issued {stamp(item.handledAt)} by {item.handledBy}</small>
              </div>
              <Details item={item} forStaff token={token} />
              <div className="dr-actions">
                {item.hasFile && <DownloadButton token={token} path={`document-requests/${item.id}/file`} name={item.fileName} onError={setNotice} />}
                <button type="button" className={`dr-btn small${item.hasFile ? " ghost" : ""}`} onClick={() => setSheet(item)}>View and print</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {sheet && <DocumentSheet doc={sheet} onClose={() => setSheet(null)} />}
    </section>
  );
}
