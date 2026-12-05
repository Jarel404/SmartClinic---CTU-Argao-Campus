import { useEffect, useState } from "react";

/* Data helpers for the secretary's online bookings (see BookingsPanel.jsx). */

export const SERVICE_OPTIONS = [
  { id: "consultation", label: "Consultation" },
  { id: "referral", label: "Referral" },
  { id: "physical", label: "Physical exam" },
];

const REFRESH_MS = 30000;
let apiFailureCount = 0;
let apiCircuitOpenUntil = 0;

// Today in Manila as YYYY-MM-DD, so "today" matches the clinic and not the laptop.
export const manilaToday = () =>
  new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });

export const formatBookingDate = (date, long = false) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", {
    weekday: long ? "long" : "short", month: long ? "long" : "short", day: "numeric",
    ...(long ? { year: "numeric" } : {}), timeZone: "UTC",
  });

export async function staffRequest(token, path, options = {}) {
  if (Date.now() < apiCircuitOpenUntil) {
    throw new Error("The server is temporarily unavailable. Please try again shortly.");
  }

  // Only reads are resent. Resending a POST/PATCH could save the same thing twice.
  const attempts = !options.method || options.method.toUpperCase() === "GET" ? 2 : 1;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const response = await fetch(`/api/${path}`, {
      ...options,
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        Authorization: `Bearer ${token}`,
      },
    }).catch(() => null);
    const data = await response?.json().catch(() => null);
    if (response?.ok && data) {
      apiFailureCount = 0;
      return data;
    }
    if (response && response.status !== 408 && response.status !== 429 && response.status < 500) {
      apiFailureCount = 0;
      const error = new Error(
        response.status === 401
          ? "Your session expired. Please log in again."
          : data?.message || "The booking request could not be completed."
      );
      error.status = response.status;
      throw error;
    }
    if (attempt < attempts - 1) await new Promise((resolve) => window.setTimeout(resolve, 300));
  }

  apiFailureCount += 1;
  if (apiFailureCount >= 3) apiCircuitOpenUntil = Date.now() + 15000;
  throw new Error("Can't reach the booking server. Please try again.");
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