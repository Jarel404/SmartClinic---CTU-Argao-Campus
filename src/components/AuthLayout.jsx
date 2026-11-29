import { useState } from "react";
import logo from "../assets/CTU Logo.png";

/* Shared layout and form pieces for Log in, Create account and Reset password. */

const ICONS = {
  id: "M3 5h18v14H3zM7 10h4v4H7zM14 10h3M14 14h3",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21a8 8 0 0 1 16 0",
  mail: "M3 5h18v14H3zM3 7l9 6 9-6",
  phone: "M7 2h10v20H7zM11 18h2",
  lock: "M6 11h12v10H6zM8.5 11V7.5a3.5 3.5 0 0 1 7 0V11",
  key: "M8 15a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM12 11h9M18 11v4M21 11v3",
  eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
  eyeOff: "M3 3l18 18M10 5.2A10 10 0 0 1 12 5c6 0 10 7 10 7a18 18 0 0 1-3 3.700M6.500 6.600C3.700 8.500 2 12 2 12s4 7 10 7a10 10 0 0 0 4-.800",
  check: "M4 12.500l5 5L20 6.500",
  arrow: "M5 12h14M13 6l6 6-6 6",
  guest: "M10 17l5-5-5-5M15 12H3M10 3h11v18H10",
  shield: "M12 3l8 3v6c0 5-3.500 8-8 9-4.500-1-8-4-8-9V6zM8.500 12l2.500 2.500 4.500-5",
  stethoscope: "M6 3v6a4 4 0 0 0 8 0V3M10 13v3a5 5 0 0 0 10 0v-2M20 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
  aid: "M9 7V4h6v3M3 7h18v13H3zM12 10v7M8.500 13.500h7",
  referral: "M6 3h8l5 5v13H6zM14 3v5h5M9 15h7M13.500 12.500 16 15l-2.500 2.500",
  exam: "M9 5H5v16h14V5h-4M9 3h6v4H9zM7.500 14H10l1.500-3 2 6 1.500-3h1.500",
  calendar: "M4 6h16v14H4zM4 10h16M8 3v5M16 3v5",
};

