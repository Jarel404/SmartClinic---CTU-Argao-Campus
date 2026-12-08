import logo from "../assets/CTU Logo.png";

// Shown while a page's code is still loading. It has its own colours, so it looks the same
// in light and dark mode and never flashes a black screen with plain text.
export default function PageLoader({ label = "Loading SmartClinic" }) {
  return (
    <main className="pl" aria-busy="true">
      <style>{css}</style>
      <div className="pl-box" role="status">
        <span className="pl-ring"><img src={logo} alt="" /></span>
        <svg viewBox="0 0 240 48" aria-hidden="true">
          <path pathLength="1" d="M0 28H80l12-12 14 24 18-36 18 40 12-16h86" />
        </svg>
        <p>{label}<i>.</i><i>.</i><i>.</i></p>
      </div>
    </main>
  );
}

const css = `
.pl { position:fixed; inset:0; z-index:900; display:grid; place-items:center; background:linear-gradient(135deg,#0c2d57,#0b72e7); color:#fff; font-family:'Poppins',system-ui,sans-serif; animation:pl-in .25s ease .12s both; }
.pl-box { display:flex; flex-direction:column; align-items:center; gap:12px; padding:16px; text-align:center; }
.pl-ring { position:relative; width:92px; height:92px; display:grid; place-items:center; }
.pl-ring::before { content:""; position:absolute; inset:0; border-radius:50%; border:4px solid rgba(255,255,255,.22); border-top-color:#ffc933; animation:pl-spin 1s linear infinite; }
.pl-ring img { width:68px; height:68px; object-fit:contain; border-radius:50%; animation:pl-beat 1.1s ease infinite; }
.pl-box svg { width:220px; height:44px; fill:none; stroke:#ffc933; stroke-width:3; stroke-linecap:round; stroke-linejoin:round; }
.pl-box path { stroke-dasharray:1; animation:pl-draw 1.1s ease-in-out infinite; }
.pl-box p { margin:0; font-size:1rem; font-weight:600; color:#fff; }
.pl-box i { font-style:normal; animation:pl-dot 1.2s infinite; }
.pl-box i:nth-child(2) { animation-delay:.2s; } .pl-box i:nth-child(3) { animation-delay:.4s; }
@keyframes pl-in { from { opacity:0; } }
@keyframes pl-spin { to { transform:rotate(360deg); } }
@keyframes pl-beat { 30% { transform:scale(1.1); } }
@keyframes pl-draw { from { stroke-dashoffset:1; } to { stroke-dashoffset:0; } }
@keyframes pl-dot { 0%,80%,100% { opacity:.2; } 40% { opacity:1; } }
@media (prefers-reduced-motion: reduce) { .pl-ring::before, .pl-ring img, .pl-box path, .pl-box i { animation:none; } }
`;
