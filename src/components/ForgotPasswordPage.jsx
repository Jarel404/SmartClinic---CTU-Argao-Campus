import { useEffect, useState } from "react";
import AuthLayout, { Button, Field, Icon } from "./AuthLayout";

// Same address style as every other page. In development Vite forwards /api to the backend
// (see vite.config.js), so the browser sees one site and no cross-site (CORS) check is needed.
const API_BASE = "/api";

async function api(path, body) {
  const response = await fetch(`${API_BASE}/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => null);

  const data = await response?.json().catch(() => null);
  if (!response?.ok || !data) {
    throw new Error(data?.detail || data?.message || "Could not reach the server.");
  }
  return data;
}

const TITLES = {
  id: ["Forgot Password", "Enter your email or ID number to get a verification code"],
  otp: ["Enter Code", "Check your registered email for the code"],
  password: ["New Password", "Choose a password with at least 8 characters"],
  done: ["Password Updated", "You can now log in with your new password"],
};

export default function ForgotPasswordPage({ idNumber: initialId = "", onBackToLogin }) {
  const [idNumber, setIdNumber] = useState(initialId);
  const [step, setStep] = useState("id");
  const [otp, setOtp] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [beat, setBeat] = useState(0);
  const [sentTo, setSentTo] = useState("");
  const [wait, setWait] = useState(0); // seconds until another code can be asked for

  useEffect(() => {
    if (wait <= 0) return undefined;
    const timer = setTimeout(() => setWait((seconds) => seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  const run = async (task) => {
    setBusy(true);
    setMessage("");
    setFailed(false);
    try {
      await task();
    } catch (error) {
      setMessage(error.message);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const sendCode = (targetId = idNumber) =>
    run(async () => {
      const cleanId = (targetId || "").trim();
      if (!cleanId) throw new Error("Please enter your email or ID number.");

      const data = await api("forgot-password", { idNumber: cleanId });
      setOtp("");
      setStep("otp");
      setWait(60);
      setSentTo(data.sentTo || "");
      const tip = "Check your inbox and spam folder.";
      setMessage(data.demoOtp ? `${tip} (Demo code: ${data.demoOtp})` : tip);
    });

  const handleSubmit = (e) => {
    e.preventDefault();

    if (step === "id") {
      return sendCode(idNumber);
    }

    if (step === "otp") {
      return run(async () => {
        const data = await api("verify-otp", {
          idNumber: idNumber.trim(),
          otp: otp.trim(),
        });
        setResetToken(data.resetToken);
        setStep("password");
      });
    }

    if (password.length < 8) {
      setFailed(true);
      return setMessage("Password must be at least 8 characters.");
    }

    if (password !== confirm) {
      setFailed(true);
      return setMessage("Passwords do not match.");
    }

    return run(async () => {
      await api("reset-password", {
        idNumber: idNumber.trim(),
        resetToken,
        password,
      });
      setStep("done");
    });
  };

  const type = (setter) => (e) => {
    setter(e.target.value);
    setBeat((b) => b + 1);
  };

  const backToLogin = () =>
    onBackToLogin ? onBackToLogin() : setMessage("Log in is not connected yet.");

  const stepNumber = { id: 1, otp: 1, password: 2, done: 3 }[step];

  return (
    <AuthLayout panelSide="left" beat={beat} panel={<LockPanel step={stepNumber} />}>
      {step === "done" ? (
        <div className="au-done" role="status">
          <span className="au-done-mark"><Icon name="check" size={42} /></span>
          <header className="au-head">
            <h1>{TITLES.done[0]}</h1>
            <p>{TITLES.done[1]}</p>
          </header>
          <Button icon="arrow" onClick={backToLogin}>Back to log in</Button>
        </div>
      ) : (
        <>
          <header className="au-head" key={step}>
            <h1>{TITLES[step][0]}</h1>
            <p>
              {step === "otp" && sentTo ? (
                <>We sent a 6-digit code to <strong>{sentTo}</strong>. It expires in 10 minutes.</>
              ) : (
                TITLES[step][1]
              )}
            </p>
          </header>

          <form onSubmit={handleSubmit} noValidate key={`${step}-form`}>
            {step === "id" && (
              <Field
                id="idNumber"
                label="Email or ID Number"
                icon="user"
                autoComplete="username"
                placeholder="Your email, or School or Staff ID"
                value={idNumber}
                onChange={type(setIdNumber)}
              />
            )}

            {step === "otp" && (
              <Field
                id="otp"
                label="Verification Code"
                icon="key"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={8}
                placeholder="Enter the 6-digit code"
                value={otp}
                onChange={type(setOtp)}
              />
            )}

            {step === "password" && (
              <>
                <Field
                  id="password"
                  label="New Password"
                  icon="lock"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Enter new password"
                  value={password}
                  onChange={type(setPassword)}
                />
                <Field
                  id="confirm"
                  label="Confirm Password"
                  icon="lock"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Re-enter new password"
                  value={confirm}
                  onChange={type(setConfirm)}
                />
              </>
            )}

            <p className={failed ? "au-message" : "au-message info"} role="alert">
              {message && <span key={message}>{message}</span>}
            </p>

            <Button type="submit" icon="arrow" busy={busy}>
              {busy
                ? "Please wait"
                : { id: "Send code", otp: "Verify code", password: "Save password" }[step]}
            </Button>
          </form>

          <div className="au-foot">
            {step === "otp" && (
              <button type="button" className="au-link" disabled={busy || wait > 0} onClick={() => sendCode()}>
                {wait > 0 ? `Resend code in ${wait}s` : "Resend code"}
              </button>
            )}
            <button type="button" className="au-link" onClick={backToLogin}>
              Back to log in
            </button>
          </div>
        </>
      )}
    </AuthLayout>
  );
}

function LockPanel({ step }) {
  const steps = ["Verify your code", "Set a new password", "Back to your account"];
  return (
    <>
      <style>{css}</style>
      <h2>{step === 3 ? "You're all set!" : "Let's get you back in"}</h2>
      <svg className={step === 3 ? "fp-lock open" : "fp-lock"} viewBox="0 0 120 140" aria-hidden="true">
        <path className="shackle" d="M32 64V42a28 28 0 0 1 56 0v22" />
        <rect x="16" y="60" width="88" height="70" rx="16" />
        <circle cx="60" cy="90" r="9" />
        <path className="slot" d="M60 94v16" />
      </svg>
      <ol className="fp-steps">
        {steps.map((name, i) => {
          const state = i + 1 < step || step === 3 ? "done" : i + 1 === step ? "now" : "";
          return (
            <li key={name} className={state} aria-current={state === "now" ? "step" : undefined}>
              <span>{state === "done" ? <Icon name="check" size={14} /> : i + 1}</span>
              {name}
            </li>
          );
        })}
      </ol>
    </>
  );
}

const css = `
.fp-lock { flex: none; width: clamp(100px, 22vh, 160px); height: auto; margin: 10px 0; overflow: visible; animation: fp-swing 4s ease-in-out infinite; }
.fp-lock .shackle { fill: none; stroke: #fff; stroke-width: 12; stroke-linecap: round; transform-origin: 88px 60px; transition: transform .7s cubic-bezier(.3, 1.6, .5, 1); }
.fp-lock.open .shackle { transform: translateY(-14px) rotate(32deg); }
.fp-lock rect { fill: #ffc933; }
.fp-lock circle { fill: #0c2d57; }
.fp-lock .slot { stroke: #0c2d57; stroke-width: 8; stroke-linecap: round; }
.fp-steps { display: grid; gap: 8px; width: min(320px, 100%); margin: 0; padding: 0; list-style: none; text-align: left; }
.fp-steps li { display: flex; align-items: center; gap: 12px; padding: 10px 14px; border: 1px solid #ffffff33; border-radius: 12px; font-size: .82rem; font-weight: 600; opacity: .7; transition: all .3s; }
.fp-steps li.now { background: #ffffff26; border-color: #ffc933; opacity: 1; transform: scale(1.04); }
.fp-steps li.done { opacity: 1; }
.fp-steps span { width: 26px; height: 26px; display: grid; place-items: center; border-radius: 50%; background: #ffffff2b; font-size: .76rem; }
.fp-steps li.now span { background: #ffc933; color: #0c2d57; }
.fp-steps li.done span { background: #1faa59; animation: au-pop .4s ease; }
@keyframes fp-swing { 25% { transform: rotate(-4deg); } 75% { transform: rotate(4deg); } }
@media (max-width: 860px) {
  .fp-lock { width: 64px; margin: 4px 0; }
  .fp-steps { display: none; }
}
`;
