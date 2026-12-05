import { useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";

/* One "Are you sure?" pop-up for the whole app (patients and staff).

   const ok = await confirmAction({ title: "Log out?", message: "...", confirmLabel: "Log out", tone: "danger" });
   if (!ok) return;

   It opens its own window on top of the page, so any screen can call it without
   extra setup. Esc, the Cancel button or a click outside all mean "no". */

const css = `
.cf-backdrop { position:fixed; inset:0; z-index:2000; display:grid; place-items:center; padding:16px; background:rgba(12,45,87,.45); animation:cf-fade .15s ease-out; }
.cf-box { width:min(420px, 100%); padding:24px 22px 18px; border-radius:18px; background:#fff; box-shadow:0 24px 60px rgba(12,45,87,.3); text-align:left; font:400 14px/1.5 'Poppins', system-ui, sans-serif; color:#1b1d21; animation:cf-pop .18s ease-out; }
.cf-icon { display:grid; place-items:center; width:44px; height:44px; margin-bottom:12px; border-radius:12px; background:#e8f1fd; color:#0b72e7; }
.cf-box.danger .cf-icon { background:#fdecec; color:#b3261e; }
.cf-icon svg { width:22px; height:22px; fill:none; stroke:currentColor; stroke-width:1.8; stroke-linecap:round; stroke-linejoin:round; }
.cf-box h2 { margin:0 0 6px; font-size:1.1rem; color:#0c2d57; line-height:1.3; }
.cf-box p { margin:0 0 18px; color:#55606e; font-size:.88rem; }
.cf-actions { display:grid; grid-template-columns:1fr 1fr; gap:10px; }
.cf-actions button { min-height:44px; border-radius:10px; border:1px solid #c7d6ea; background:#fff; color:#0c2d57; font:600 .86rem 'Poppins', system-ui, sans-serif; cursor:pointer; }
.cf-actions .cf-yes { border-color:#0b72e7; background:#0b72e7; color:#fff; }
.cf-box.danger .cf-yes { border-color:#b3261e; background:#b3261e; }
.cf-actions button:focus-visible { outline:3px solid #f2a900; outline-offset:2px; }
@keyframes cf-fade { from { opacity:0; } }
@keyframes cf-pop { from { opacity:0; transform:translateY(8px) scale(.98); } }
@media (prefers-reduced-motion: reduce) { .cf-backdrop, .cf-box { animation:none; } }
`;

const ICONS = {
  question: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17h.01",
  danger: "M12 3l10 18H2zM12 10v5M12 18h.01",
};

function Dialog({ title, message, confirmLabel, cancelLabel, tone, onDone }) {
  const cancelButton = useRef(null);
  const confirmButton = useRef(null);

  // Risky actions start on "Cancel" so a stray Enter key can't confirm them.
  useEffect(() => {
    (tone === "danger" ? cancelButton : confirmButton).current?.focus();
  }, [tone]);

  const onKeyDown = (event) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      onDone(false);
    } else if (event.key === "Tab") {
      // Keep the focus inside the two buttons.
      const first = cancelButton.current;
      const last = confirmButton.current;
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  };

  return (
    <div className="cf-backdrop" role="presentation" onKeyDown={onKeyDown}
      onMouseDown={(event) => event.target === event.currentTarget && onDone(false)}>
      <section className={`cf-box ${tone === "danger" ? "danger" : ""}`} role="alertdialog" aria-modal="true"
        aria-labelledby="cf-title" aria-describedby="cf-text">
        <span className="cf-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path d={tone === "danger" ? ICONS.danger : ICONS.question} /></svg>
        </span>
        <h2 id="cf-title">{title}</h2>
        <p id="cf-text">{message}</p>
        <div className="cf-actions">
          <button type="button" ref={cancelButton} onClick={() => onDone(false)}>{cancelLabel}</button>
          <button type="button" className="cf-yes" ref={confirmButton} onClick={() => onDone(true)}>{confirmLabel}</button>
        </div>
      </section>
    </div>
  );
}

export function confirmAction({
  title = "Are you sure?", message = "", confirmLabel = "Yes, continue", cancelLabel = "Cancel", tone = "normal",
}) {
  return new Promise((resolve) => {
    const host = document.createElement("div");
    const style = document.createElement("style");
    style.textContent = css;
    host.appendChild(style);
    const mount = document.createElement("div");
    host.appendChild(mount);
    document.body.appendChild(host);
    const root = createRoot(mount);
    const before = document.activeElement;
    const finish = (answer) => {
      root.unmount();
      host.remove();
      if (before && typeof before.focus === "function") before.focus();
      resolve(answer);
    };
    root.render(
      <Dialog title={title} message={message} confirmLabel={confirmLabel} cancelLabel={cancelLabel} tone={tone} onDone={finish} />
    );
  });
}

// Wording that is used on more than one screen.
export const confirmLogout = () =>
  confirmAction({
    title: "Log out?",
    message: "You will be signed out of SmartClinic on this device.",
    confirmLabel: "Yes, log out",
    tone: "danger",
  });
