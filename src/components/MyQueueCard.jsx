import { useApi } from "./clinicApi";

const readToken = () => {
  try { return sessionStorage.getItem("smartclinic.session") || ""; } catch { return ""; }
};

const STAGE_TEXT = {
  "Check-In": "You're checked in and waiting for your turn.",
  "With Nurse": "The nurse is ready for you. Please go to the clinic nurse.",
  "With Doctor": "The doctor is ready for you. Please proceed to the consultation room.",
};

// Shown to a patient only while they are in today's clinic line.
export default function MyQueueCard() {
  const token = readToken();
  const { data } = useApi(token, "me/queue", { every: 20000, enabled: Boolean(token) });
  if (!data?.inQueue) return null;

  const waiting = data.stage === "Check-In";
  const estimate = data.waitMinutes === 0 ? "You're next" : `About ${data.waitMinutes} min`;
  return (
    <section className="mq" aria-live="polite" aria-label="Your place in the clinic queue">
      <style>{css}</style>
      <div className="mq-main">
        <p className="mq-kicker">Today at the clinic</p>
        <h2>{STAGE_TEXT[data.stage] || "You are in today's queue."}</h2>
        {waiting && <p className="mq-hint">The estimate is based on how long recent visits took, so it can change.</p>}
      </div>
      {waiting && (
        <div className="mq-stats">
          <div><b>#{data.position}</b><span>in line</span></div>
          <div><b>{estimate}</b><span>estimated wait</span></div>
        </div>
      )}
    </section>
  );
}

const css = `
.mq { display:flex; align-items:center; justify-content:space-between; gap:18px; flex-wrap:wrap; max-width:1180px; margin:16px auto 0; padding:16px 20px; border-radius:16px; background:linear-gradient(135deg,#0c2d57,#0b72e7); color:#fff; box-shadow:0 10px 26px rgba(12,45,87,.18); font-family:'Poppins',system-ui,sans-serif; }
.mq-main { flex:1 1 260px; min-width:0; }
.mq-kicker { margin:0 0 2px; font-size:.72rem; font-weight:600; letter-spacing:.12em; text-transform:uppercase; color:#ffc933; }
.lp .mq h2, .mq h2 { margin:0; font-size:1.05rem; line-height:1.4; font-weight:600; color:#fff; }
.mq-hint { margin:6px 0 0; font-size:.78rem; color:#cfe0f7; }
.mq-stats { display:flex; gap:12px; }
.mq-stats div { min-width:104px; padding:10px 14px; border-radius:12px; background:rgba(255,255,255,.14); text-align:center; }
.mq-stats b { display:block; font-size:1.15rem; line-height:1.3; } .mq-stats span { font-size:.72rem; color:#cfe0f7; }
@media (max-width:640px) { .mq { margin:12px 16px 0; padding:14px 16px; } .mq-stats { width:100%; } .mq-stats div { flex:1; } }
`;
