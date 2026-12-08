import { useEffect, useState } from "react";
import headerLogo from "../assets/CTU Logo.png";
import ClinicInfo from "./ClinicInfo";
import PriorityLane from "./PriorityLane";
import ClinicServices from "./ClinicServices";
import CampusFooter from "./CampusFooter";

const slideFiles = import.meta.glob("../assets/{first,second,third}.png", { eager: true, import: "default" });

const SLIDE_RATIO = "1 / 1"; // width / height of your pictures
const SLIDE_DELAY = 2750;

const FOUND = ["first", "second", "third"]
  .map((name) => slideFiles[`../assets/${name}.png`])
  .filter(Boolean);
// The carousel needs three slides, so pictures repeat if there are fewer.
const SLIDES = [0, 1, 2].map((i) => FOUND[i % FOUND.length]);

const NAV = [["Home", "home"], ["Services", "services"], ["Hours", "hours"], ["Contact", "contact"]];

function Carousel() {
  const [{ index, last }, setSlide] = useState({ index: 0, last: 0 });
  const total = SLIDES.length;
  const go = (n) => setSlide((s) => ({ index: (n + total) % total, last: s.index }));
  // -1 = left of the frame, 0 = visible, 1 = right of the frame
  const position = (i, current) => ((i - current + 1 + total) % total) - 1;

  useEffect(() => {
    const timer = setTimeout(
      () => setSlide((s) => ({ index: (s.index + 1) % total, last: s.index })),
      SLIDE_DELAY
    );
    return () => clearTimeout(timer);
  }, [index, total]);

  return (
    <div className="carousel" style={{ aspectRatio: SLIDE_RATIO }} role="region"
      aria-roledescription="carousel" aria-label="Clinic announcements">
      {SLIDES.map((src, i) => {
        const jump = Math.abs(position(i, index) - position(i, last)) > 1;
        return (
          <div key={i} className={jump ? "slide jump" : "slide"} aria-hidden={i !== index}
            style={{ transform: `translateX(${position(i, index) * 100}%)` }}>
            {src ? <img src={src} alt={`Clinic announcement ${i + 1}`} />
              : <span>Add first.png, second.png and third.png to src/assets</span>}
          </div>
        );
      })}
      <button type="button" className="arrow prev" aria-label="Previous slide" onClick={() => go(index - 1)}>&#8249;</button>
      <button type="button" className="arrow next" aria-label="Next slide" onClick={() => go(index + 1)}>&#8250;</button>
      <div className="dots">
        {SLIDES.map((_, i) => (
          <button type="button" key={i} aria-label={`Go to slide ${i + 1}`}
            aria-current={i === index} onClick={() => go(i)} />
        ))}
      </div>
    </div>
  );
}

export default function LandingPage({ onBook, onLogin }) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="lp" id="home">
      <style>{css}</style>

      <header className="nav">
        <div className="wrap nav-row">
          <a href="#home" className="logo">
          <img src={headerLogo} alt="" />
          <span className="logo-text">
            <strong>Smart<em>Clinic</em></strong>
            <small>Kahimsug Clinic</small>
          </span>
        </a>
          <nav className={menuOpen ? "links open" : "links"}>
            {NAV.map(([label, id]) => (
              <a key={id} href={`#${id}`} onClick={() => setMenuOpen(false)}>{label}</a>
            ))}
          </nav>
          <div className="nav-tools">
            <button type="button" className="nav-login" onClick={onLogin}>Log in</button>
          </div>
          <button type="button" className={`menu-btn${menuOpen ? " open" : ""}`} aria-expanded={menuOpen} aria-label={menuOpen ? "Close menu" : "Open menu"} onClick={() => setMenuOpen(!menuOpen)}>
            <span aria-hidden="true"><i /><i /><i /></span>
          </button>
        </div>
      </header>

      <main>
        <section className="hero">
          <div className="wrap hero-grid">
            <Carousel />
            <ClinicInfo />
          </div>
        </section>

        <aside className="wrap priority" aria-labelledby="priority-title">
          <PriorityLane />
        </aside>

        <section className="wrap services" id="services">
         <ClinicServices onBook={onBook} />
        </section>
      </main>

     
        <CampusFooter />
      
    </div>
  );
}

