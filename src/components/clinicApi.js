import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { staffRequest } from "./bookingsApi";

/* Talks to the clinic API (Backend/app/api/clinic.py).

   The queue, vitals and consultations live in SQL Server, so every staff
   member sees the same data on any computer. The queue is refreshed every
   few seconds and again right after each change. */

const REFRESH_MS = 5000;

// Profile photos of the people in the queue. The queue itself only says who has a
// photo; each photo is fetched once (again only if the patient changes it).
function usePatientPhotos(token, patients) {
  const [photos, setPhotos] = useState({});
  const asked = useRef(new Set());

  useEffect(() => {
    for (const patient of patients) {
      const key = `${patient.patientId}:${patient.photoVersion}`;
      if (!patient.hasPhoto || asked.current.has(key)) continue;
      asked.current.add(key);
      staffRequest(token, `clinic/patients/${patient.patientId}/photo`)
        .then((data) => setPhotos((previous) => ({ ...previous, [key]: data.photoUrl })))
        .catch(() => asked.current.delete(key));
    }
  }, [patients, token]);

  return photos;
}

export function useClinicQueue(token) {
  const [state, setState] = useState({ patients: [], documents: [], activity: [], staff: [], loading: true, error: "" });
  const [tick, setTick] = useState(0);

  // A slow server must not make the page throw its answer away: one request at a time, and a
  // refresh asked for meanwhile runs right after it.
  const busy = useRef(false);
  const again = useRef(false);
  const loadRef = useRef(() => {});
  useEffect(() => {
    let active = true;
    const load = () => {
      if (busy.current) { again.current = true; return; }
      busy.current = true;
      staffRequest(token, "clinic/queue")
        .then((data) => active && setState({
          patients: data.patients, documents: data.documents, activity: data.activity, staff: data.staff || [],
          loading: false, error: "",
        }))
        .catch((error) => active && setState((prev) => ({ ...prev, loading: false, error: error.message })))
        .finally(() => {
          busy.current = false;
          if (active && again.current) { again.current = false; load(); }
        });
    };
    loadRef.current = load;
    load();
    return () => { active = false; busy.current = false; again.current = false; };
  }, [token]);

  useEffect(() => { if (tick) loadRef.current(); }, [tick]);

  useEffect(() => {
    const timer = setInterval(() => setTick((n) => n + 1), REFRESH_MS);
    return () => clearInterval(timer);
  }, []);

  const reload = useCallback(() => setTick((n) => n + 1), []);

  // Every action returns the server's answer and then refreshes the queue.
  const actions = useMemo(() => {
    const send = async (path, method, body) => {
      const result = await staffRequest(token, path, { method, body: JSON.stringify(body ?? {}) });
      setTick((n) => n + 1);
      return result;
    };
    return {
      addVisit: (body) => send("clinic/visits", "POST", body),
      checkInBooking: (body) => send("clinic/check-in", "POST", body),
      removeVisit: (visitId) => send(`clinic/visits/${visitId}`, "DELETE"),
      editVisit: (visitId, body) => send(`clinic/visits/${visitId}`, "PATCH", body),
      moveStage: (visitId, stage) => send(`clinic/visits/${visitId}/stage`, "POST", { stage }),
      completeVisit: (visitId, body) => send(`clinic/visits/${visitId}/complete`, "POST", body),
      recordVitals: (visitId, body) => send(`clinic/visits/${visitId}/vitals`, "POST", body),
      saveConsultation: (visitId, body) => send(`clinic/visits/${visitId}/consultation`, "POST", body),
    };
  }, [token]);

  const photos = usePatientPhotos(token, state.patients);
  const patients = useMemo(
    () => state.patients.map((p) => ({ ...p, photo: photos[`${p.patientId}:${p.photoVersion}`] || "" })),
    [state.patients, photos]
  );

  return { ...state, patients, reload, actions };
}

