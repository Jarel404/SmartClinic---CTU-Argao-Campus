// Where tapping a notification should take the person. The server tags each one with a kind
// (booking, document, clearance, schedule, queue); this file turns that into a place to go.

// Staff: the dashboard tab to open, or "" to stay where they are.
const STAFF_TABS = {
  secretary: { booking: "bookings", document: "documents" },
  nurse: { document: "requests", clearance: "clearance" },
  doctor: { document: "requests", clearance: "clearance", schedule: "dashboard" },
  admin: {},
};

export const staffTab = (role, kind) => STAFF_TABS[String(role || "").toLowerCase()]?.[kind] || "";

// Patient: "results" opens My results (tab "history" or "documents"), "bookings" scrolls to
// the bookings card on the home page, null stays where they are.
export function patientTarget(item) {
  if (item.kind === "document" || item.kind === "clearance") return { to: "results", tab: "documents" };
  if (item.kind === "booking") return { to: "bookings" };
  if (item.kind === "queue" && /visit is complete/i.test(item.message || "")) return { to: "results", tab: "history" };
  return null;
}
