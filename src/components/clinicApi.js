import { useCallback, useEffect, useMemo, useState } from "react";
import { staffRequest } from "./bookingsApi";

/* Talks to the clinic API (Backend/app/api/clinic.py).

   The queue, vitals and consultations live in SQL Server, so every staff
   member sees the same data on any computer. The queue is refreshed every
   few seconds and again right after each change. */

const REFRESH_MS = 5000;

export function useClinicQueue(token) {
  const [state, setState] = useState({ patients: [], documents: [], activity: [], loading: true, error: "" });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let active = true;
    staffRequest(token, "clinic/queue")
      .then((data) => active && setState({
        patients: data.patients, documents: data.documents, activity: data.activity, loading: false, error: "",
      }))
      .catch((error) => active && setState((prev) => ({ ...prev, loading: false, error: error.message })));
    return () => { active = false; };
  }, [token, tick]);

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
      editVisit: (visitId, body) => send(`clinic/visits/${visitId}`, "PATCH", body),
      moveStage: (visitId, stage) => send(`clinic/visits/${visitId}/stage`, "POST", { stage }),
      recordVitals: (visitId, body) => send(`clinic/visits/${visitId}/vitals`, "POST", body),
      saveConsultation: (visitId, body) => send(`clinic/visits/${visitId}/consultation`, "POST", body),
    };
  }, [token]);

  return { ...state, reload, actions };
}

// The signed-in patient's finished visits, for the My Results page.
export function useMyVisits(token) {
  const [state, setState] = useState({ visits: [], loading: Boolean(token), error: "" });

  useEffect(() => {
    if (!token) return undefined;
    let active = true;
    staffRequest(token, "me/visits")
      .then((data) => active && setState({ visits: data.visits, loading: false, error: "" }))
      .catch((error) => active && setState({ visits: [], loading: false, error: error.message }));
    return () => { active = false; };
  }, [token]);

  return state;
}
