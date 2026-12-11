import { useEffect, useRef, useState } from "react";
import headerLogo from "../assets/CTU Logo.png";
import ClinicInfo from "./ClinicInfo";
import PriorityLane from "./PriorityLane";
import ClinicServices from "./ClinicServices";
import { confirmLogout } from "./ConfirmDialog";
import CampusFooter from "./CampusFooter";
import MyBookingsCard from "./MyBookingsCard";
import { patientTarget } from "./notificationTargets";
import NotificationBell from "./NotificationBell";

const slideFiles = import.meta.glob("../assets/{first,second,third}.png", { eager: true, import: "default" });
const logoFiles = import.meta.glob("../assets/logo.png", { eager: true, import: "default" });

const LOGO = Object.values(logoFiles)[0];
const SLIDE_RATIO = "1 / 1"; // width / height of your pictures
const SLIDE_DELAY = 2750;

const FOUND = ["first", "second", "third"]
  .map((name) => slideFiles[`../assets/${name}.png`])
  .filter(Boolean);
// The carousel needs three slides, so pictures repeat if there are fewer.
const SLIDES = [0, 1, 2].map((i) => FOUND[i % FOUND.length]);

const HOURS = [
  { day: "Monday to Friday", times: ["8:00 AM to 5:00 PM (no noon break)", "6:00 PM to 9:00 PM"] },
  { day: "Saturday", times: ["8:00 AM to 12:00 noon", "1:00 PM to 5:00 PM"] },
];

const PRIORITY = ["Pregnant women", "Persons with disability (PWD)", "Senior citizens"];

const SERVICE_HOURS = "Monday to Friday, 8:00 AM to 5:00 PM (no noon break)";

// step: [what you do, what the clinic does, time, person in charge, form]
const SERVICES = [
  {
    id: "consultation",
    name: "Consultation and Treatment",
    who: ["All students, personnel and visitors"],
    requirements: ["School Identification Card and Visitor's Pass"],
    duration: "20 minutes",
    steps: [
      ["Submit yourself for check-up, treatment or medical advice", "Accommodates the patient", "30 seconds", "Nurse"],
      ["", "Asks for your name and chief complaint or reason for visiting", "30 seconds", "Nurse"],
      ["Log your name and personal data", "Instructs you to log your name and personal data", "30 seconds", "Nurse", "Daily Treatment Record"],
      ["", "Prepares your treatment record and reviews your health history", "5 minutes", "Nurse", "Patient's Treatment Record"],
      ["", "Takes your vital signs", "3 minutes", "Nurse", "Patient's Treatment Record"],
      ["", "Assesses you and provides treatment, medications and health teaching", "9 minutes", "Physician / Nurse", "Patient's Treatment Record"],
      ["", "Gives follow-up instructions if necessary", "30 seconds", "Physician / Nurse", "Patient's Treatment Record"],
      ["Answer the patient satisfaction survey", "", "1 minute", "Nurse", "Patient's Satisfaction Survey"],
    ],
  },
  {
    id: "emergency",
    name: "Emergency Care",
    who: ["Students, school personnel and visitors who need emergency treatment"],
    requirements: ["None"],
    duration: "6 minutes for assessment and first aid",
    steps: [
      ["The patient is brought to the clinic", "Assesses level of consciousness; circulation, airway and breathing (CAB); injuries and bleeding", "2 minutes", "Physician / Nurse"],
      ["", "Gives first aid", "4 minutes", "Physician / Nurse"],
      ["", "Transports the patient to the most appropriate health facility, accompanying them if necessary", "", "Nurse", "Physician / Nurse's Referral Note"],
      ["", "Notifies the patient's parent or guardian", "", "Nurse"],
      ["", "Documents the incident", "", "Nurse", "Daily Treatment Record"],
      ["", "Follows up on the patient", "", "Nurse"],
    ],
  },
  {
    id: "referral",
    name: "Referral",
    who: ["Students, school personnel and official visitors who need further medical treatment or laboratory examinations"],
    requirements: ["None"],
    duration: "15 minutes",
    steps: [
      ["Visit the clinic for consultation if symptoms persist after treatment, for serious illness, or if you need laboratory work-up", "Evaluates whether you need further observation or immediate referral", "5 minutes", "Physician / Nurse"],
      ["", "Explains the details of the referral", "7 minutes", "Physician / Nurse"],
      ["", "Calls or notifies your parent or guardian", "2 minutes", "Nurse"],
      ["", "Gives you the referral note and asks you to return for follow-up", "1 minute", "Physician / Nurse", "Physician / Nurse's Referral Note"],
    ],
  },
  {
    id: "physical",
    name: "Physical Examination",
    note: "Offered during the enrollment period.",
    who: [
      "All incoming students (undergraduate, special programs and graduate school)",
      "Undergraduate returnees not enrolled for one semester or more",
      "Graduate school and special program returnees not enrolled for two years or more",
      "Transferees",
      "Cross-enrollees",
    ],
    duration: "15 minutes",
    steps: [
      ["Submit your medical requirements", "Screens the requirements", "2 minutes", "Nurse"],
      ["", "Gives you the physical examination report and asks you to fill in your personal information", "1 minute", "Nurse", "Physical Examination Report"],
      ["Fill in your personal information and give the form to the school nurse", "Interviews you about your health history and present conditions, assesses your health and takes vital signs", "10 minutes", "Nurse", "Physical Examination Report"],
      ["", "Informs you of the findings", "1 minute", "Physician / Nurse", "Physical Examination Report"],
      ["", "Directs you to the next step of enrollment", "1 minute", "Physician / Nurse", "Physical Examination Report"],
    ],
  },
];

