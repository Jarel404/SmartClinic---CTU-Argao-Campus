import { useEffect, useRef, useState } from "react";
import logo from "../assets/CTU Logo.png";

const COVER_MS = 850; // time before the next page appears
const REVEAL_MS = 500; // time the curtain takes to leave

/* Animated redirect between pages.
   go("login", { label: "Opening log in", apply: () => {} })
   Leave out the label to change pages without the animation. */
export function usePageTransition(setPage) {
  const [curtain, setCurtain] = useState(null);
  const busy = useRef(false);
  const timers = useRef([]);
  const pointer = useRef(null);

  useEffect(() => {
    const remember = (e) => (pointer.current = { x: e.clientX, y: e.clientY, at: Date.now() });
    window.addEventListener("pointerdown", remember, true);
    return () => {
      window.removeEventListener("pointerdown", remember, true);
      timers.current.forEach(clearTimeout);
    };
  }, []);

  const go = (next, { label, apply } = {}) => {
    if (busy.current) return;
    const swap = () => {
      apply?.();
      setPage(next);
      window.scrollTo({ top: 0, behavior: "instant" });
    };
    if (!label || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      swap();
      return;
    }

    busy.current = true;
    timers.current.forEach(clearTimeout);
    // The circle grows from where the user clicked.
    const recent = pointer.current && Date.now() - pointer.current.at < 1500;
    const origin = recent
      ? { x: `${pointer.current.x}px`, y: `${pointer.current.y}px` }
      : { x: "50%", y: "50%" };
    setCurtain({ phase: "cover", label, ...origin });

    timers.current = [
      setTimeout(() => {
        swap();
        busy.current = false;
        setCurtain((current) => ({ ...current, phase: "reveal" }));
      }, COVER_MS),
      setTimeout(() => setCurtain(null), COVER_MS + REVEAL_MS),
    ];
  };

  return [go, curtain];
}

export function PageCurtain({ curtain }) {
  if (!curtain) return null;
  return (
    <div className={`pt ${curtain.phase}`} style={{ "--x": curtain.x, "--y": curtain.y }} role="status">
      <style>{css}</style>
      <div className="pt-box">
        <img src={logo} alt="" />
        <svg viewBox="0 0 240 48" aria-hidden="true">
          <path pathLength="1" d="M0 28H80l12-12 14 24 18-36 18 40 12-16h86" />
        </svg>
        <p>{curtain.label}</p>
      </div>
    </div>
  );
}

const css = `
.pt { position: fixed; inset: 0; z-index: 999; display: grid; place-items: center; background: linear-gradient(135deg, #0c2d57, #0b72e7); color: #fff; font-family: 'Poppins', system-ui, sans-serif; }
.pt.cover { animation: pt-in .5s cubic-bezier(.6, 0, .3, 1) both; }
.pt.reveal { animation: pt-out .5s ease both; pointer-events: none; }
.pt-box { display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 16px; text-align: center; animation: pt-up .4s ease .2s both; }
.pt-box img { width: 76px; height: 76px; object-fit: contain; border-radius: 50%; animation: pt-beat .85s ease infinite; }
.pt-box svg { width: 220px; height: 44px; fill: none; stroke: #ffc933; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
.pt-box path { stroke-dasharray: 1; animation: pt-draw .8s ease-in-out infinite; }
.pt-box p { margin: 0; font-size: 1rem; font-weight: 600; }
@keyframes pt-in { from { clip-path: circle(0 at var(--x) var(--y)); } to { clip-path: circle(150% at var(--x) var(--y)); } }
@keyframes pt-out { from { opacity: 1; transform: none; } to { opacity: 0; transform: translateY(-28px); } }
@keyframes pt-up { from { opacity: 0; transform: translateY(14px); } }
@keyframes pt-beat { 30% { transform: scale(1.12); } }
@keyframes pt-draw { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
`;