// The signed-in patient's finished visits, for the My Results page.
export function useMyVisits(token) {
  const [state, setState] = useState({ visits: [], loading: Boolean(token), error: "" });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!token) return undefined;
    let active = true;
    staffRequest(token, "me/visits")
      .then((data) => active && setState({ visits: data.visits, loading: false, error: "" }))
      .catch((error) => active && setState((prev) => ({ ...prev, loading: false, error: error.message })));
    return () => { active = false; };
  }, [token, tick]);

  // New results appear without a page reload: every 10 seconds and when the tab is focused again.
  useEffect(() => {
    const again = () => setTick((n) => n + 1);
    const timer = setInterval(again, 10000);
    window.addEventListener("focus", again);
    return () => { clearInterval(timer); window.removeEventListener("focus", again); };
  }, []);

  return state;
}

/* ---------- Generic helpers for the admin, doctor and nurse screens ---------- */

// Loads `path` now and every `every` ms. Returns the data, an error text and reload().
// The last answer for each list is kept while the website is open, so going to another page and
// coming back shows the list at once (and refreshes it quietly) instead of an empty screen.
const lastAnswers = new Map();
export const forgetLastAnswers = () => lastAnswers.clear(); // called on log out

export function useApi(token, path, { every = 0, enabled = true } = {}) {
  const key = `${token}|${path}`;
  const [state, setState] = useState(() => {
    const kept = lastAnswers.get(key);
    return { data: kept ?? null, loading: enabled && !kept, error: "" };
  });
  const [tick, setTick] = useState(0);
  const [refreshing, setRefreshing] = useState(false); // true only while a manual reload() is running

  const busy = useRef(false);
  const again = useRef(false);
  const loadRef = useRef(() => {});
  useEffect(() => {
    if (!enabled || !token) return undefined;
    let active = true;
    const load = () => {
      if (busy.current) { again.current = true; return; }   // a slow answer is kept, not thrown away
      busy.current = true;
      staffRequest(token, path)
        .then((data) => { lastAnswers.set(key, data); if (active) setState({ data, loading: false, error: "" }); })
        .catch((error) => active && setState((prev) => ({ ...prev, loading: false, error: error.message })))
        .finally(() => {
          busy.current = false;
          if (active) window.setTimeout(() => setRefreshing(false), 500); // short pause so the spinner is seen
          if (active && again.current) { again.current = false; load(); }
        });
    };
    loadRef.current = load;
    load();
    return () => { active = false; busy.current = false; again.current = false; };
  }, [token, path, enabled, key]);

  useEffect(() => { if (tick) loadRef.current(); }, [tick]);

  // Coming back to this tab or window loads the list again.
  useEffect(() => {
    if (!enabled) return undefined;
    const again = () => { if (document.visibilityState === "visible") setTick((n) => n + 1); };
    document.addEventListener("visibilitychange", again);
    window.addEventListener("focus", again);
    return () => { document.removeEventListener("visibilitychange", again); window.removeEventListener("focus", again); };
  }, [enabled]);

  useEffect(() => {
    if (!every || !enabled) return undefined;
    const timer = setInterval(() => setTick((n) => n + 1), every);
    return () => clearInterval(timer);
  }, [every, enabled]);

  const reload = useCallback(() => setTick((n) => n + 1), []);
  // Refresh button: reloads this one list and shows that it is working.
  const refresh = useCallback(() => { setRefreshing(true); setTick((n) => n + 1); }, []);
  return { ...state, reload, refresh, refreshing };
}

// Sends a change, then refreshes the lists that depend on it.
export const sendJson = (token, path, method, body) =>
  staffRequest(token, path, { method, body: JSON.stringify(body ?? {}) });

// Clinic hours (public to read, admin or secretary to change).
export function useClinicHours(token, fallback) {
  const [sessions, setSessions] = useState(fallback);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let active = true;
    fetch("/api/hours")
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => active && data?.sessions && setSessions(data.sessions))
      .catch(() => {});
    return () => { active = false; };
  }, [tick]);

  const save = useCallback(async (next) => {
    const data = await sendJson(token, "hours", "PUT", { sessions: next });
    setSessions(data.sessions);
    return data;
  }, [token]);

  useEffect(() => {
    const timer = setInterval(() => setTick((n) => n + 1), 60000);
    return () => clearInterval(timer);
  }, []);

  return [sessions, save];
}
