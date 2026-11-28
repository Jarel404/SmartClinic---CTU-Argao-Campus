import { Router } from "express";
import crypto from "node:crypto";
import { existsSync, readFileSync, writeFileSync, renameSync } from "node:fs";

/* ---------- Clinic settings: edit these ---------- */
const SLOT_MINUTES = 30;   // length of one appointment slot (one patient per slot)
const DAYS_AHEAD = 60;     // how far ahead people can book
const CLOSED_DATES = [];   // holidays, for example ["2026-12-25"]
const SCHEDULE = {         // 0 = Sunday ... 6 = Saturday
  1: [["08:00", "17:00"], ["18:00", "21:00"]],
  2: [["08:00", "17:00"], ["18:00", "21:00"]],
  3: [["08:00", "17:00"], ["18:00", "21:00"]],
  4: [["08:00", "17:00"], ["18:00", "21:00"]],
  5: [["08:00", "17:00"], ["18:00", "21:00"]],
  6: [["08:00", "12:00"], ["13:00", "17:00"]],
};
const SERVICES = {         // emergencies are not booked
  consultation: "Consultation and Treatment",
  referral: "Referral",
  physical: "Physical Examination",
};
/* ------------------------------------------------- */

const DB_FILE = new URL("./bookings.json", import.meta.url);
let bookings = existsSync(DB_FILE) ? JSON.parse(readFileSync(DB_FILE, "utf8")) : [];
function save(list) {
  const temp = new URL("./bookings.tmp.json", import.meta.url);
  writeFileSync(temp, JSON.stringify(list, null, 2));
  renameSync(temp, DB_FILE);
  bookings = list;
}

const pad = (n) => String(n).padStart(2, "0");
const toMinutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const toTime = (m) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
const label = (t) => {
  const m = toMinutes(t);
  return `${Math.floor(m / 60) % 12 || 12}:${pad(m % 60)} ${m < 720 ? "AM" : "PM"}`;
};

// Every slot shown on the page, from the earliest opening to the latest closing.
const ALL_RANGES = Object.values(SCHEDULE).flat();
const FIRST = Math.min(...ALL_RANGES.map(([from]) => toMinutes(from)));
const LAST = Math.max(...ALL_RANGES.map(([, to]) => toMinutes(to)));
const GRID = [];
for (let m = FIRST; m + SLOT_MINUTES <= LAST; m += SLOT_MINUTES) GRID.push(toTime(m));

// Current date and time in the Philippines.
function manilaNow() {
  const iso = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}
const addDays = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) && addDays(d, 0) === d;

function dayInfo(date) {
  const now = manilaNow();
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  const ranges = SCHEDULE[weekday] || [];
  const hours = ranges.map(([a, b]) => `${label(a)} to ${label(b)}`).join(" and ");

  let message = null;
  let state = "open";
  if (date < now.date) [state, message] = ["past", "That date has already passed."];
  else if (date > addDays(now.date, DAYS_AHEAD)) [state, message] = ["later", `Bookings open only ${DAYS_AHEAD} days ahead.`];
  else if (CLOSED_DATES.includes(date)) [state, message] = ["closed", "The clinic is closed on this date (holiday or special closure)."];
  else if (!ranges.length) [state, message] = ["closed", weekday === 0 ? "The clinic is closed on Sundays." : "The clinic is closed on this day."];

  const taken = new Set(bookings.filter((b) => b.date === date).map((b) => b.time));
  const slots = GRID.map((time) => {
    const start = toMinutes(time);
    const inHours = ranges.some(([a, b]) => start >= toMinutes(a) && start + SLOT_MINUTES <= toMinutes(b));
    let status = "open";
    if (state === "closed" || !inHours) status = "closed";
    else if (state !== "open") status = state;
    else if (date === now.date && time <= now.time) status = "past";
    else if (taken.has(time)) status = "booked";
    return { time, status };
  });

  const open = slots.filter((s) => s.status === "open").length;
  if (state === "open" && open === 0) {
    const ended = date === now.date && !slots.some((s) => s.status === "booked");
    state = ended ? "ended" : "full";
    message = date === now.date ? "No more times are available today." : "This date is fully booked.";
  }
  return { date, state, message, hours, open, slots };
}

const router = Router();
const fail = (res, status, message) => res.status(status).json({ message });

// Open-slot counts for a month. No login needed and no personal data returned.
router.get("/calendar", (req, res) => {
  const month = String(req.query.month ?? "");
  if (!isDate(`${month}-01`)) return fail(res, 400, "Invalid month.");
  const days = {};
  for (let d = `${month}-01`; d.startsWith(month); d = addDays(d, 1)) {
    const { state, open } = dayInfo(d);
    days[d] = { state, open };
  }
  res.set("Cache-Control", "no-store").json({ today: manilaNow().date, days });
});

router.get("/availability", (req, res) => {
  const date = String(req.query.date ?? "");
  if (!isDate(date)) return fail(res, 400, "Invalid date.");
  res.set("Cache-Control", "no-store").json({ ...dayInfo(date), slotMinutes: SLOT_MINUTES });
});

router.post("/bookings", (req, res) => {
  const text = (key) => String(req.body?.[key] ?? "").trim();
  const [service, date, time, name, phone, notes] = ["service", "date", "time", "name", "phone", "notes"].map(text);
  const digits = phone.replace(/\D/g, "");

  if (!Object.hasOwn(SERVICES, service)) return fail(res, 400, "This service can't be booked online.");
  if (name.length < 2 || name.length > 80) return fail(res, 400, "Enter your name.");
  if (!/^\+?[\d\s-]+$/.test(phone) || digits.length < 7 || digits.length > 15) return fail(res, 400, "Enter a valid phone number.");
  if (notes.length > 300) return fail(res, 400, "Keep notes under 300 characters.");
  if (!isDate(date)) return fail(res, 400, "Choose a date.");

  // Checked again here so two people can never get the same slot.
  const day = dayInfo(date);
  const slot = day.slots.find((s) => s.time === time);
  if (!slot || slot.status === "closed") return fail(res, 409, "The clinic is closed at that date and time.");
  if (slot.status === "booked") return fail(res, 409, "Sorry, that time was just booked. Choose another.");
  if (slot.status !== "open") return fail(res, 409, "That time is no longer available.");

  const today = manilaNow().date;
  const sameNumber = bookings.filter((b) => b.date >= today && b.phone.replace(/\D/g, "") === digits);
  if (sameNumber.length >= 2) return fail(res, 429, "This number already has two upcoming bookings. Contact the clinic for more.");

  const booking = {
    reference: `SC-${crypto.randomBytes(4).toString("hex").toUpperCase()}`,
    service, serviceName: SERVICES[service], date, time,
    endTime: toTime(toMinutes(time) + SLOT_MINUTES),
    name, phone, notes, createdAt: new Date().toISOString(),
  };
  save([...bookings, booking]);
  res.status(201).json(booking);
});

export default router;