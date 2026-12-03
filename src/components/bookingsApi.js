import { useEffect, useState } from "react";

/* Data helpers for the secretary's online bookings (see BookingsPanel.jsx). */

export const SERVICE_OPTIONS = [
  { id: "consultation", label: "Consultation" },
  { id: "referral", label: "Referral" },
  { id: "physical", label: "Physical exam" },
];

const REFRESH_MS = 30000;

// Today in Manila as YYYY-MM-DD, so "today" matches the clinic and not the laptop.
export const manilaToday = () =>
  new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });

export const formatBookingDate = (date, long = false) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", {
    weekday: long ? "long" : "short", month: long ? "long" : "short", day: "numeric",
    ...(long ? { year: "numeric" } : {}), timeZone: "UTC",
  });

export async function staffRequest(token, path, options = {}) {
  const response = await fetch(`/api/${path}`, {
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      Authorization: `Bearer ${token}`,
    },
  }).catch(() => null);
  const data = await response?.json().catch(() => null);
  if (!response?.ok || !data) {
    const error = new Error(
      response?.status === 401
        ? "Your session expired. Please log in again."
        : data?.message || "Can't reach the booking server. Please try again."
    );
    error.status = response?.status;
    throw error;
  }
  return data;
}

// Loads every booking and refreshes quietly every 30 seconds.
export function useBookings(token) {
  const [state, setState] = useState({ bookings: [], loading: true, error: "" });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let active = true;
    staffRequest(token, "bookings")
      .then((data) => active && setState({ bookings: data.bookings, loading: false, error: "" }))
      .catch((error) => active && setState((prev) => ({ ...prev, loading: false, error: error.message })));
    return () => { active = false; };
  }, [token, tick]);

  useEffect(() => {
    const timer = setInterval(() => setTick((n) => n + 1), REFRESH_MS);
    return () => clearInterval(timer);
  }, []);

  const reload = () => {
    setState((prev) => ({ ...prev, loading: true }));
    setTick((n) => n + 1);
  };
  return { ...state, reload };
}