export function Icon({ name, size = 20 }) {
  return (
    <svg className="au-icon" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

// A button with a ripple where it is clicked and a spinner while busy.
export function Button({ variant = "primary", icon, busy, children, onClick, type = "button", disabled }) {
  const [ripple, setRipple] = useState(null);

  const startRipple = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    setRipple({ x: e.clientX - box.left, y: e.clientY - box.top, key: Date.now() });
  };

  return (
    <button type={type} className={`au-btn ${variant}`} onClick={onClick}
      onPointerDown={startRipple} disabled={disabled || busy}>
      {ripple && (
        <span className="au-ripple" key={ripple.key} style={{ left: ripple.x, top: ripple.y }}
          onAnimationEnd={() => setRipple(null)} />
      )}
      {busy ? <span className="au-spinner" aria-hidden="true" /> : icon && <Icon name={icon} size={18} />}
      <span>{children}</span>
    </button>
  );
}

export function Field({ id, label, icon, type = "text", value, onChange, invalid, valid, wide, children, ...props }) {
  const [shown, setShown] = useState(false);
  const isPassword = type === "password";

  return (
    <div className={`au-field${wide ? " wide" : ""}${invalid ? " bad" : ""}`}>
      <label htmlFor={id}>{label}</label>
      <div className="au-input">
        <Icon name={icon} size={18} />
        {children || (
          <input id={id} name={id} type={isPassword && shown ? "text" : type} value={value}
            onChange={onChange} aria-invalid={Boolean(invalid)} {...props} />
        )}
        {valid && !invalid && <span className="au-valid"><Icon name="check" size={16} /></span>}
        {isPassword && (
          <button type="button" className="au-eye" onClick={() => setShown(!shown)}
            aria-label={shown ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}>
            <Icon name={shown ? "eyeOff" : "eye"} size={18} />
          </button>
        )}
      </div>
    </div>
  );
}

// panelSide: which side the animated panel sits on.
export default function AuthLayout({ panelSide = "left", staff, panel, beat = 0, children }) {
  return (
    <main className={`au panel-${panelSide}${staff ? " staff" : ""}`}>
      <style>{css}</style>

      <aside className="au-panel">
        <span className="au-blob one" aria-hidden="true" />
        <span className="au-blob two" aria-hidden="true" />
        <div className="au-brand">
          <img src={logo} alt="" />
          <span><strong>Smart<em>Clinic</em></strong><small>Kahimsug Clinic · CTU Argao</small></span>
        </div>
        <div className="au-panel-body">{panel}</div>
        {/* The key restarts the spike every time the user types. */}
        <svg className={beat ? "au-ecg typed" : "au-ecg"} key={beat} viewBox="0 0 600 60"
          preserveAspectRatio="none" aria-hidden="true">
          <path pathLength="1" d="M0 40H210l16-14 18 28 24-48 24 52 16-18h96l12-10 14 10h170" />
        </svg>
      </aside>

      <section className="au-side">
        <div className="au-form">{children}</div>
        <p className="au-about">SmartClinic: a digital clinic management system</p>
      </section>
    </main>
  );
}

const css = `
@import url('https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700;800&display=swap');
body { margin: 0; }
#root { width: 100%; max-width: none; margin: 0; padding: 0; border: 0; }

.au { --navy: #0c2d57; --blue: #0b72e7; --blue-text: #0867c9; --gold: #ffc933; --line: #dde6f1; --muted: #55606e;
  display: grid; grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr); grid-template-areas: "panel form";
  width: 100%; min-height: 100vh; overflow-x: hidden; background: #fff; color: #1b1d21; color-scheme: light;
  text-align: left; letter-spacing: normal; font: 400 14px/1.55 'Poppins', system-ui, sans-serif; }
.au.panel-right { grid-template-columns: minmax(0, 1fr) minmax(0, .85fr); grid-template-areas: "form panel"; }
.au *, .au *::before, .au *::after { box-sizing: border-box; }
.au h1, .au h2 { margin: 0; text-wrap: balance; font-family: inherit; line-height: 1.25; letter-spacing: normal; }
.au p { margin: 0; }
.au button { font-family: inherit; letter-spacing: inherit; cursor: pointer; }
.au button:disabled { cursor: wait; }
.au button:focus-visible { outline: 3px solid #f2a900; outline-offset: 2px; }
.au-icon { flex: none; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }

/* Panel side */
.au-panel { grid-area: panel; position: sticky; top: 0; align-self: start; height: 100vh; min-height: 560px; display: flex; flex-direction: column; overflow: hidden; padding: 24px 32px 56px; color: #fff; background: linear-gradient(150deg, #0c2d57 10%, #0b5fc4 70%, #0b72e7); transition: background .4s; animation: au-from-left .7s cubic-bezier(.2, .8, .2, 1) backwards; }
.panel-right .au-panel { animation-name: au-from-right; }
.au.staff .au-panel { background: linear-gradient(150deg, #06162e 10%, #0c2d57 70%, #14508f); }
.au-blob { position: absolute; border-radius: 50%; background: #ffffff12; animation: au-drift 9s ease-in-out infinite; }
.au-blob.one { width: 340px; height: 340px; top: -120px; right: -90px; }
.au-blob.two { width: 240px; height: 240px; bottom: -80px; left: -70px; animation-delay: -4s; }
.au-brand { position: relative; display: flex; align-items: center; gap: 12px; }
.au-brand img { width: 52px; height: 52px; object-fit: contain; border-radius: 50%; }
.au-brand > span { display: flex; flex-direction: column; padding-left: 12px; border-left: 2px solid #ffffff44; line-height: 1.2; }
.au-brand strong { font-size: 1.4rem; font-weight: 700; }
.au-brand em { color: var(--gold); font-style: normal; }
.au-brand small { font-size: .74rem; font-weight: 500; opacity: .9; }
.au-panel-body { position: relative; flex: 1; min-height: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; text-align: center; }
.au-panel h2 { color: #fff; font-size: clamp(1.35rem, 2.4vw, 1.9rem); font-weight: 700; }
.au-ecg { position: absolute; left: 0; bottom: 8px; width: 100%; height: 56px; fill: none; stroke: var(--gold); stroke-width: 2.5; }
.au-ecg path { vector-effect: non-scaling-stroke; opacity: .85; animation: au-fade 1.2s ease backwards; }
.au-ecg.typed path { animation: au-spike .45s ease; }

/* Form side */
.au-side { grid-area: form; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 28px 20px; background: radial-gradient(circle at 100% 0%, #e6f1ff, transparent 40%), #fff; }
.au-form { width: 100%; max-width: 400px; }
.au.panel-right .au-form { max-width: 480px; }
.au-form > * { animation: au-up .5s ease backwards; }
.au-form > :nth-child(2) { animation-delay: .08s; }
.au-form > :nth-child(3) { animation-delay: .16s; }
.au-form > :nth-child(4) { animation-delay: .24s; }
.au-form > :nth-child(5) { animation-delay: .32s; }
.au-head { margin-bottom: 18px; }
.au .au-head h1 { margin: 0 0 4px; color: var(--navy); font-size: 1.75rem; font-weight: 700; }
.au-head p { color: var(--muted); font-size: .86rem; }

.au-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.au-field { grid-column: span 1; min-width: 0; margin-bottom: 12px; }
.au-field.wide { grid-column: 1 / -1; }
.au-grid .au-field { margin: 0; }
.au-field label { display: block; margin-bottom: 5px; color: var(--navy); font-size: .74rem; font-weight: 600; text-transform: uppercase; letter-spacing: .03em; }
.au-input { display: flex; align-items: center; gap: 10px; height: 46px; padding: 0 12px; border: 1.5px solid #d5deea; border-radius: 12px; background: #fff; color: #7a8696; transition: border-color .2s, box-shadow .2s, transform .2s; }
.au-input:focus-within { border-color: var(--blue); box-shadow: 0 0 0 4px #0b72e724; color: var(--blue); transform: translateY(-1px); }
.au-input input, .au-input select { flex: 1; min-width: 0; width: 100%; height: 100%; margin: 0; padding: 0; border: 0; outline: 0; background: transparent; color: #1b1d21; font: 400 .88rem 'Poppins', system-ui, sans-serif; }
.au-valid { display: flex; color: #1e8e4e; animation: au-pop .3s ease; }
.au .au-eye { display: flex; padding: 4px; border: 0; border-radius: 6px; background: none; color: #6b7685; }
.au-field.bad .au-input { border-color: #c0392b; animation: au-shake .4s ease; }

.au .au-message { min-height: 22px; margin: 6px 0; color: #a02d22; font-size: .8rem; text-align: center; }
.au-message span { display: inline-block; animation: au-shake .4s ease; }
.au-message.info { color: var(--blue-text); }

.au .au-btn { position: relative; display: flex; align-items: center; justify-content: center; gap: 10px; width: 100%; overflow: hidden; padding: 12px 16px; border: 1.5px solid var(--blue); border-radius: 12px; background: #fff; color: var(--blue-text); font-size: .88rem; font-weight: 600; line-height: 1.4; transition: transform .2s, box-shadow .2s, background .2s; }
.au .au-btn:not(:disabled):hover { transform: translateY(-2px); background: #eef6ff; box-shadow: 0 8px 18px #0b72e72e; }
.au .au-btn:not(:disabled):active { transform: scale(.98); }
.au .au-btn.primary { background: var(--blue); color: #fff; }
.au .au-btn.primary:not(:disabled):hover { background: #085fc2; }
.au .au-btn.guest { border-color: #eab308; background: #fff8e1; color: #5c4300; }
.au .au-btn.guest:not(:disabled):hover { background: #ffefb8; box-shadow: 0 8px 18px #eab30838; }
.au .au-btn:disabled { opacity: .75; }
.au-btn + .au-btn { margin-top: 10px; }
.au-btn.primary .au-icon { order: 2; transition: transform .2s; }
.au-btn.primary:hover .au-icon { transform: translateX(5px); }
.au-btn.guest:hover .au-icon { animation: au-nudge .6s ease infinite; }
.au-ripple { position: absolute; width: 20px; height: 20px; margin: -10px 0 0 -10px; border-radius: 50%; background: currentColor; opacity: .3; pointer-events: none; animation: au-ripple .6s ease-out forwards; }
.au-spinner { width: 16px; height: 16px; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%; animation: au-turn .7s linear infinite; }

.au .au-link { padding: 0; border: 0; background: linear-gradient(currentColor, currentColor) left bottom / 0 2px no-repeat; color: var(--blue-text); font-size: .8rem; font-weight: 600; transition: background-size .25s; }
.au .au-link:hover { background-size: 100% 2px; }
.au-or { display: flex; align-items: center; gap: 12px; margin: 12px 0; color: #7a8696; font-size: .76rem; }
.au-or::before, .au-or::after { content: ""; flex: 1; height: 1px; background: var(--line); }
.au .au-foot { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px 10px; margin-top: 16px; color: var(--muted); font-size: .8rem; text-align: center; }
.au .au-about { margin-top: 18px; color: #7a8696; font-size: .7rem; text-align: center; }

.au-done { display: flex; flex-direction: column; align-items: center; gap: 14px; text-align: center; }
.au-done-mark { width: 82px; height: 82px; display: grid; place-items: center; border-radius: 50%; background: #1e8e4e; color: #fff; animation: au-pop .6s ease; }
.au-done-mark .au-icon { stroke-width: 3; }

@keyframes au-from-left { from { transform: translateX(-100%); } }
@keyframes au-from-right { from { transform: translateX(100%); } }
@keyframes au-up { from { opacity: 0; transform: translateY(18px); } }
@keyframes au-fade { from { opacity: 0; } }
@keyframes au-pop { from { opacity: 0; transform: scale(.4); } 70% { transform: scale(1.15); } }
@keyframes au-drift { 50% { transform: translate(-22px, 26px) scale(1.08); } }
@keyframes au-spike { 40% { transform: scaleY(1.5) translateY(-9px); stroke-width: 4; opacity: 1; } }
@keyframes au-shake { 20%, 60% { transform: translateX(-6px); } 40%, 80% { transform: translateX(6px); } }
@keyframes au-ripple { to { transform: scale(24); opacity: 0; } }
@keyframes au-turn { to { transform: rotate(360deg); } }
@keyframes au-nudge { 50% { transform: translateX(4px); } }

@media (max-width: 860px) {
  .au, .au.panel-right { grid-template-columns: minmax(0, 1fr); grid-template-areas: "panel" "form"; grid-template-rows: auto 1fr; }
  .au-panel { position: relative; height: auto; min-height: 0; padding: 18px 18px 46px; }
  .au-ecg { bottom: 4px; height: 32px; }
  .au-panel-body { margin-top: 14px; gap: 8px; }
  .au-brand img { width: 42px; height: 42px; }
  .au-brand strong { font-size: 1.15rem; }
  .au-side { justify-content: flex-start; padding: 22px 16px 28px; }
}
@media (max-width: 420px) {
  .au-grid { grid-template-columns: minmax(0, 1fr); }
}
@media (prefers-reduced-motion: reduce) {
  .au *, .au *::before, .au *::after { animation: none !important; transition: none !important; }
}
`;