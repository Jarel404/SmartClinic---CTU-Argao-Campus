/* PICTURES: save pregnant.png, pwd.png and senior.png in src/assets. */
const images = import.meta.glob("../assets/{pregnant,pwd,senior}.png", { eager: true, import: "default" });

const GROUPS = [
  { file: "pregnant", name: "Pregnant Women", color: "#b4234f", position: "50% 38%" },
  { file: "pwd", name: "Persons with Disability (PWD)", color: "#4c34b0", position: "50% 50%" },
  { file: "senior", name: "Senior Citizens", color: "#a8530a", position: "50% 30%" },
];

export default function PriorityLane() {
  return (
    <section className="wrap pl" aria-labelledby="pl-title">
      <style>{css}</style>

      <header className="pl-head">
        <p className="pl-kicker">Priority lane</p>
        <h2 id="pl-title">We prioritize</h2>
        <p className="pl-sub">Patients in these groups are attended to first at the clinic.</p>
      </header>

      <div className="pl-grid">
        {GROUPS.map(({ file, name, color, position }) => {
          const src = images[`../assets/${file}.png`];
          return (
            <article className="pl-card" key={file} style={{ "--color": color }}>
              <div className="pl-photo">
                {src
                  ? <img src={src} alt="" style={{ objectPosition: position }} />
                  : <span>Add {file}.png</span>}
              </div>
              <div className="pl-foot">
                <h3>{name}</h3>
                <span className="pl-tag">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z" /></svg>
                  Priority
                </span>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

const css = `
/* Clears the old yellow box if it still wraps this section */
.lp .priority { display: block; margin: 0 auto; padding: 0; background: none; border: 0; }
.lp .services { padding-block: 24px 40px; }

/* Fills the page width like the other sections (the outer aside already sets the width) */
.lp .priority .pl.wrap { width: 100%; margin: 0; padding: 40px 0 8px; }
.lp .pl-head { margin: 0 0 22px; }
.lp .pl-kicker { margin: 0 0 6px; color: #0b72e7; font-size: .74rem; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; }
.lp .pl h2 { margin: 0; color: #0c2d57; font-size: clamp(1.45rem, 2.6vw, 1.9rem); font-weight: 700; line-height: 1.2; }
.lp .pl-sub { margin: 8px 0 0; max-width: 620px; color: #5b6b80; font-size: .95rem; line-height: 1.55; }

.lp .pl-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 22px; }
.lp .pl-card { display: flex; flex-direction: column; overflow: hidden; background: #fff; border: 1px solid #dbe5f2; border-top: 4px solid var(--color); border-radius: 16px; box-shadow: 0 1px 2px #0c2d5710, 0 6px 18px #0c2d5710; transition: transform .2s ease, box-shadow .2s ease; }
.lp .pl-card:hover { transform: translateY(-3px); box-shadow: 0 2px 4px #0c2d5712, 0 14px 30px #0c2d5720; }
.lp .pl-photo { aspect-ratio: 3 / 2; overflow: hidden; display: grid; place-items: center; background: #eef3fa; color: var(--color); font-weight: 600; }
.lp .pl-photo img { display: block; width: 100%; height: 100%; object-fit: cover; transition: transform .5s ease; }
.lp .pl-card:hover img { transform: scale(1.04); }
.lp .pl-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 16px 18px 18px; }
.lp .pl-foot h3 { margin: 0; color: #0c2d57; font-size: 1.02rem; font-weight: 700; line-height: 1.3; }
.lp .pl-tag { flex: none; display: inline-flex; align-items: center; gap: 5px; padding: 5px 10px; border-radius: 999px; background: #f2f6fc; color: var(--color); font-size: .72rem; font-weight: 700; letter-spacing: .02em; white-space: nowrap; }
.lp .pl-tag svg { width: 12px; height: 12px; fill: currentColor; }

@media (max-width: 900px) { .lp .pl-grid { gap: 14px; } .lp .pl-foot { flex-direction: column; align-items: flex-start; gap: 8px; } }
@media (max-width: 640px) {
  .lp .priority .pl.wrap { padding-top: 28px; }
  .lp .pl-grid { grid-template-columns: minmax(0, 1fr); }
  .lp .pl-photo { aspect-ratio: 16 / 9; }
  .lp .pl-foot { flex-direction: row; align-items: center; }
}
@media (prefers-reduced-motion: reduce) {
  .lp .pl-card, .lp .pl-photo img { transition: none; }
  .lp .pl-card:hover, .lp .pl-card:hover img { transform: none; }
}
`;
