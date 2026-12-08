import { useEffect, useState } from "react";
import logo from "../assets/ctu.png";
import PageLoader from "./PageLoader";

// Public page opened by scanning the QR code on an issued document. No login.
const day = (iso) =>
  iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }) : "";

export default function VerifyPage({ code }) {
  const [state, setState] = useState({ loading: true, failed: false, data: null });

  useEffect(() => {
    let active = true;
    fetch(`/api/verify/${encodeURIComponent(code)}`)
      .then(async (response) => {
        const data = await response.json().catch(() => null);
        if (!active) return;
        if (response.status === 429) return setState({ loading: false, failed: true, data: { message: data?.detail || "Too many checks. Please wait a minute and try again." } });
        setState({ loading: false, failed: !data, data });
      })
      .catch(() => active && setState({ loading: false, failed: true, data: null }));
    return () => { active = false; };
  }, [code]);

  if (state.loading) return <PageLoader label="Checking the document" />;
  const { data } = state;
  const valid = Boolean(data?.valid);
  const rows = valid ? [
    ["Document", data.title], ["Reference", data.reference], ["Issued to", `${data.issuedTo} (ID ${data.studentId})`],
    ["Date issued", day(data.issuedOn)], ["Issued by", `${data.issuedBy}, CTU Argao Campus Medical Clinic`],
    ...(data.coversFrom ? [["Excused on", data.coversFrom === data.coversTo ? day(data.coversFrom) : `${day(data.coversFrom)} to ${day(data.coversTo)}`]] : []),
    ...(data.schoolYear ? [["School year", data.schoolYear]] : []),
  ] : [];

  return (
    <main className="vf">
      <style>{css}</style>
      <section className="vf-card" aria-live="polite">
        <header><img src={logo} alt="" /><div><strong>SmartClinic</strong><small>CTU Argao Campus Medical Clinic</small></div></header>
        <div className={`vf-badge ${valid ? "ok" : "bad"}`} role="status">
          <svg viewBox="0 0 24 24" aria-hidden="true">{valid ? <path d="M5 12.5l4.5 4.5L19 7.5" /> : <path d="M6 6l12 12M18 6L6 18" />}</svg>
          <span>{state.failed && !data?.message ? "Could not check" : valid ? "Genuine document" : "Not verified"}</span>
        </div>
        <p className="vf-msg">{state.failed && !data?.message ? "The check could not be completed. Please check your connection and scan again." : data.message}</p>
        {valid && (
          <dl>{rows.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
        )}
        <p className="vf-note">
          {valid
            ? "Match these details with the paper in front of you. The medical details are private and are not shown here."
            : "If someone gave you this paper, ask the student to show it at the clinic. Do not accept it as proof."}
        </p>
        <a className="vf-link" href="/">Go to SmartClinic</a>
      </section>
    </main>
  );
}

const css = `
.vf { min-height:100vh; display:grid; place-items:center; padding:20px 16px; background:linear-gradient(160deg,#eaf2ff,#f7fbff); font-family:'Poppins',system-ui,sans-serif; color:#12315c; }
.vf-card { width:min(460px,100%); padding:24px 22px 22px; border-radius:20px; background:#fff; border:1px solid #d6e3f6; box-shadow:0 16px 40px rgba(12,45,87,.12); }
.vf-card header { display:flex; align-items:center; gap:12px; margin-bottom:18px; }
.vf-card header img { width:48px; height:48px; object-fit:contain; }
.vf-card header strong { display:block; font-size:1.1rem; } .vf-card header small { color:#5b6b80; font-size:.78rem; }
.vf-badge { display:flex; align-items:center; gap:12px; padding:14px 16px; border-radius:14px; font-size:1.15rem; font-weight:700; }
.vf-badge svg { flex:none; width:30px; height:30px; padding:5px; border-radius:50%; background:#fff; fill:none; stroke-width:3; stroke-linecap:round; stroke-linejoin:round; }
.vf-badge.ok { background:#e3f6ea; color:#14663a; } .vf-badge.ok svg { stroke:#14663a; }
.vf-badge.bad { background:#fde8e8; color:#9b1c1c; } .vf-badge.bad svg { stroke:#9b1c1c; }
.vf-msg { margin:12px 2px 6px; font-size:.9rem; line-height:1.5; color:#33475f; }
.vf dl { margin:10px 0 0; border-top:1px solid #e3ebf6; }
.vf dl div { display:grid; grid-template-columns:110px minmax(0,1fr); gap:10px; padding:10px 2px; border-bottom:1px solid #e3ebf6; }
.vf dt { font-size:.78rem; color:#5b6b80; } .vf dd { margin:0; font-size:.9rem; font-weight:600; overflow-wrap:anywhere; }
.vf-note { margin:14px 2px 16px; font-size:.78rem; line-height:1.5; color:#5b6b80; }
.vf-link { display:flex; align-items:center; justify-content:center; min-height:46px; border-radius:12px; background:#0b72e7; color:#fff; text-decoration:none; font-weight:600; }
.vf-link:focus-visible { outline:3px solid #ffc933; outline-offset:2px; }
`;
