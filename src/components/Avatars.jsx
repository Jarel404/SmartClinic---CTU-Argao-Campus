/* Profile pictures for the staff pages.

   PatientAvatar shows the patient's uploaded photo, or the default profile
   picture when there is none. AvatarStack is the overlapping row of avatars
   with a count ("3 people waiting at check-in") used on every queue. */

import { useEffect, useState } from "react";
import { staffRequest } from "./bookingsApi";

// Photos for lists that only know the ID number (document requests, clearances).
// Each photo is kept for 15 seconds, so a changed picture shows up soon. A failed request is
// never kept, so a hiccup cannot leave a patient without a picture.
const KEEP_MS = 15000;
const kept = new Map(); // id -> { url, at }
const asking = new Map(); // id -> Promise

function fetchPhoto(token, idNumber) {
  const hit = kept.get(idNumber);
  if (hit && Date.now() - hit.at < KEEP_MS) return Promise.resolve(hit.url);
  if (!asking.has(idNumber)) {
    asking.set(
      idNumber,
      staffRequest(token, `clinic/people/${encodeURIComponent(idNumber)}/photo`)
        .then((data) => {
          const url = data.photoUrl || "";
          kept.set(idNumber, { url, at: Date.now() });
          return url;
        })
        .catch(() => kept.get(idNumber)?.url || "")
        .then((url) => {
          asking.delete(idNumber);
          return url;
        })
    );
  }
  return asking.get(idNumber);
}

// The patient's photo (or the default picture) found by ID number.
export function PersonAvatar({ token, idNumber, name, size = 40 }) {
  const [photo, setPhoto] = useState(() => kept.get(idNumber)?.url || "");
  useEffect(() => {
    let alive = true;
    const load = () => token && idNumber && fetchPhoto(token, idNumber).then((url) => alive && setPhoto(url));
    load();
    const again = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", again);
    window.addEventListener("focus", again);
    return () => { alive = false; document.removeEventListener("visibilitychange", again); window.removeEventListener("focus", again); };
  }, [token, idNumber]);
  return <PatientAvatar patient={{ name, photo }} size={size} />;
}

export function PatientAvatar({ patient, size = 40 }) {
  return (
    <span className="pav" style={{ "--s": `${size}px` }} title={patient.name} aria-hidden="true">
      {patient.photo ? <img src={patient.photo} alt="" /> : (
        <svg viewBox="0 0 40 40">
          <circle cx="20" cy="15.5" r="7.5" />
          <path d="M5.5 40c0-9 6.5-14.5 14.5-14.5S34.5 31 34.5 40z" />
        </svg>
      )}
    </span>
  );
}

// patients: [{ id, name, photo? }]. label finishes the sentence: "waiting at check-in".
export function AvatarStack({ patients, label, max = 5 }) {
  if (patients.length === 0) return null;
  const shown = patients.slice(0, max);
  const extra = patients.length - shown.length;
  return (
    <div className="ad-stack" role="group" aria-label={`${patients.length} ${label}`}>
      <span className="ad-stack-faces">
        {shown.map((patient) => <PatientAvatar key={patient.id} patient={patient} size={36} />)}
        {extra > 0 && <span className="ad-stack-more">+{extra}</span>}
      </span>
      <span className="ad-stack-text">
        <b>{patients.length}</b> {patients.length === 1 ? "person" : "people"} {label}
      </span>
    </div>
  );
}
