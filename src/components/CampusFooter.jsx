/* LOGOS: save ctu.png, asean.png and tuv.png in src/assets. */
const logos = import.meta.glob("../assets/{ctu,asean,tuv}.png", { eager: true, import: "default" });

function Logo({ file, alt }) {
  const src = logos[`../assets/${file}.png`];
  return src
    ? <img className={`cf-${file}`} src={src} alt={alt} />
    : <span className="cf-missing">{file}.png</span>;
}

const MAP = "https://www.google.com/maps/search/?api=1&query=Cebu+Technological+University+Argao+Campus";

function Icon({ d }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;
}

export default function CampusFooter() {
  return (
    <footer id="contact" className="cf">
      <style>{css}</style>
      <div className="cf-wrap">
        <div className="cf-grid">
          <section className="cf-brand">
            <div className="cf-seal">
              <Logo file="ctu" alt="Cebu Technological University seal" />
              <div>
                <strong>SmartClinic</strong>
                <span>CTU Argao Campus Medical Clinic</span>
              </div>
            </div>
            <p>Book a visit, request medical documents and follow your clearance online, so students and staff spend less time in line and more time in class.</p>
          </section>

          <section className="cf-col">
            <h2>Contact us</h2>
            <ul>
              <li><Icon d="M12 21s-7-6.2-7-11.2A7 7 0 0 1 19 9.8C19 14.8 12 21 12 21zM12 12.2a2.4 2.4 0 1 0 0-4.8 2.4 2.4 0 0 0 0 4.8z" />
                <span>Ed Kintanar Street, Lamacan, Argao, Cebu, Philippines <a href={MAP} target="_blank" rel="noreferrer">View on map</a></span></li>
              <li><Icon d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z" />
                <span><a href="tel:+63324858290">(032) 485-8290</a><br />(032) 485-1109 loc 1702</span></li>
              <li><Icon d="M4 6h16v12H4zM4 7l8 6 8-6" />
                <span><a href="mailto:ctu.argao@yahoo.com">ctu.argao@yahoo.com</a></span></li>
              <li><Icon d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.6 3.7 5.6 3.7 9s-1.2 6.4-3.7 9c-2.5-2.6-3.7-5.6-3.7-9S9.5 5.6 12 3z" />
                <span><a href="http://www.argao.ctu.edu.ph" target="_blank" rel="noreferrer">www.argao.ctu.edu.ph</a></span></li>
            </ul>
          </section>

          <section className="cf-col">
            <h2>Visit the clinic</h2>
            <p>Walk-ins are welcome. Booking online saves you a place in the queue, and the opening hours are shown under Clinic Info on this site.</p>
            <p className="cf-alert"><b>Emergency?</b> Do not wait for an appointment. Call <a href="tel:911">911</a> or go to the nearest hospital.</p>
          </section>
        </div>

        <div className="cf-bar">
          <div className="cf-marks">
            <Logo file="asean" alt="ASEAN logo" />
            <Logo file="tuv" alt="TÜV Rheinland certified" />
            <small>ISO 9001:2015 certified<br />TÜV ID 9108652629</small>
          </div>
          <p>Republic of the Philippines · Cebu Technological University · Argao Campus<br />
            &copy; {new Date().getFullYear()} SmartClinic. Your health information stays private and is used only for your care.</p>
        </div>
      </div>
    </footer>
  );
}

const css = `
.lp footer.cf { background:#0c2347; color:#c9d6ec; font-family:'Poppins',system-ui,sans-serif; border-top:4px solid #ffc933; }
.lp .cf-wrap { max-width:1180px; margin:0 auto; padding:44px 20px 22px; }
.lp .cf-grid { display:grid; grid-template-columns:1.3fr 1.2fr 1fr; gap:40px; }
.lp .cf-seal { display:flex; align-items:center; gap:14px; margin-bottom:14px; }
.lp .cf-seal strong { display:block; color:#fff; font-size:1.3rem; line-height:1.2; }
.lp .cf-seal span { display:block; font-size:.8rem; color:#ffc933; }
.lp .cf-ctu { height:64px; width:64px; }
.lp .cf-brand p, .lp .cf-col p { margin:0 0 12px; font-size:.86rem; line-height:1.6; color:#b4c3de; }
.lp .cf-col h2 { margin:0 0 14px; font-size:.82rem; font-weight:600; letter-spacing:.12em; text-transform:uppercase; color:#fff; }
.lp .cf-col ul { list-style:none; margin:0; padding:0; display:grid; gap:14px; }
.lp .cf-col li { display:grid; grid-template-columns:20px minmax(0,1fr); gap:12px; font-size:.86rem; line-height:1.55; }
.lp .cf-col li svg { width:20px; height:20px; margin-top:2px; fill:none; stroke:#ffc933; stroke-width:1.8; stroke-linecap:round; stroke-linejoin:round; }
.lp .cf-col li span { overflow-wrap:anywhere; }
.lp .cf-col li a:last-child:not(:only-child) { display:block; }
.lp footer.cf a { color:#fff; text-decoration:none; border-bottom:1px solid rgba(255,255,255,.35); }
.lp footer.cf a:hover { color:#ffc933; border-color:#ffc933; }
.lp footer.cf a:focus-visible { outline:2px solid #ffc933; outline-offset:3px; }
.lp .cf-alert { padding:12px 14px; border-left:3px solid #ffc933; border-radius:6px; background:rgba(255,255,255,.07); color:#e6edf9; }
.lp .cf-bar { display:flex; align-items:center; justify-content:space-between; gap:20px; margin-top:34px; padding-top:20px; border-top:1px solid rgba(255,255,255,.14); }
.lp .cf-marks { display:flex; align-items:center; gap:14px; flex-wrap:wrap; }
.lp .cf-marks img { display:block; width:auto; object-fit:contain; background:#fff; border-radius:8px; padding:4px 8px; }
.lp .cf-asean { height:44px; }
.lp .cf-tuv { height:44px; max-width:130px; }
.lp .cf-marks small { font-size:.7rem; line-height:1.4; color:#9fb0cf; }
.lp .cf-bar > p { margin:0; font-size:.74rem; line-height:1.6; color:#9fb0cf; text-align:right; }
.lp .cf-missing { min-width:44px; height:44px; display:grid; place-items:center; border:1px dashed #6f84ab; border-radius:8px; color:#9fb0cf; font-size:.65rem; padding:0 6px; }
@media (max-width:900px) {
  .lp .cf-grid { grid-template-columns:1fr 1fr; gap:30px; }
  .lp .cf-brand { grid-column:1 / -1; }
}
@media (max-width:620px) {
  .lp .cf-wrap { padding:34px 16px 20px; }
  .lp .cf-grid { grid-template-columns:minmax(0,1fr); }
  .lp .cf-bar { flex-direction:column; align-items:flex-start; }
  .lp .cf-bar > p { text-align:left; }
}
`;
