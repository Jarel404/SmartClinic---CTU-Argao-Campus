import { useState } from "react";
import logo from "../assets/CTU Logo.png";
import AuthLayout, { Button, Field, Icon } from "./AuthLayout";

// [name, label, input type, autocomplete hint, placeholder, icon, full width]
const FIELDS = [
  ["idNumber", "ID Number", "text", "off", "Enter your ID number", "id", false],
  ["fullName", "Full Name", "text", "name", "Enter your full name", "user", false],
  ["email", "Email Address", "email", "email", "Enter your email address", "mail", true],
  ["phone", "Phone", "tel", "tel", "Enter your phone number", "phone", true],
  ["password", "Password", "password", "new-password", "8+ characters", "lock", false],
  ["confirmPassword", "Confirm Password", "password", "new-password", "Repeat it", "lock", false],
];

const EMPTY_FORM = Object.fromEntries(FIELDS.map(([name]) => [name, ""]));

const CHECKS = {
  idNumber: (f) => f.idNumber.trim() !== "",
  fullName: (f) => f.fullName.trim() !== "",
  email: (f) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim()),
  phone: (f) => /^\+?[\d\s-]+$/.test(f.phone.trim()) && f.phone.replace(/\D/g, "").length >= 7,
  password: (f) => f.password.length >= 8,
  confirmPassword: (f) => f.confirmPassword !== "" && f.password === f.confirmPassword,
};

// Returns the first problem found as [message, field name], or null if the form is valid.
function validate(form) {
  const empty = Object.keys(EMPTY_FORM).find((name) => !form[name].trim());
  if (empty) return ["Please fill in all fields.", empty];
  if (!CHECKS.email(form)) return ["Enter a valid email address.", "email"];
  if (!CHECKS.phone(form)) return ["Enter a valid phone number.", "phone"];
  if (!CHECKS.password(form)) return ["Password must be at least 8 characters.", "password"];
  if (!CHECKS.confirmPassword(form)) return ["Passwords do not match.", "confirmPassword"];
  return null;
}

function strength(password) {
  if (!password) return [0, ""];
  if (password.length < 8) return [1, "Too short"];
  const mix = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((rule) => rule.test(password)).length;
  if (mix >= 3 && password.length >= 10) return [4, "Strong"];
  return mix >= 2 ? [3, "Good"] : [2, "Fair"];
}

