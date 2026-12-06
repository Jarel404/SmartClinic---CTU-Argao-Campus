import { createRoot } from "react-dom/client";

/* Shows that something is happening, then that it worked.

   const result = await runAction({ pending: "Issuing document...", success: "Document issued" },
     () => sendJson(token, "document-requests/5/issue", "POST", body));

   1. While the request runs, a small card with a spinning circle covers the page, so a second click
      can't send the same thing twice.
   2. When it works, the circle turns into a green check and the message fades away by itself. The
      caller carries on right away; the check does not block anything.
   3. When it fails, the card closes and the error is thrown again, so the screen can show it where
      it already does (inside the form or in a toast).
   Leave `success` out for screens that already show their own "saved" message. */

const css = `
.as-backdrop { position:fixed; inset:0; z-index:2100; display:grid; place-items:center; padding:16px; background:rgba(12,45,87,.35); animation:as-fade .15s ease-out; }
.as-backdrop.done { background:transparent; pointer-events:none; }
.as-card { display:flex; align-items:center; gap:14px; min-width:220px; max-width:min(360px, 100%); padding:16px 22px; border-radius:16px; background:#fff; box-shadow:0 20px 50px rgba(12,45,87,.28); font:600 .92rem/1.35 'Poppins', system-ui, sans-serif; color:#0c2d57; animation:as-pop .18s ease-out; }
.as-card.ok { color:#14663a; animation:as-pop .18s ease-out, as-out .35s ease-in 1.25s forwards; }
.as-spin, .as-check { flex:none; width:34px; height:34px; }
.as-spin circle { fill:none; stroke-width:3.5; }
.as-spin .track { stroke:#dbe7f6; }
.as-spin .arc { stroke:#0b72e7; stroke-linecap:round; stroke-dasharray:60 200; transform-origin:center; animation:as-turn .8s linear infinite; }
.as-check circle { fill:#dff5e7; }
.as-check path { fill:none; stroke:#14663a; stroke-width:3.2; stroke-linecap:round; stroke-linejoin:round; stroke-dasharray:30; stroke-dashoffset:30; animation:as-draw .35s ease-out .1s forwards; }
@keyframes as-turn { to { transform:rotate(360deg); } }
@keyframes as-draw { to { stroke-dashoffset:0; } }
@keyframes as-fade { from { opacity:0; } }
@keyframes as-pop { from { opacity:0; transform:translateY(8px) scale(.97); } }
@keyframes as-out { to { opacity:0; transform:translateY(-6px); } }
@media (prefers-reduced-motion: reduce) {
  .as-backdrop, .as-card { animation:none; } .as-card.ok { animation:as-out .01s linear 1.6s forwards; }
  .as-spin .arc { animation-duration:2.4s; } .as-check path { animation:none; stroke-dashoffset:0; }
}
`;

function Card({ state, text }) {
  const ok = state === "ok";
  return (
    <div className={`as-backdrop${ok ? " done" : ""}`} role="presentation">
      <div className={`as-card${ok ? " ok" : ""}`} role="status" aria-live="polite" aria-busy={!ok}>
        {ok ? (
          <svg className="as-check" viewBox="0 0 36 36" aria-hidden="true">
            <circle cx="18" cy="18" r="16" /><path d="M10.5 18.5l5 5 10-11" />
          </svg>
        ) : (
          <svg className="as-spin" viewBox="0 0 36 36" aria-hidden="true">
            <circle className="track" cx="18" cy="18" r="14" /><circle className="arc" cx="18" cy="18" r="14" />
          </svg>
        )}
        <span>{text}</span>
      </div>
    </div>
  );
}

const MIN_SPIN_MS = 450; // long enough to be seen, even when the server answers at once
const SHOW_OK_MS = 1650;

export async function runAction({ pending = "Working...", success = "" } = {}, task) {
  const host = document.createElement("div");
  const style = document.createElement("style");
  style.textContent = css;
  host.appendChild(style);
  const mount = document.createElement("div");
  host.appendChild(mount);
  document.body.appendChild(host);
  const root = createRoot(mount);
  const close = () => { root.unmount(); host.remove(); };
  root.render(<Card state="busy" text={pending} />);
  const started = Date.now();

  let value;
  try {
    value = await task();
  } catch (error) {
    close();
    throw error;
  }
  const wait = MIN_SPIN_MS - (Date.now() - started);
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  if (success) {
    root.render(<Card state="ok" text={success} />);
    setTimeout(close, SHOW_OK_MS);
  } else {
    close();
  }
  return value;
}