const EXAM_REQUIREMENTS = [
  {
    group: "Freshmen, shiftees, transferees and returnees",
    items: ["Chest X-ray (PA view) result", "Complete Blood Count", "Medical Certificate", "Drug Test"],
  },
  {
    group: "Food-related programs: BSHM, BSTrM, Food Tech, BTTE major in Foods and Services Technology",
    items: ["Chest X-ray (PA view) result", "Complete Blood Count", "Stool Examination Result", "Medical Certificate", "Drug Test"],
  },
  {
    group: "All BSMAR E students (freshmen and old students)",
    items: ["Chest X-ray (PA view) result", "Audiometry", "Eyesight: Ishihara, Lantern or other color perception test", "HBs Ag", "Psychological test", "Urinalysis", "Complete Blood Count", "Stool Examination Result", "Medical Certificate", "Drug Test"],
    note: "All results must be from DOH and MARINA accredited laboratories.",
  },
];

const NAV = [["Home", "home"], ["Services", "services"], ["Hours", "hours"], ["Contact", "contact"]];

function Carousel() {
  const [{ index, last }, setSlide] = useState({ index: 0, last: 0 });
  const total = SLIDES.length;
  const go = (n) => setSlide((s) => ({ index: (n + total) % total, last: s.index }));
  // -1 = left of the frame, 0 = visible, 1 = right of the frame
  const position = (i, current) => ((i - current + 1 + total) % total) - 1;

  useEffect(() => {
    const timer = setTimeout(() => go(index + 1), SLIDE_DELAY);
    return () => clearTimeout(timer);
  }, [index]);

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

// Default picture shown until patients can upload their own.
function Avatar({ large, src }) {
  return (
    <span className={large ? "profile-avatar large" : "profile-avatar"} aria-hidden="true">
      {src ? <img src={src} alt="" /> : (
        <svg viewBox="0 0 40 40">
          <circle cx="20" cy="15.5" r="7.5" />
          <path d="M5.5 40c0-9 6.5-14.5 14.5-14.5S34.5 31 34.5 40z" />
        </svg>
      )}
    </span>
  );
}

export default function LandingPage({ patient, onLogout, onViewProfile, onBook }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [activeId, setActiveId] = useState(SERVICES[0].id);
  const service = SERVICES.find((s) => s.id === activeId);
  const patientName = patient?.fullName || "Profile";
  const profileRef = useRef(null);

  // Close the profile menu with Escape or by clicking anywhere else.
  useEffect(() => {
    if (!profileOpen) return;
    const onKey = (event) => event.key === "Escape" && setProfileOpen(false);
    const onPointer = (event) => {
      if (!profileRef.current?.contains(event.target)) setProfileOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [profileOpen]);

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
            <span style={{ display: "contents" }} onClick={() => setMenuOpen(false)}><NotificationBell onOpenItem={(item) => {
              const target = patientTarget(item);
              if (!target) return;
              if (target.to === "bookings") document.getElementById("my-bookings")?.scrollIntoView({ behavior: "smooth", block: "start" });
              else onViewProfile?.({ view: "results", tab: target.tab });
            }} /></span>
              <div className="profile-menu" ref={profileRef}>
                <button
                  type="button"
                  className="profile-trigger"
                  aria-expanded={profileOpen}
                  onClick={() => { setMenuOpen(false); setProfileOpen((open) => !open); }}
                >
                  <Avatar src={patient?.photoUrl} />
                  <span className="profile-name">{patientName}</span>
                  <svg className="profile-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
                </button>
                {profileOpen && (
                  <div className="profile-dropdown">
                    <div className="profile-card">
                      <Avatar large src={patient?.photoUrl} />
                      <div>
                        <strong>{patientName === "Profile" ? "My account" : patientName}</strong>
                        <small>{patient?.idNumber ? `ID ${patient.idNumber}` : "Patient"}</small>
                      </div>
                    </div>
                    <button type="button" onClick={() => {
                      setProfileOpen(false);
                      onViewProfile?.();
                    }}>
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21a8 8 0 0 1 16 0" /></svg>
                      View Profile
                    </button>
                    <button type="button" className="logout-action" onClick={async () => {
                      setProfileOpen(false);
                      if (await confirmLogout()) onLogout?.();
                    }}>
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" /></svg>
                      Log Out
                    </button>
                  </div>
                )}
              </div>
          </div>
          <button type="button" className={`menu-btn${menuOpen ? " open" : ""}`} aria-expanded={menuOpen} aria-label={menuOpen ? "Close menu" : "Open menu"} onClick={() => { setProfileOpen(false); setMenuOpen(!menuOpen); }}>
            <span aria-hidden="true"><i /><i /><i /></span>
          </button>
        </div>
      </header>

      <main>
        <MyBookingsCard onBook={onBook} />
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
.lp .links { display: flex; align-items: center; gap: 28px; height: 70px; }
.lp .links a { display: flex; align-items: center; height: 36px; color: var(--navy); font-weight: 500; line-height: 36px; text-decoration: none; }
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

.lp .profile-menu { position: relative; display: flex; align-items: center; }
.lp .profile-trigger { display: flex; align-items: center; gap: 8px; height: 44px; padding: 0 12px 0 5px; border: 1px solid var(--line); border-radius: 30px; background: #fff; color: var(--navy); line-height: 1; transition: border-color .2s, box-shadow .2s, background .2s; }
.lp .profile-trigger:hover, .lp .profile-trigger[aria-expanded="true"] { border-color: var(--blue); background: #f5f9ff; box-shadow: 0 0 0 3px #0b72e71f; }
.lp .profile-trigger:focus-visible { outline: 3px solid #0b72e7; outline-offset: 2px; }
.lp .profile-avatar { position: relative; flex: none; width: 34px; height: 34px; }
.lp .profile-avatar svg { display: block; width: 100%; height: 100%; border-radius: 50%; background: linear-gradient(150deg, #0b72e7, #0c2d57); fill: #fff; }
.lp .profile-avatar::after { content: ""; position: absolute; right: -1px; bottom: -1px; width: 10px; height: 10px; border: 2px solid #fff; border-radius: 50%; background: #1faa59; }
.lp .profile-avatar img { display: block; width: 100%; height: 100%; border-radius: 50%; object-fit: cover; }
.lp .profile-avatar.large { width: 46px; height: 46px; }
.lp .profile-name { max-width: 130px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: .88rem; font-weight: 600; line-height: 1.5; }
.lp .profile-chevron { flex: none; width: 16px; height: 16px; fill: none; stroke: var(--muted); stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; transition: transform .25s; }
.lp .profile-trigger[aria-expanded="true"] .profile-chevron { transform: rotate(180deg); }
.lp .profile-dropdown { position: absolute; z-index: 20; top: calc(100% + 10px); right: 0; width: 250px; padding: 8px; background: #fff; border: 1px solid var(--line); border-radius: 16px; box-shadow: 0 16px 36px rgba(12, 45, 87, .18); transform-origin: top right; animation: profile-pop .22s ease; }
.lp .profile-card { display: flex; align-items: center; gap: 12px; padding: 8px 8px 14px; margin-bottom: 6px; border-bottom: 1px solid var(--line); }
.lp .profile-card div { display: flex; flex-direction: column; min-width: 0; line-height: 1.4; }
.lp .profile-card strong { color: var(--navy); font-size: .9rem; overflow-wrap: anywhere; }
.lp .profile-card small { color: var(--muted); font-size: .76rem; overflow-wrap: anywhere; }
.lp .profile-dropdown button { width: 100%; display: flex; align-items: center; gap: 12px; padding: 10px 12px; border: 0; border-radius: 10px; background: transparent; color: var(--navy); text-align: left; white-space: nowrap; font-size: .88rem; font-weight: 600; transition: background .2s, padding .2s; }
.lp .profile-dropdown button:hover { padding-left: 16px; background: #eef6ff; }
.lp .profile-dropdown button svg { flex: none; width: 19px; height: 19px; fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
.lp .profile-dropdown .logout-action { color: #b3261e; }
.lp .profile-dropdown .logout-action:hover { background: #fdf0ee; }
@keyframes profile-pop { from { opacity: 0; transform: translateY(-8px) scale(.95); } }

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
  .lp .profile-menu { position: static; }
  .lp .profile-trigger { width: 44px; padding: 0; justify-content: center; }
  .lp .profile-name, .lp .profile-chevron { display: none; }
  .lp .profile-dropdown { position: absolute; top: calc(100% + 4px); right: 0; width: min(280px, 100%); }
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
  .lp .profile-dropdown { animation: none; }
  .lp .profile-dropdown button, .lp .profile-chevron { transition: none; }
}
`;