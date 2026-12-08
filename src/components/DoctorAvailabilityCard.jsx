import { useEffect, useState } from "react";
import { css, daysAway, longDate, span, when } from "./doctorSchedule";

/* Public card: when the clinic doctor is on campus. Kept in its own small file so the
   public pages do not have to load the staff screens. */

export function DoctorAvailabilityCard({ limit = 4 }) {
  const [state, setState] = useState({ loading: true, failed: false, today: "", schedules: [] });

  useEffect(() => {
    let active = true;
    fetch("/api/doctor-schedule")
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error("bad response"))))
      .then((data) => active && setState({ loading: false, failed: false, today: data.today, schedules: data.schedules || [] }))
      .catch(() => active && setState({ loading: false, failed: true, today: "", schedules: [] }));
    return () => { active = false; };
  }, []);

  const shown = state.schedules.slice(0, limit);
  return (
    <div className="dav" id="doctor-schedule">
      <style>{css}</style>
      <h4>When the doctor is on campus</h4>
      <p>The doctor visits only for important events and medical examinations. The nurse is in the clinic during opening hours.</p>
      {state.loading ? (
        <p className="none">Loading the schedule...</p>
      ) : state.failed ? (
        <p className="none">The schedule can't be loaded right now. Please try again later.</p>
      ) : shown.length === 0 ? (
        <p className="none">No doctor visit is scheduled yet. Check again later or ask the clinic.</p>
      ) : (
        <ul>
          {shown.map((item, index) => (
            <li key={item.id} className={index === 0 ? "next" : ""}>
              <b>{longDate(item.date)}</b>
              {index === 0 ? <span className="tag">{when(daysAway(item.date, state.today))}</span> : <span />}
              <span>{span(item)}</span>
              {item.note && <small>{item.note}</small>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