// Right side: a clinic card that fills in while the user types.
function CardPanel({ form, done }) {
  const complete = FIELDS.filter(([name]) => CHECKS[name](form)).length;
  const initials = form.fullName.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("");
  const rows = [["ID number", form.idNumber], ["Email", form.email], ["Phone", form.phone]];

  return (
    <>
      <style>{css}</style>
      <h2>{done ? "Your card is ready!" : "Watch your clinic card come to life"}</h2>

      <div className={done ? "ca-card done" : "ca-card"}>
        <div className="ca-card-top">
          <img src={logo} alt="" />
          <span>SmartClinic card</span>
          {done && <b><Icon name="check" size={14} />Created</b>}
        </div>
        <div className="ca-person">
          <span className="ca-avatar" key={initials}>{initials || <Icon name="user" size={30} />}</span>
          <strong>{form.fullName.trim() || "Your name"}</strong>
        </div>
        <dl>
          {rows.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd className={value.trim() ? "" : "empty"}>{value.trim() || "Waiting..."}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="ca-progress">
        <p><span>{complete === FIELDS.length ? "All set!" : "Profile progress"}</span><span>{complete} of {FIELDS.length}</span></p>
        <div><i style={{ width: `${(complete / FIELDS.length) * 100}%` }} /></div>
      </div>
    </>
  );
}

export default function CreateAccountPage({ onSubmit, onBackToLogin }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState({ text: "", field: "", count: 0 });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [beat, setBeat] = useState(0);

  const showError = (text, field = "") => setError((e) => ({ text, field, count: e.count + 1 }));

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
    setBeat((b) => b + 1);
    setError((previous) => ({ ...previous, text: "", field: "" }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const problem = validate(form);
    if (problem) {
      showError(...problem);
      document.getElementById(problem[1])?.focus();
      return;
    }
    if (!onSubmit) return showError("Account creation is not connected yet.");

    const { confirmPassword, ...account } = form;
    setBusy(true);
    try {
      const result = await onSubmit({
        ...account,
        idNumber: account.idNumber.trim(),
        fullName: account.fullName.trim(),
        email: account.email.trim(),
        phone: account.phone.trim(),
      });
      if (result?.ok === false) showError(result.message);
      else setDone(true);
    } catch {
      showError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const backToLogin = () =>
    onBackToLogin ? onBackToLogin() : showError("Log in is not connected yet.");
  const [level, levelName] = strength(form.password);

  return (
    <AuthLayout panelSide="right" beat={beat} panel={<CardPanel form={form} done={done} />}>
      {done ? (
        <div className="au-done" role="status">
          <span className="au-done-mark"><Icon name="check" size={42} /></span>
          <header className="au-head">
            <h1>User account created</h1>
            <p>Welcome to SmartClinic, {form.fullName.trim()}. Sign in from User Login.</p>
          </header>
          <Button icon="arrow" onClick={backToLogin}>Go to log in</Button>
        </div>
      ) : (
        <>
          <header className="au-head">
            <h1>Create User Account</h1>
            <p>Register for a patient account. Staff accounts are created separately.</p>
          </header>

          <form onSubmit={handleSubmit} noValidate>
            <div className="au-grid">
              {FIELDS.map(([name, label, type, autoComplete, placeholder, icon, wide]) => (
                <Field key={name} id={name} label={label} icon={icon}
                  type={type} wide={wide} autoComplete={autoComplete} placeholder={placeholder} value={form[name]}
                  valid={type !== "password" && CHECKS[name](form)} invalid={error.field === name}
                  onChange={handleChange} />
              ))}
            </div>

            <div className={`ca-strength level-${level}`} aria-live="polite">
              {[1, 2, 3, 4].map((n) => <i key={n} className={n <= level ? "on" : ""} />)}
              <span>{levelName || "Password strength"}</span>
            </div>

            <p className="au-message" role="alert">{error.text && <span key={error.count}>{error.text}</span>}</p>

            <Button type="submit" icon="arrow" busy={busy}>
              {busy ? "Creating account" : "Create Account"}
            </Button>
          </form>

          <p className="au-foot">
            Already have an account?
            <button type="button" className="au-link" onClick={backToLogin}>Log in</button>
          </p>
        </>
      )}
    </AuthLayout>
  );
}

const css = `
.ca-card { position: relative; width: min(340px, 100%); margin-top: 8px; overflow: hidden; padding: 18px; border-top: 7px solid #ffc933; border-radius: 20px; background: #fff; color: #0c2d57; text-align: left; box-shadow: 0 24px 50px #06162e66; animation: ca-float 5s ease-in-out infinite; }
.ca-card::after { content: ""; position: absolute; top: 0; bottom: 0; left: -60%; width: 35%; background: linear-gradient(100deg, transparent, #0b72e71f, transparent); transform: skewX(-18deg); animation: ca-shine 4.5s ease-in-out infinite; pointer-events: none; }
.ca-card.done { box-shadow: 0 0 0 5px #1faa59, 0 24px 50px #06162e66; }
.ca-card-top { display: flex; align-items: center; gap: 8px; font-size: .72rem; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; }
.ca-card-top img { width: 30px; height: 30px; object-fit: contain; }
.ca-card-top b { display: inline-flex; align-items: center; gap: 4px; margin-left: auto; padding: 2px 10px; border-radius: 20px; background: #e4f7ec; color: #14663a; letter-spacing: 0; text-transform: none; animation: au-pop .5s ease; }
.ca-person { display: flex; align-items: center; gap: 12px; margin: 14px 0; }
.ca-person strong { min-width: 0; font-size: 1.05rem; overflow-wrap: anywhere; }
.ca-avatar { flex: none; width: 56px; height: 56px; display: grid; place-items: center; border-radius: 16px; background: linear-gradient(150deg, #0b72e7, #0c2d57); color: #fff; font-size: 1.15rem; font-weight: 700; animation: au-pop .35s ease; }
.ca-card dl { margin: 0; }
.ca-card dl div { display: flex; justify-content: space-between; gap: 14px; padding: 7px 0; border-top: 1px solid #e6edf6; }
.ca-card dt { flex: none; color: #55606e; font-size: .74rem; }
.ca-card dd { min-width: 0; margin: 0; font-size: .8rem; font-weight: 600; text-align: right; overflow-wrap: anywhere; }
.ca-card dd.empty { color: #8a95a5; font-weight: 400; animation: ca-blink 1.6s ease-in-out infinite; }
.ca-progress { width: min(340px, 100%); margin-top: 8px; }
.ca-progress p { display: flex; justify-content: space-between; margin-bottom: 6px; font-size: .78rem; font-weight: 600; }
.ca-progress > div { height: 8px; overflow: hidden; border-radius: 8px; background: #ffffff33; }
.ca-progress i { display: block; height: 100%; border-radius: 8px; background: #ffc933; transition: width .5s cubic-bezier(.3, 1.4, .5, 1); }
.ca-strength { display: flex; align-items: center; gap: 5px; margin-top: 10px; }
.ca-strength i { flex: 1; height: 5px; border-radius: 5px; background: #e1e8f2; transition: background .3s; }
.ca-strength.level-1 i.on { background: #c0392b; }
.ca-strength.level-2 i.on { background: #d98200; }
.ca-strength.level-3 i.on { background: #0b72e7; }
.ca-strength.level-4 i.on { background: #1e8e4e; }
.ca-strength span { min-width: 112px; color: #55606e; font-size: .72rem; text-align: right; }
@keyframes ca-float { 50% { transform: translateY(-9px) rotate(-1deg); } }
@keyframes ca-shine { 0%, 55% { left: -60%; } 100% { left: 140%; } }
@keyframes ca-blink { 50% { opacity: .45; } }
@media (max-width: 860px) {
  .ca-card { display: none; }
}
`;