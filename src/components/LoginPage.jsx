import { useEffect, useState } from "react";
import AuthLayout, { Button, Field, Icon } from "./AuthLayout";

const STAFF_ROLES = [
  { value: "admin", label: "Admin", icon: "shield" },
  { value: "secretary", label: "Secretary", icon: "calendar" },
  { value: "nurse", label: "Nurse", icon: "aid" },
  { value: "doctor", label: "Doctor", icon: "stethoscope" },
];

const SERVICES = [
  { value: "consultation", label: "Consult", icon: "stethoscope", title: "Consultation and Treatment", text: "About 20 minutes. No clinic fees." },
  { value: "emergency", label: "Emergency", icon: "aid", title: "Emergency Care", text: "No booking needed. Go straight to the clinic." },
  { value: "referral", label: "Referral", icon: "referral", title: "Referral", text: "About 15 minutes for further medical care." },
  { value: "physical", label: "Exam", icon: "exam", title: "Physical Examination", text: "Offered during the enrollment period." },
];

// Clinic hours in Philippine time. days: 1 = Monday ... 6 = Saturday.
const HOURS = [
  { days: [1, 2, 3, 4, 5], ranges: [["08:00", "17:00"], ["18:00", "21:00"]] },
  { days: [6], ranges: [["08:00", "12:00"], ["13:00", "17:00"]] },
];

function clinicNow() {
  const manila = new Date(Date.now() + 8 * 60 * 60 * 1000);
  const day = manila.getUTCDay();
  const time = manila.toISOString().slice(11, 16);
  const open = HOURS.some(
    (h) => h.days.includes(day) && h.ranges.some(([from, to]) => time >= from && time < to)
  );
  const [hour, minute] = time.split(":").map(Number);
  return { open, label: `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}` };
}