const css = `
@import url('https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap');

html { scroll-behavior: smooth; }
body { margin: 0; }
#root { width: 100%; max-width: none; margin: 0; padding: 0; }
.lp {
  --blue: #0b72e7; --blue-text: #0867c9; --navy: #0c2d57; --mist: #f3f7fc; --line: #dde6f1; --muted: #55606e;
  width: 100%; text-align: left; background: #fff; color: #1b1d21;
  font: 400 15px/1.65 'Poppins', system-ui, sans-serif;
}
.lp *, .lp *::before, .lp *::after { box-sizing: border-box; }
.lp h1, .lp h2, .lp h3, .lp h4, .lp h5 { margin: 0 0 10px; line-height: 1.3; color: var(--navy); font-family: inherit; letter-spacing: normal; }
.lp h1 { font-size: clamp(1.8rem, 4vw, 2.6rem); font-weight: 700; }
.lp h2 { font-size: 1.35rem; font-weight: 600; }
.lp h3 { font-size: 1rem; font-weight: 600; }
.lp h4 { font-size: 1rem; font-weight: 600; margin-top: 28px; }
.lp h5 { font-size: .9rem; font-weight: 600; }
.lp p { margin: 0 0 8px; }
.lp ul { margin: 0; padding-left: 20px; }
.lp a { color: var(--blue-text); }
.lp a:focus-visible, .lp button:focus-visible { outline: 3px solid #f2a900; outline-offset: 2px; }
.lp button { font-family: inherit; cursor: pointer; }
.lp .wrap { width: min(1280px, 100% - 48px); margin-inline: auto; }
.lp .muted, .lp .lead { color: var(--muted); }
.lp [id] { scroll-margin-top: 84px; }

.lp .nav { position: sticky; top: 0; z-index: 10; background: #fff; border-bottom: 1px solid var(--line); }
.lp .nav-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; min-height: 70px; }
.lp .logo { display: flex; align-items: center; gap: 10px; font-size: 1.3rem; font-weight: 700; line-height: 1.2; text-decoration: none; }
.lp .logo img { display: block; height: 56px; width: auto; }
.lp .logo-text { display: block; padding-left: 12px; border-left: 2px solid #dde6f1; }
.lp .logo-text strong { display: block; font-size: 1.5rem; line-height: 1.15; color: #0c2d57; }
.lp .logo-text em { font-style: normal; color: #d89b00; }
.lp .logo .logo-text small { font-size: .85rem; font-weight: 600; color: #0c2d57; }
.lp .logo small { display: block; font-size: .72rem; font-weight: 400; color: var(--muted); }
.lp .links { display: flex; gap: 28px; }
.lp .links a { color: var(--navy); font-weight: 500; text-decoration: none; }
.lp .links a:hover { color: var(--blue-text); text-decoration: underline; }
.lp .menu-btn { display: none; padding: 6px 14px; background: #fff; border: 1px solid var(--line); border-radius: 8px; color: var(--navy); }
.lp .nav-row { position: relative; }
.lp .links { margin-left: auto; margin-right: 28px; }
.lp .nav-tools { display: flex; align-items: center; gap: 14px; }
.lp .menu-btn span { display: grid; gap: 4px; width: 18px; }
.lp .menu-btn i { display: block; height: 2px; border-radius: 2px; background: var(--navy); transition: transform .25s, opacity .2s; }
.lp .menu-btn.open i:nth-child(1) { transform: translateY(6px) rotate(45deg); }
.lp .menu-btn.open i:nth-child(2) { opacity: 0; }
.lp .menu-btn.open i:nth-child(3) { transform: translateY(-6px) rotate(-45deg); }
@keyframes lp-drop { from { opacity: 0; transform: translateY(-6px); } to { opacity: 1; transform: none; } }


.lp .hero { background: var(--mist); padding-block: 48px; }
.lp .hero-grid { display: grid; grid-template-columns: minmax(0, 480px) minmax(0, 1fr); gap: 40px; align-items: center; }
@media (max-width: 1100px) { .lp .hero-grid { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 28px; } }
.lp .hours { margin-top: 24px; padding: 24px; background: #fff; border: 1px solid var(--line); border-radius: 14px; }
.lp .day { padding-top: 12px; margin-top: 12px; border-top: 1px solid var(--line); }
.lp .day h3 { color: var(--blue-text); margin-bottom: 4px; }
.lp .day p { margin: 0; }

.lp .carousel { position: relative; width: 100%; overflow: hidden; border-radius: 16px; background: #fff; }
.lp .slide { position: absolute; inset: 0; display: grid; place-items: center; padding: 24px; text-align: center; color: var(--muted); transition: transform .6s ease; }
.lp .slide.jump { transition: none; }
.lp .slide img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; }
.lp .carousel button { position: absolute; z-index: 1; bottom: 12px; border: 0; }
.lp .carousel .arrow { width: 34px; height: 34px; border-radius: 50%; background: #fff; color: var(--navy); font-size: 22px; line-height: 1; box-shadow: 0 1px 6px #0004; }
.lp .arrow.prev { left: 12px; }
.lp .arrow.next { right: 12px; }
.lp .dots { position: absolute; z-index: 1; bottom: 18px; left: 50%; transform: translateX(-50%); display: flex; gap: 8px; padding: 6px 10px; border-radius: 20px; background: #fff; }
.lp .dots button { position: static; display: block; width: 10px; height: 10px; padding: 0; border-radius: 50%; background: #aac3e0; }
.lp .dots button[aria-current="true"] { background: var(--blue); }

.lp .priority { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px; margin-top: 32px; padding: 22px 28px; background: #fff6df; border: 2px solid #f2a900; border-radius: 14px; }
.lp .priority h2, .lp .priority p { margin: 0; }
.lp .priority ul { display: flex; flex-wrap: wrap; gap: 10px; list-style: none; padding: 0; }
.lp .priority li { padding: 7px 16px; background: #fff; border-radius: 24px; font-weight: 600; color: var(--navy); }

.lp .services { padding-block: 56px; }
.lp .tabs { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin: 20px 0; }
.lp .tabs button { padding: 14px 10px; font-size: .9rem; font-weight: 600; color: var(--blue-text); background: #fff; border: 1.5px solid var(--line); border-radius: 10px; }
.lp .tabs button:hover { border-color: var(--blue); }
.lp .tabs button[aria-pressed="true"] { background: var(--blue); border-color: var(--blue); color: #fff; }
.lp .panel { padding: clamp(18px, 4vw, 36px); border: 1px solid var(--line); border-radius: 16px; }
.lp .panel-title { font-size: 1.35rem; }
.lp .facts { display: grid; grid-template-columns: 2fr 1.4fr 1fr; gap: 16px; margin: 16px 0 0; padding: 16px 20px; background: var(--mist); border-radius: 10px; }
.lp .facts dt { font-size: .8rem; color: var(--muted); }
.lp .facts dd { margin: 0; font-weight: 600; }
.lp .info { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(280px, 100%), 1fr)); column-gap: 32px; }
.lp .reqs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; }
.lp .reqs > div { padding: 16px; border: 1px solid var(--line); border-radius: 10px; font-size: .9rem; }
.lp .reqs p { margin: 12px 0 0; }
.lp .reminder { margin-top: 14px; font-weight: 600; color: var(--navy); }
.lp .steps { list-style: none; margin: 0; padding: 0; }
.lp .steps li { display: flex; gap: 16px; padding-block: 16px; border-top: 1px solid var(--line); }
.lp .steps p { margin: 0 0 4px; }
.lp .num { flex: 0 0 32px; height: 32px; display: grid; place-items: center; border-radius: 50%; background: var(--blue); color: #fff; font-weight: 600; font-size: .85rem; }
.lp .meta { display: flex; flex-wrap: wrap; gap: 6px; padding-top: 4px; }
.lp .meta span { padding: 2px 10px; border-radius: 20px; background: var(--mist); font-size: .78rem; color: var(--muted); }

.lp footer { background: var(--navy); color: #fff; padding-block: 40px 20px; }
.lp footer h2 { color: #fff; font-size: 1.1rem; }
.lp footer a { color: #bcdcff; }
.lp .foot { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 24px; }
.lp .copy { margin-top: 28px; padding-top: 16px; border-top: 1px solid #ffffff33; font-size: .82rem; }

@media (max-width: 800px) {
  .lp .wrap { width: calc(100% - 32px); }
  .lp .nav-row { flex-wrap: wrap; min-height: 64px; padding-block: 8px; gap: 10px; }
  .lp .logo { flex: 1 1 auto; min-width: 0; gap: 8px; }
  .lp .logo img { height: 42px; }
  .lp .logo-text { padding-left: 10px; min-width: 0; }
  .lp .logo-text strong { font-size: 1.1rem; }
  .lp .logo .logo-text small { font-size: .7rem; }
  .lp .nav-tools { gap: 8px; }
  .lp .menu-btn { display: grid; place-items: center; flex: none; width: 44px; height: 44px; padding: 0; border-radius: 50%; }
  .lp .links { order: 5; display: none; width: 100%; height: auto; margin: 0; flex-direction: column; align-items: stretch; gap: 2px; padding-block: 6px 12px; border-top: 1px solid var(--line); }
  .lp .links.open { display: flex; animation: lp-drop .2s ease-out; }
  .lp .links a { height: 48px; line-height: 48px; padding: 0 12px; border-radius: 10px; font-size: .98rem; }
  .lp .links a:active { background: #eef6ff; }
  .lp .nav-login { min-height: 44px; }
  .lp .hero-grid { grid-template-columns: minmax(0, 1fr); gap: 32px; }
  .lp .carousel { max-width: 520px; justify-self: center; }
  .lp .tabs { grid-template-columns: repeat(2, 1fr); }
  .lp .facts, .lp .reqs { grid-template-columns: 1fr; }
}
@media (max-width: 400px) {
  .lp .nav-row { gap: 6px; }
  .lp .nav-tools { gap: 6px; }
  .lp .logo { gap: 6px; }
  .lp .logo img { height: 38px; }
  .lp .logo-text { padding-left: 8px; }
  .lp .logo-text strong { font-size: 1rem; }
  .lp .logo .logo-text small { font-size: .64rem; }
}
@media (prefers-reduced-motion: reduce) {
  html { scroll-behavior: auto; }
  .lp .slide { transition: none; }
}
  .lp .nav-login { padding: 7px 18px; border: 0; border-radius: 8px; background: #0b72e7; color: #fff; font-weight: 600; }
`;