// Left side: icons circle around a heart. Tap one to see details (or pick a staff role).
function CarePanel({ staff, role, onRole, beat }) {
  const [clinic, setClinic] = useState(clinicNow);
  const [service, setService] = useState(0);
  const [picked, setPicked] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => setClinic(clinicNow()), 30000);
    return () => clearInterval(timer);
  }, []);

  // Shows each service in turn until the user chooses one.
  useEffect(() => {
    if (picked || staff) return;
    const timer = setInterval(() => setService((i) => (i + 1) % SERVICES.length), 3500);
    return () => clearInterval(timer);
  }, [picked, staff]);

  const items = staff ? STAFF_ROLES : SERVICES;
  const selected = staff ? STAFF_ROLES.find((r) => r.value === role) : SERVICES[service];

  return (
    <>
      <style>{css}</style>
      <p className={clinic.open ? "lg-status open" : "lg-status"}>
        {clinic.open ? "Clinic open now" : "Clinic closed now"} · {clinic.label}
      </p>
      <h2>{staff ? "Staff workspace" : "Your health, one tap away"}</h2>

      <div className="lg-orbit" key={staff ? "staff" : "patient"}>
        <span className="lg-track" aria-hidden="true" />
        <span className="lg-heart" key={beat} aria-hidden="true">
          <svg viewBox="0 0 24 24"><path d="M12 21s-9-5.2-9-12.2A4.8 4.8 0 0 1 12 6a4.8 4.8 0 0 1 9 2.8C21 15.800 12 21 12 21Z" /><path className="line" d="M5 12h4l1.500-3 2.500 6 1.500-3h4.500" /></svg>
        </span>
        <div className="lg-ring">
          {items.map((item, i) => (
            <div className={`lg-spot spot-${i}`} key={item.value}>
              <button type="button" aria-pressed={item.value === selected.value}
                onClick={() => {
                  if (staff) onRole(item.value);
                  else { setPicked(true); setService(i); }
                }}>
                <span><Icon name={item.icon} size={22} /></span>
                {item.label}
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="lg-info" key={selected.value}>
        <strong>{staff ? `Signing in as ${selected.label}` : selected.title}</strong>
        <span>{staff ? "Tap an icon to change your role." : selected.text}</span>
      </div>
    </>
  );
}

export default function LoginPage({ onLogin, onForgotPassword, onCreateAccount, onContinueAsGuest, authNotice = "" }) {
  const [idNumber, setIdNumber] = useState("");
  const [password, setPassword] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [staffRole, setStaffRole] = useState("admin");
  const [error, setError] = useState({ text: "", field: "", count: 0 });
  const [busy, setBusy] = useState(false);
  const [beat, setBeat] = useState(0);

  const showError = (text, field = "") => setError((e) => ({ text, field, count: e.count + 1 }));
  const clearError = () => setError((e) => ({ ...e, text: "", field: "" }));

  // Runs the function passed in by the parent, or shows a note if there is none yet.
  const run = (action, value, fallback) => {
    if (action) action(value);
    else showError(fallback);
  };

  const type = (setter) => (e) => {
    setter(e.target.value);
    setBeat((b) => b + 1);
    clearError();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!idNumber.trim() || !password) {
      showError("Enter your ID number and password.", !idNumber.trim() ? "idNumber" : "password");
      return;
    }
    clearError();
    if (!onLogin) return showError("Login is not connected yet.");
    setBusy(true);
    try {
      const result = await onLogin({
        idNumber: idNumber.trim(),
        password,
        role: isAdmin ? staffRole : "user",
      });
      if (result?.ok === false) showError(result.message || "Could not log in.");
    } catch {
      showError("Could not reach the server. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const switchRole = () => {
    setIsAdmin(!isAdmin);
    setStaffRole("admin");
    setIdNumber("");
    setPassword("");
    clearError();
  };

  return (
    <AuthLayout panelSide="left" staff={isAdmin} beat={beat}
      panel={<CarePanel staff={isAdmin} role={staffRole} onRole={setStaffRole} beat={beat} />}>
      <header className="au-head" key={isAdmin ? "staff-head" : "head"}>
        <h1>{isAdmin ? "Admin Login" : "Welcome back"}</h1>
        <p>{isAdmin ? "Sign in to manage the clinic system" : "Sign in to your digital clinic account"}</p>
      </header>

      <form onSubmit={handleSubmit} noValidate>
        {isAdmin && (
          <Field id="staffRole" label="Role" icon="shield">
            <select id="staffRole" value={staffRole} onChange={(e) => setStaffRole(e.target.value)}>
              {STAFF_ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
          </Field>
        )}

        <Field id="idNumber" label="ID Number" icon="id"
          autoComplete="username" placeholder="Enter your ID number" value={idNumber}
          invalid={error.field === "idNumber"} onChange={type(setIdNumber)} />

        <Field key={isAdmin ? "staff-password" : "password"} id="password" label="Password" icon="lock"
          type="password" autoComplete="current-password" placeholder="Enter your password" value={password}
          invalid={error.field === "password"} onChange={type(setPassword)} />

        <div className="lg-forgot">
          <button type="button" className="au-link"
            onClick={() => {
              if (!idNumber.trim()) return showError("Enter your ID number first.", "idNumber");
              run(onForgotPassword, idNumber.trim(), "Password reset is not connected yet.");
            }}>
            Forgot Password?
          </button>
        </div>

        <p className="au-message" role="alert">{error.text && <span key={error.count}>{error.text}</span>}</p>
        {authNotice && <p className="au-message" role="status">{authNotice}</p>}

        <Button type="submit" icon="arrow" busy={busy}>
          {busy ? "Signing in" : isAdmin ? "Log in as Admin" : "Log in"}
        </Button>
      </form>

      <div>
        <div className="au-or">or</div>
        {!isAdmin && (
          <Button variant="guest" icon="guest"
            onClick={() => run(onContinueAsGuest, undefined, "Guest access is not connected yet.")}>
            Continue as guest
          </Button>
        )}
        <Button variant="outline" icon={isAdmin ? "user" : "shield"} onClick={switchRole}>
          {isAdmin ? "Back to user login" : "Log in as Admin"}
        </Button>
      </div>

      {/* Staff accounts are given by the clinic, so only patients see this. */}
      {!isAdmin && (
        <p className="au-foot">
          Don't have an account?
          <button type="button" className="au-link"
            onClick={() => run(onCreateAccount, undefined, "Create account is not connected yet.")}>
            Create Account
          </button>
        </p>
      )}
    </AuthLayout>
  );
}

const css = `
.au .lg-status { display: inline-flex; align-items: center; gap: 8px; padding: 4px 14px; border-radius: 30px; background: #fff; color: #8a2a22; font-size: .76rem; font-weight: 600; }
.lg-status::before { content: ""; width: 9px; height: 9px; border-radius: 50%; background: #d33a2c; animation: lg-ping 1.6s ease-out infinite; }
.au .lg-status.open { color: #13683a; }
.lg-status.open::before { background: #1faa59; }
.lg-orbit { --size: clamp(240px, 42vh, 330px); position: relative; flex: none; width: var(--size); height: var(--size); margin: 4px 0; animation: lg-zoom .6s ease backwards; }
.lg-track { position: absolute; inset: 36px; border: 2px dashed #ffffff55; border-radius: 50%; }
.lg-heart { position: absolute; inset: 0; width: 34%; height: 34%; margin: auto; animation: lg-beat .5s ease; }
.lg-heart svg { width: 100%; height: 100%; fill: #fff; filter: drop-shadow(0 0 18px #ffc93399); animation: lg-breathe 2.4s ease-in-out infinite; }
.lg-heart .line { fill: none; stroke: #0b72e7; stroke-width: 1.4; stroke-linecap: round; stroke-linejoin: round; }
.lg-ring { position: absolute; inset: 36px; animation: au-turn 36s linear infinite; }
.lg-spot { position: absolute; width: 0; height: 0; }
.spot-0 { top: 0; left: 50%; } .spot-1 { top: 50%; left: 100%; } .spot-2 { top: 100%; left: 50%; } .spot-3 { top: 50%; left: 0; }
.au .lg-spot button { position: absolute; width: 76px; margin: -28px 0 0 -38px; display: flex; flex-direction: column; align-items: center; gap: 3px; padding: 0; border: 0; background: none; color: #fff; font-size: .68rem; font-weight: 600; text-shadow: 0 1px 4px #06162e; animation: au-turn 36s linear infinite reverse; }
.lg-spot button span { width: 48px; height: 48px; display: grid; place-items: center; border: 2px solid #fff; border-radius: 50%; background: #fff; color: #0b72e7; text-shadow: none; box-shadow: 0 6px 16px #06162e55; transition: transform .25s, background .25s, color .25s; }
.lg-spot button:hover span { transform: scale(1.15); }
.lg-spot button[aria-pressed="true"] span { transform: scale(1.18); background: #ffc933; border-color: #ffc933; color: #0c2d57; }
.lg-orbit:hover .lg-ring, .lg-orbit:hover button, .lg-orbit:focus-within .lg-ring, .lg-orbit:focus-within button { animation-play-state: paused; }
.lg-info { display: flex; flex-direction: column; gap: 2px; width: min(360px, 100%); padding: 12px 16px; border: 1px solid #ffffff40; border-radius: 14px; background: #ffffff1a; animation: au-up .35s ease backwards; }
.lg-info strong { font-size: .9rem; }
.lg-info span { font-size: .76rem; opacity: .9; }
.lg-forgot { display: flex; justify-content: flex-end; margin-top: -4px; }
@keyframes lg-ping { 0% { box-shadow: 0 0 0 0 currentColor; } 100% { box-shadow: 0 0 0 8px transparent; } }
@keyframes lg-zoom { from { opacity: 0; transform: scale(.6) rotate(-40deg); } }
@keyframes lg-beat { 40% { transform: scale(1.25); } }
@keyframes lg-breathe { 50% { transform: scale(1.07); } }
@media (max-width: 860px) {
  .lg-orbit, .lg-info { display: none; }
}
`;