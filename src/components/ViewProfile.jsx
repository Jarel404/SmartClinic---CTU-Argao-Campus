import { useEffect, useRef, useState } from "react";
import headerLogo from "../assets/CTU Logo.png";
import { confirmAction, confirmLogout } from "./ConfirmDialog";
import MyResults from "./MyResults";
import { useMyVisits } from "./clinicApi";

const options = (list, blank) => [
  ...(blank ? [{ value: "", label: blank }] : []),
  ...list.map((item) => ({ value: item, label: item })),
];

const STAFF_TYPES = ["Teacher", "Worker"];

// "counts: true" means the field is part of the completion percentage.
function getSections(type) {
  const campus =
    type === "Student"
      ? [
          { key: "course", label: "Course", placeholder: "e.g. BSIT", counts: true },
          { key: "yearLevel", label: "Year level", counts: true,
            options: options(["1st Year", "2nd Year", "3rd Year", "4th Year"], "Select year") },
          { key: "section", label: "Section", placeholder: "e.g. 3B", counts: true },
        ]
      : STAFF_TYPES.includes(type)
        ? [
            { key: "department", label: "Department", placeholder: "Department", counts: true },
            { key: "position", label: "Position", placeholder: "Position", counts: true },
          ]
        : [];

  return [
    {
      id: "personal", title: "Personal information", short: "Personal", icon: "user",
      fields: [
        { key: "fullName", label: "Full name", placeholder: "Enter your full name", autoComplete: "name", counts: true },
        { key: "idNumber", label: "ID number", locked: true },
        { key: "patientType", label: "Patient type", options: options(["Student", "Teacher", "Worker", "Other"]) },
        { key: "sex", label: "Sex", options: options(["Female", "Male"], "Select sex"), counts: true },
        { key: "birthdate", label: "Birthdate", type: "date", counts: true },
        { key: "homeAddress", label: "Home address", placeholder: "Barangay, Municipality, Province", wide: true, counts: true },
      ],
    },
    {
      id: "contact", title: "Contact details", short: "Contact", icon: "mail",
      fields: [
        { key: "email", label: "Email address", type: "email", placeholder: "name@example.com", autoComplete: "email", counts: true },
        { key: "phone", label: "Phone number", type: "tel", placeholder: "09XX XXX XXXX", autoComplete: "tel", counts: true },
      ],
    },
    ...(campus.length
      ? [{ id: "campus", title: "Campus information", short: "Campus", icon: "cap", fields: campus }]
      : []),
    {
      id: "emergency", title: "Emergency contact", short: "Emergency", icon: "alert",
      fields: [
        { key: "emergencyName", label: "Contact name", placeholder: "Full name", counts: true },
        { key: "emergencyRelationship", label: "Relationship", placeholder: "Mother, Father, etc.", counts: true },
        { key: "emergencyPhone", label: "Contact phone", type: "tel", placeholder: "09XX XXX XXXX", counts: true },
      ],
    },
    {
      id: "health", title: "Health essentials and priority lane", short: "Health", icon: "heart",
      note: "Optional. This helps the clinic care for you safely.",
      fields: [
        { key: "bloodType", label: "Blood type",
          options: options(["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"], "Unknown / leave blank") },
        { key: "priorityCategory", label: "Priority category",
          options: [
            { value: "None", label: "None" },
            { value: "Pregnant", label: "Pregnant" },
            { value: "PWD", label: "Person with Disability (PWD)" },
            { value: "Senior Citizen", label: "Senior Citizen" },
          ] },
        { key: "allergies", label: "Allergies", placeholder: "e.g. seafood, a medicine" },
        { key: "medications", label: "Current medications", placeholder: "Medicines you take now" },
        { key: "conditions", label: "Existing medical conditions", placeholder: "e.g. asthma", wide: true },
      ],
    },
  ];
}

const ICONS = {
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21a8 8 0 0 1 16 0",
  mail: "M3 5h18v14H3zM3 7l9 6 9-6",
  cap: "M2 9l10-5 10 5-10 5zM6 11.5V16c3 3 9 3 12 0v-4.5M22 9v6",
  alert: "M12 3l10 18H2zM12 10v5M12 18v.01",
  heart: "M12 20s-8-4.7-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 9c0 6.3-8 11-8 11ZM7 12h3l1.5-3 2 5 1.5-2h2",
  lock: "M6 11h12v10H6zM8.5 11V7.5a3.5 3.5 0 0 1 7 0V11",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM8.5 12l2.5 2.5 4.5-5",
  edit: "M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4",
  check: "M4 12.5l5 5L20 6.5",
  back: "M19 12H5M11 6l-6 6 6 6",
  logout: "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9",
  camera: "M4 8h3l2-3h6l2 3h3v12H4zM12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z",
  flip: "M4 9a8 8 0 0 1 14-3l2 2M20 4v4h-4M20 15a8 8 0 0 1-14 3l-2-2M4 20v-4h4",
  results: "M9 5H5v16h14V5h-4M9 3h6v4H9zM8 12h8M8 16h5",
  next: "M9 6l6 6-6 6",
};

function Icon({ name }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

function normalizePatient(patient) {
  const p = patient || {};
  return {
    ...p,
    photoUrl: p.photoUrl || "",
    // "Profile" is only the placeholder used when no name is known yet.
    fullName: p.fullName === "Profile" ? "" : p.fullName || "",
    idNumber: p.idNumber || "",
    patientType: p.patientType || "Student",
    birthdate: p.birthdate || "",
    sex: p.sex || "",
    homeAddress: p.homeAddress || "",
    email: p.email || "",
    phone: p.phone || "",
    course: p.course || "",
    yearLevel: p.yearLevel || "",
    section: p.section || "",
    department: p.department || "",
    position: p.position || "",
    emergencyName: p.emergencyName || "",
    emergencyRelationship: p.emergencyRelationship || "",
    emergencyPhone: p.emergencyPhone || "",
    bloodType: p.bloodType || "",
    allergies: p.allergies || "",
    medications: p.medications || "",
    conditions: p.conditions || "",
    priorityCategory: p.priorityCategory || "None",
    priorityVerified: Boolean(p.priorityVerified),
  };
}

const filled = (value) => String(value || "").trim() !== "";

// Reads "2004-09-28" as a local date, so the day never shifts.
function toDate(text) {
  const [y, m, d] = String(text).split("-").map(Number);
  return y && m && d ? new Date(y, m - 1, d) : null;
}

function ageFrom(text) {
  const born = toDate(text);
  if (!born) return null;
  const today = new Date();
  const hadBirthday =
    today.getMonth() > born.getMonth() ||
    (today.getMonth() === born.getMonth() && today.getDate() >= born.getDate());
  const age = today.getFullYear() - born.getFullYear() - (hadBirthday ? 0 : 1);
  return age >= 0 ? age : null;
}

function todayText() {
  const now = new Date();
  const two = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

function validate(data) {
  const errors = {};
  const email = data.email.trim();
  const phoneOk = (value) => !value.trim() || /^\+?[\d\s()-]{7,16}$/.test(value.trim());
  if (!data.fullName.trim()) errors.fullName = "Please enter your full name.";
  if (!email) errors.email = "Please enter your email address.";
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = "Please enter a valid email address.";
  if (!phoneOk(data.phone)) errors.phone = "Please enter a valid phone number.";
  if (!phoneOk(data.emergencyPhone)) errors.emergencyPhone = "Please enter a valid phone number.";
  if (data.birthdate && data.birthdate > todayText()) errors.birthdate = "Birthdate cannot be in the future.";
  return errors;
}

const scrollToSection = (id) =>
  document.getElementById(`vp-section-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });

function Avatar({ src }) {
  return src ? (
    <img src={src} alt="" />
  ) : (
    <svg className="vp-person" viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="15.5" r="7.5" />
      <path d="M5.5 40c0-9 6.5-14.5 14.5-14.5S34.5 31 34.5 40z" />
    </svg>
  );
}

function Field({ field, value, editing, error, onChange, extra }) {
  const id = `vp-${field.key}`;
  const editable = editing && !field.locked;
  const shown =
    field.type === "date" && toDate(value)
      ? toDate(value).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })
      : field.options?.find((o) => o.value === value && o.value)?.label || value;

  return (
    <div className={`vp-field${field.wide ? " wide" : ""}${error ? " bad" : ""}`}>
      {editable ? <label htmlFor={id}>{field.label}</label> : <span className="vp-label">{field.label}</span>}

      {editable ? (
        field.options ? (
          <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
            {field.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        ) : (
          <input
            id={id} type={field.type || "text"} value={value}
            placeholder={field.placeholder} autoComplete={field.autoComplete}
            max={field.type === "date" ? todayText() : undefined}
            aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined}
            onChange={(e) => onChange(e.target.value)}
          />
        )
      ) : field.locked ? (
        <div className="vp-value locked"><Icon name="lock" />{value || "Not assigned"}</div>
      ) : filled(value) ? (
        <div className="vp-value">{shown}</div>
      ) : (
        <div className="vp-value empty">Not provided</div>
      )}

      {error && <small className="vp-field-error" id={`${id}-error`} role="alert">{error}</small>}
      {extra}
    </div>
  );
}

export default function ViewProfile({ patient, onBack, onLogout, onSaveProfile, onSavePhoto, onRefresh, onRequestEmailCode, onConfirmEmailCode, onChangePassword, onBook, accessToken, start }) {
  const results = useMyVisits(accessToken);
  const [view, setView] = useState(start?.view === "results" ? "results" : "profile"); // "profile" or "results"
  const jumpTo = useRef(""); // section to scroll to after leaving My Results
  const [saved, setSaved] = useState(() => normalizePatient(patient));
  const [draft, setDraft] = useState(saved);
  const [editing, setEditing] = useState(false);
  const [errors, setErrors] = useState({});
  const [dialog, setDialog] = useState(null); // { type, ... }
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState("");
  const [codeBusy, setCodeBusy] = useState(false);
  const [toast, setToast] = useState(null);
  const [active, setActive] = useState("personal");
  const [flipped, setFlipped] = useState(false);
  const [focusKey, setFocusKey] = useState("");
  const fileRef = useRef(null);

  const data = editing ? draft : saved;
  const sections = getSections(data.patientType);
  const age = ageFrom(data.birthdate);

  const savedSections = getSections(saved.patientType);
  const counted = savedSections.flatMap((s) =>
    s.fields.filter((f) => f.counts).map((f) => ({ ...f, section: s.id }))
  );
  const missing = counted.filter((f) => !filled(saved[f.key]));
  const percent = Math.round(((counted.length - missing.length) / counted.length) * 100);
  const dirty = editing && JSON.stringify(draft) !== JSON.stringify(saved);
  const sectionIds = sections.map((s) => s.id).join();

  // Highlights the section that is currently on screen.
  useEffect(() => {
    const onScroll = () => {
      const ids = sectionIds.split(",");
      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      let current = ids[0];
      ids.forEach((id) => {
        const el = document.getElementById(`vp-section-${id}`);
        if (el && el.getBoundingClientRect().top < 200) current = id;
      });
      setActive(atBottom && window.scrollY > 0 ? ids[ids.length - 1] : current);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [sectionIds]);

  // Jumps to a missing field after switching to edit mode.
  useEffect(() => {
    if (!editing || !focusKey) return;
    const el = document.getElementById(`vp-${focusKey}`);
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
    el?.focus({ preventScroll: true });
    setFocusKey("");
  }, [editing, focusKey]);

  // Scrolls to the right place after switching between profile and results.
  useEffect(() => {
    if (view === "results") {
      const el = document.getElementById("vp-results");
      const top = el?.getBoundingClientRect().top;
      // Only scroll if the top of My Results is out of sight.
      if (top < 80 || top > window.innerHeight * 0.6) el.scrollIntoView({ behavior: "smooth", block: "start" });
    } else if (jumpTo.current) {
      scrollToSection(jumpTo.current);
      jumpTo.current = "";
    }
  }, [view]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!dialog) return;
    const onKey = (event) => event.key === "Escape" && setDialog(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dialog]);

  const notify = (text, bad) => setToast({ text, bad, key: Date.now() });

  const store = async (next) => {
    const result = await onSaveProfile?.(next);
    if (result?.ok === false) {
      notify(result.message || "Could not save the profile", true);
      return false;
    }
    setSaved(next);
    return true;
  };

  // Saves only the picture. Falls back to saving the whole profile if no photo route is given.
  const storePhoto = async (photoUrl) => {
    if (!onSavePhoto) return store({ ...saved, photoUrl });
    const result = await onSavePhoto(photoUrl);
    if (result?.ok === false) {
      notify(result.message || "Could not save the photo", true);
      return false;
    }
    setSaved((previous) => ({ ...previous, photoUrl }));
    return true;
  };

  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => {
    if (!onRefresh || refreshing || editing) return;
    setRefreshing(true);
    const [result] = await Promise.all([onRefresh(), new Promise((done) => setTimeout(done, 600))]);
    setRefreshing(false);
    if (result?.ok === false) return notify(result.message, true);
    const next = normalizePatient({ ...saved, ...result.profile });
    setSaved(next);
    setDraft(next);
    notify("Profile refreshed");
  };

  const startEdit = (key) => {
    setView("profile");
    if (!editing) setDraft(saved);
    setErrors({});
    setEditing(true);
    if (key) setFocusKey(key);
  };

  const cancelEdit = () => {
    setDraft(saved);
    setErrors({});
    setEditing(false);
  };

  const change = (key, value) => {
    setDraft((previous) => ({ ...previous, [key]: value }));
    setErrors((previous) => ({ ...previous, [key]: undefined }));
  };

  const finishSave = async () => {
    const next = {
      ...draft,
      fullName: draft.fullName.trim(),
      email: draft.email.trim(),
      priorityVerified: draft.priorityCategory === saved.priorityCategory && saved.priorityVerified,
    };
    const result = await onSaveProfile?.(next);
    if (result?.ok === false) {
      notify(result.message || "Could not save the profile", true);
      return;
    }
    setSaved(next);
    setDraft(next);
    setEditing(false);
    setDialog(null);
    notify("Profile saved");
  };

  // Sends the code to the new address and shows the box to type it in.
  // Returns { ok, message } so the caller can show a problem where the person is looking.
  const sendEmailCode = async () => {
    setCodeBusy(true);
    const result = await onRequestEmailCode?.(draft.email.trim());
    setCodeBusy(false);
    if (!result || result.ok === false) {
      return { ok: false, message: result?.message || "Could not send the code" };
    }
    // The server says whether the email really changed. If it did not, there is no code to type.
    if (result.data?.changed === false) return { ok: true, unchanged: true };
    setCode("");
    setCodeError("");
    setDialog({ type: "email", demoOtp: result.data?.demoOtp });
    return { ok: true };
  };

  const resendEmailCode = async () => {
    const result = await sendEmailCode();
    if (result.ok) notify("A new code was sent");
    else setCodeError(result.message);
  };

  // Checks the code. Only a correct code saves the new email, then the rest of the profile is saved.
  const confirmEmail = async () => {
    if (code.length !== 6 || codeBusy) return;
    setCodeBusy(true);
    const result = await onConfirmEmailCode?.(draft.email.trim(), code);
    setCodeBusy(false);
    if (!result || result.ok === false) {
      setCodeError(result?.message || "Could not confirm the email");
      return;
    }
    // The account now has the new email, so a later save does not ask for a code again.
    setSaved((previous) => ({ ...previous, email: draft.email.trim() }));
    setCodeError("");
    setDialog(null);
    await finishSave();
  };

  const save = async (event) => {
    event.preventDefault();
    const found = validate(draft);
    setErrors(found);
    const first = Object.keys(found)[0];
    if (first) {
      setFocusKey(first);
      notify("Please check the highlighted fields", true);
      return;
    }
    setToast(null);
    // Only a changed email needs a code. Saving with the same email never asks for one.
    if (draft.email.trim().toLowerCase() !== saved.email.trim().toLowerCase()) {
      const sent = await sendEmailCode();
      if (!sent.ok) {
        notify(sent.message, true);
        return;
      }
      if (!sent.unchanged) return; // the box for the code is open now
    }
    confirmAction({
      title: "Save your profile?",
      message: "Your changes will be saved to your account.",
      confirmLabel: "Yes, save",
    }).then((yes) => yes && finishSave());
  };

  const choosePhoto = (event) => {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      return notify("Choose a PNG, JPG or WEBP picture", true);
    }
    if (file.size > 2 * 1024 * 1024) return notify("The picture must be 2 MB or smaller", true);
    const reader = new FileReader();
    reader.onload = async () => {
      const yes = await confirmAction({
        title: "Use this as your profile photo?",
        message: `"${file.name}" will replace your current picture and be visible to the clinic staff who serve you.`,
        confirmLabel: "Yes, upload",
      });
      if (!yes) return;
      if (!(await storePhoto(reader.result))) return;
      setDraft((previous) => ({ ...previous, photoUrl: reader.result }));
      notify("Photo updated");
    };
    reader.readAsDataURL(file);
  };

  const removePhoto = async () => {
    const yes = await confirmAction({
      title: "Remove your photo?",
      message: "Your profile picture will be deleted.",
      confirmLabel: "Yes, remove",
      tone: "danger",
    });
    if (!yes) return;
    if (!(await storePhoto(""))) return;
    setDraft((previous) => ({ ...previous, photoUrl: "" }));
    notify("Photo removed");
  };

  // Asks first if leaving would throw away unsaved changes.
  const leave = (action) => {
    if (!action) return;
    if (dirty) setDialog({ type: "discard", action });
    else action();
  };

  const jump = (id) => {
    setActive(id);
    if (view === "profile") return scrollToSection(id);
    jumpTo.current = id;
    setView("profile");
  };

  const priority = saved.priorityCategory !== "None" && saved.priorityCategory;

  return (
    <div className="vp">
      <style>{css}</style>

      <header className="vp-nav">
        <div className="vp-wrap vp-nav-row">
          <button type="button" className="vp-logo" onClick={() => leave(onBack)}>
            <img src={headerLogo} alt="" />
            <span><strong>Smart<em>Clinic</em></strong><small>Kahimsug Clinic</small></span>
          </button>
          <div className="vp-nav-actions">
            {onRefresh && (
              <button type="button" className={`vp-btn line${refreshing ? " spin" : ""}`} onClick={refresh}
                disabled={refreshing || editing} title={editing ? "Save or cancel your edits first" : "Reload your profile"}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.4-5.7M20 4v5h-5" /></svg>
                <span>{refreshing ? "Refreshing…" : "Refresh"}</span>
              </button>
            )}
            <button type="button" className="vp-btn line" onClick={() => leave(onBack)}>
              <Icon name="back" /><span>Back to home</span>
            </button>
            <button type="button" className="vp-btn danger" onClick={async () => { if (await confirmLogout()) leave(onLogout); }}>
              <Icon name="logout" /><span>Log out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="vp-wrap vp-main">
        {/* Banner */}
        <section className="vp-hero">
          <div className="vp-ring">
            <svg viewBox="0 0 120 120" aria-hidden="true">
              <circle cx="60" cy="60" r="55" />
              <circle className="value" cx="60" cy="60" r="55" pathLength="100" style={{ strokeDashoffset: 100 - percent }} />
            </svg>
            <div className="vp-photo"><Avatar src={saved.photoUrl} /></div>
            <button type="button" className="vp-camera" onClick={() => fileRef.current.click()}
              aria-label="Upload profile photo" title="Upload photo">
              <Icon name="camera" />
            </button>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={choosePhoto} />
          </div>

          <div className="vp-hero-text">
            <p>Patient profile</p>
            <h1>{saved.fullName || "Add your name"}</h1>
            <div className="vp-chips">
              <span>{saved.patientType}</span>
              <span>ID {saved.idNumber || "not assigned"}</span>
              {priority && <span className="gold">{priority} · {saved.priorityVerified ? "Verified" : "Pending"}</span>}
            </div>
            <div className="vp-hero-buttons">
              {!editing && (
                <button type="button" className="vp-btn gold" onClick={() => startEdit()}>
                  <Icon name="edit" />Edit profile
                </button>
              )}
              {saved.photoUrl && (
                <button type="button" className="vp-link" onClick={removePhoto}>Remove photo</button>
              )}
            </div>
          </div>

          <div className="vp-score">
            <strong>{percent}%</strong>
            <span>{percent === 100 ? "All set!" : "complete"}</span>
          </div>

          <svg className="vp-pulse" viewBox="0 0 1100 48" preserveAspectRatio="none" aria-hidden="true">
            <path pathLength="100" d="M0 34H480L505 18L530 42L562 4L596 45L620 34H1100" />
          </svg>
        </section>

        <div className="vp-layout">
          <aside className="vp-side">
            {/* Flip card */}
            <button type="button" className={flipped ? "vp-card-flip flipped" : "vp-card-flip"}
              onClick={() => setFlipped(!flipped)} aria-label="Clinic card. Select to flip it.">
              <span className="vp-card-inner">
                <span className="vp-face front" aria-hidden={flipped}>
                  <span className="vp-face-top"><img src={headerLogo} alt="" />SmartClinic card</span>
                  <span className="vp-face-person">
                    <span className="vp-mini"><Avatar src={saved.photoUrl} /></span>
                    <span>
                      <strong>{saved.fullName || "Your name"}</strong>
                      <small>{saved.idNumber || "No ID number"}</small>
                      <small>{saved.patientType}{saved.course && saved.patientType === "Student" ? ` · ${saved.course}` : ""}</small>
                    </span>
                  </span>
                  <span className="vp-face-hint"><Icon name="flip" />Tap for emergency info</span>
                </span>
                <span className="vp-face back" aria-hidden={!flipped}>
                  <span className="vp-face-top">In case of emergency</span>
                  <span className="vp-face-row"><b>Blood type</b>{saved.bloodType || "Not provided"}</span>
                  <span className="vp-face-row"><b>Allergies</b>{saved.allergies || "Not provided"}</span>
                  <span className="vp-face-row"><b>Contact</b>{saved.emergencyName || "Not provided"}</span>
                  <span className="vp-face-row"><b>Phone</b>{saved.emergencyPhone || "Not provided"}</span>
                </span>
              </span>
            </button>

            <nav className="vp-menu" aria-label="Profile sections">
              <div className="vp-menu-list">
              {sections.map((s) => {
                const left = s.fields.filter((f) => f.counts && !filled(saved[f.key])).length;
                const optional = !s.fields.some((f) => f.counts);
                return (
                  <button type="button" key={s.id} onClick={() => jump(s.id)}
                    aria-current={view === "profile" && active === s.id ? "true" : undefined}>
                    <Icon name={s.icon} />
                    <span>{s.short}</span>
                    {!optional && (left === 0
                      ? <b className="done" aria-label="Complete"><Icon name="check" /></b>
                      : <b aria-label={`${left} missing`}>{left}</b>)}
                  </button>
                );
              })}
              </div>
              <button type="button" className="vp-menu-results" onClick={() => setView("results")}
                aria-current={view === "results" ? "true" : undefined}>
                <Icon name="results" />
                <span>My Results</span>
                <Icon name="next" />
              </button>
            </nav>
          </aside>

          {view === "results" ? (
            <div className="vp-content">
              {dirty && (
                <div className="vp-unsaved" role="status">
                  <p>You still have unsaved profile changes.</p>
                  <button type="button" className="vp-btn line" onClick={() => setView("profile")}>Continue editing</button>
                </div>
              )}
              <MyResults startTab={start?.tab} token={accessToken} visits={results.visits} error={results.error}
                onBook={onBook && (() => leave(() => onBook("consultation")))} />
            </div>
          ) : (
          <form className="vp-content" onSubmit={save} noValidate>
            {!editing && missing.length > 0 && (
              <section className="vp-todo">
                <h2>Finish your profile</h2>
                <p>Tap a missing detail to fill it in.</p>
                <div>
                  {missing.map((f) => (
                    <button type="button" key={f.key} onClick={() => startEdit(f.key)}>+ {f.label}</button>
                  ))}
                </div>
              </section>
            )}

            {sections.map((s, i) => (
              <section key={s.id} id={`vp-section-${s.id}`} className={editing ? "vp-section editing" : "vp-section"} style={{ "--i": i }}>
                <div className="vp-section-head">
                  <span className="vp-icon"><Icon name={s.icon} /></span>
                  <div>
                    <h2>{s.title}</h2>
                    {s.note && <p>{s.note}</p>}
                  </div>
                  {!editing && (
                    <button type="button" className="vp-link" onClick={() => startEdit(s.fields.find((f) => !f.locked).key)}
                      aria-label={`Edit ${s.title.toLowerCase()}`}>
                      Edit
                    </button>
                  )}
                </div>
                <div className="vp-grid">
                  {s.fields.map((field) => (
                    <Field key={field.key} field={field} value={data[field.key]} editing={editing}
                      error={errors[field.key]} onChange={(value) => change(field.key, value)}
                      extra={
                        field.key === "birthdate" && age !== null ? (
                          <span className="vp-tag">{age} years old</span>
                        ) : field.key === "priorityCategory" && !editing && priority ? (
                          <span className={saved.priorityVerified ? "vp-tag ok" : "vp-tag wait"}>
                            {saved.priorityVerified ? "Verified" : "Pending clinic confirmation"}
                          </span>
                        ) : null
                      } />
                  ))}
                </div>
              </section>
            ))}

            <section className="vp-section" style={{ "--i": sections.length }}>
              <div className="vp-section-head">
                <span className="vp-icon"><Icon name="lock" /></span>
                <div><h2>Account and security</h2><p>Reset your password using a code sent to your email.</p></div>
              </div>
              <button type="button" className="vp-btn line" disabled={!onChangePassword}
                onClick={() => setDialog({ type: "password" })}>
                <Icon name="lock" />Change password
              </button>
            </section>

            <section className="vp-privacy">
              <span className="vp-icon"><Icon name="shield" /></span>
              <div>
                <h2>Data privacy notice (RA 10173)</h2>
                <p>
                  Your personal, campus and health information is collected for patient identification, medical
                  triage and emergency response at the CTU Argao Kahimsug Clinic. Access should be limited to you
                  and authorized clinic personnel. Your visit history and clinical results are shown under
                  My Results.
                </p>
              </div>
            </section>

            {editing && (
              <div className="vp-savebar">
                <p><strong>Editing your profile</strong><small>{dirty ? "You have unsaved changes" : "No changes yet"}</small></p>
                <button type="button" className="vp-btn line" onClick={cancelEdit}>Cancel</button>
                <button type="submit" className="vp-btn"><Icon name="check" />Save changes</button>
              </div>
            )}
          </form>
          )}
        </div>
      </main>

      {dialog && (
        <div className="vp-backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && setDialog(null)}>
          <form className="vp-dialog" role="dialog" aria-modal="true" aria-labelledby="vp-dialog-title"
            onSubmit={(event) => {
              event.preventDefault();
              if (dialog.type === "email") confirmEmail();
              else if (dialog.type === "password") onChangePassword?.();
              else dialog.action();
            }}>
            <span className="vp-icon"><Icon name={dialog.type === "email" ? "mail" : dialog.type === "password" ? "lock" : "alert"} /></span>
            <h2 id="vp-dialog-title">
              {dialog.type === "email" ? "Confirm your new email"
                : dialog.type === "password" ? "Change your password?" : "Leave without saving?"}
            </h2>
            <p>
              {dialog.type === "email"
                ? <>We sent a 6-digit code to <strong>{draft.email.trim()}</strong>. It expires in 10 minutes.</>
                : dialog.type === "password"
                  ? "You will be logged out, and a reset code will be sent to your registered email."
                  : "Your unsaved changes will be lost."}
            </p>
            {dialog.type === "email" && (
              <>
                <input inputMode="numeric" maxLength={6} value={code} autoFocus placeholder="6-digit code"
                  aria-label="6-digit code" onChange={(e) => { setCode(e.target.value.replace(/\D/g, "")); setCodeError(""); }} />
                {dialog.demoOtp && <small>Demo code: {dialog.demoOtp}</small>}
                {codeError && <small className="vp-field-error" role="alert">{codeError}</small>}
                <button type="button" className="vp-link" disabled={codeBusy} onClick={resendEmailCode}>
                  Send the code again
                </button>
              </>
            )}
            <div>
              <button type="button" className="vp-btn line" onClick={() => setDialog(null)}>
                {dialog.type === "discard" ? "Keep editing" : "Cancel"}
              </button>
              <button type="submit" className="vp-btn" disabled={dialog.type === "email" && (code.length !== 6 || codeBusy)}
                autoFocus={dialog.type !== "email"}>
                {dialog.type === "email" ? (codeBusy ? "Checking..." : "Confirm") : dialog.type === "password" ? "Continue" : "Leave"}
              </button>
            </div>
          </form>
        </div>
      )}

      <div aria-live="polite">
        {toast && (
          <div className={toast.bad ? "vp-toast bad" : "vp-toast"} key={toast.key}>
            <Icon name={toast.bad ? "alert" : "check"} />{toast.text}
          </div>
        )}
      </div>
    </div>
  );
}

const css = `
@import url('https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap');
html { scroll-behavior: smooth; }
body { margin: 0; }
#root { width: 100%; max-width: none; margin: 0; padding: 0; border: 0; }

.vp { --navy:#0c2d57; --blue:#0b72e7; --blue-text:#0867c9; --gold:#f2a900; --line:#dde6f1; --muted:#55606e; --soft:#eef6ff;
  width:100%; min-height:100vh; text-align:left; color:#1b1d21; color-scheme:light; letter-spacing:normal;
  background:radial-gradient(circle at 8% 0%, #dcebff, transparent 38%), radial-gradient(circle at 96% 30%, #e4f5ff, transparent 34%), #f5f8fd;
  font:400 14px/1.6 'Poppins', system-ui, sans-serif; }
.vp *, .vp *::before, .vp *::after { box-sizing:border-box; }
.vp h1, .vp h2 { margin:0; color:var(--navy); font-family:inherit; font-weight:600; line-height:1.3; letter-spacing:normal; }
.vp h2 { font-size:1.02rem; }
.vp p { margin:0; }
.vp button { font-family:inherit; font-size:inherit; line-height:inherit; letter-spacing:inherit; color:inherit; cursor:pointer; }
.vp button:disabled { opacity:.5; cursor:not-allowed; }
.vp button:focus-visible { outline:3px solid var(--gold); outline-offset:2px; }
.vp svg { width:20px; height:20px; flex:none; fill:none; stroke:currentColor; stroke-width:1.8; stroke-linecap:round; stroke-linejoin:round; }
.vp-wrap { width:min(1280px, 100% - 48px); margin-inline:auto; }

.vp .vp-btn { display:inline-flex; align-items:center; justify-content:center; gap:8px; padding:9px 18px; border:1px solid var(--blue); border-radius:10px; background:var(--blue); color:#fff; font-size:.84rem; font-weight:600; transition:transform .2s, box-shadow .2s, background .2s; }
.vp .vp-btn:not(:disabled):hover { transform:translateY(-2px); box-shadow:0 8px 18px #0b72e733; }
.vp .vp-btn.line { border-color:#c7d6ea; background:#fff; color:var(--navy); }
.vp .vp-btn.danger { border-color:#efb2a8; background:#fff; color:#b3261e; }
.vp .vp-btn.gold { border-color:#ffc933; background:#ffc933; color:#3b2a00; }
.vp-btn svg { width:18px; height:18px; }
.vp .vp-link { padding:0; border:0; background:none; color:var(--blue-text); font-size:.82rem; font-weight:600; }
.vp .vp-link:hover { text-decoration:underline; }

.vp-nav { position:sticky; top:0; z-index:20; background:#fff; border-bottom:1px solid var(--line); }
.vp-nav-row { min-height:72px; display:flex; align-items:center; justify-content:space-between; gap:12px; }
.vp .vp-logo { display:flex; align-items:center; gap:10px; padding:0; border:0; background:none; text-align:left; }
.vp-logo img { width:52px; height:52px; object-fit:contain; }
.vp-logo > span { display:flex; flex-direction:column; padding-left:12px; border-left:2px solid var(--line); line-height:1.15; }
.vp-logo strong { color:var(--navy); font-size:1.35rem; }
.vp-logo em { color:#d89b00; font-style:normal; }
.vp-logo small { color:var(--navy); font-size:.78rem; font-weight:600; }
.vp-nav-actions { display:flex; gap:10px; }

.vp-main { padding:22px 0 100px; }

/* Banner */
.vp-hero { position:relative; display:flex; align-items:center; gap:24px; overflow:hidden; padding:28px 28px 54px; border-radius:20px; background:linear-gradient(120deg, #0c2d57, #0b72e7); color:#fff; animation:vp-up .45s ease backwards; }
.vp-ring { position:relative; z-index:1; flex:none; width:128px; height:128px; }
.vp .vp-ring > svg { position:absolute; inset:0; width:100%; height:100%; transform:rotate(-90deg); }
.vp-ring circle { stroke:#ffffff33; stroke-width:6; }
.vp-ring circle.value { stroke:#ffc933; stroke-dasharray:100; transition:stroke-dashoffset 1s ease; animation:vp-ring 1.2s ease backwards; }
.vp-btn.spin svg { animation:vp-spin .8s linear infinite; }
@keyframes vp-spin { to { transform:rotate(360deg); } }
.vp-btn:disabled { opacity:.6; cursor:not-allowed; }
.vp-photo { position:absolute; inset:11px; overflow:hidden; border-radius:50%; background:#dcebff; }
.vp-photo img, .vp-mini img { width:100%; height:100%; object-fit:cover; display:block; }
.vp .vp-person { width:100%; height:100%; display:block; fill:var(--blue); stroke:none; }
.vp .vp-camera { position:absolute; right:2px; bottom:4px; width:38px; height:38px; display:grid; place-items:center; border:3px solid #fff; border-radius:50%; background:var(--blue); color:#fff; transition:transform .25s; }
.vp .vp-camera:hover { transform:scale(1.12) rotate(-8deg); }
.vp-hero-text { position:relative; z-index:1; flex:1; min-width:0; }
.vp-hero-text > p { font-size:.74rem; font-weight:600; text-transform:uppercase; letter-spacing:.1em; opacity:.85; }
.vp .vp-hero h1 { color:#fff; font-size:clamp(1.4rem, 3.2vw, 2rem); font-weight:700; overflow-wrap:anywhere; }
.vp-chips { display:flex; flex-wrap:wrap; gap:8px; margin-top:8px; }
.vp-chips span { padding:3px 12px; border:1px solid #ffffff55; border-radius:30px; background:#ffffff1f; font-size:.76rem; font-weight:600; }
.vp-chips span.gold { border-color:#ffc933; background:#fff4cf; color:#5c4100; }
.vp-hero-buttons { display:flex; flex-wrap:wrap; align-items:center; gap:16px; margin-top:14px; }
.vp .vp-hero .vp-link { color:#fff; }
.vp-score { position:relative; z-index:1; align-self:flex-start; text-align:right; }
.vp-score strong { display:block; font-size:2.1rem; line-height:1.1; }
.vp-score span { font-size:.8rem; opacity:.9; }
.vp .vp-pulse { position:absolute; left:0; bottom:4px; width:100%; height:48px; }
.vp-pulse path { stroke:#ffc933; stroke-width:2.5; stroke-linejoin:miter; opacity:.8; animation:vp-draw 3.5s linear infinite; }

.vp-layout { display:grid; grid-template-columns:290px minmax(0, 1fr); gap:18px; margin-top:18px; align-items:start; }
.vp-side { position:sticky; top:90px; display:grid; gap:14px; }

/* Flip card */
.vp .vp-card-flip { width:100%; padding:0; border:0; border-radius:18px; background:none; text-align:left; perspective:1000px; animation:vp-up .45s ease .1s backwards; }
.vp-card-inner { display:grid; transform-style:preserve-3d; transition:transform .7s cubic-bezier(.4,1.2,.5,1); }
.vp-card-flip.flipped .vp-card-inner { transform:rotateY(180deg); }
.vp-face { grid-area:1 / 1; display:flex; flex-direction:column; gap:8px; min-height:182px; padding:16px; border-radius:18px; backface-visibility:hidden; -webkit-backface-visibility:hidden; box-shadow:0 12px 26px #0c2d5726; }
.vp-face.front { justify-content:space-between; border:1px solid var(--line); border-top:6px solid var(--gold); background:#fff; }
.vp-face.back { background:var(--navy); color:#fff; transform:rotateY(180deg); }
.vp-face-top { display:flex; align-items:center; gap:8px; color:var(--navy); font-size:.74rem; font-weight:700; text-transform:uppercase; letter-spacing:.07em; }
.vp-face-top img { width:26px; height:26px; object-fit:contain; }
.vp-face.back .vp-face-top { color:#ffc933; }
.vp-face-person { display:flex; align-items:center; gap:12px; }
.vp-face-person > span:last-child { display:flex; flex-direction:column; min-width:0; line-height:1.45; overflow-wrap:anywhere; }
.vp-face-person strong { color:var(--navy); }
.vp-face-person small { color:var(--muted); font-size:.74rem; }
.vp-mini { flex:none; width:54px; height:54px; overflow:hidden; border-radius:14px; background:#dcebff; }
.vp-face-hint { display:flex; align-items:center; gap:6px; color:var(--blue-text); font-size:.72rem; font-weight:600; }
.vp .vp-face-hint svg { width:15px; height:15px; }
.vp-card-flip:hover .vp-face-hint svg { animation:vp-spin .7s ease; }
.vp-face-row { display:flex; justify-content:space-between; gap:12px; padding-bottom:5px; border-bottom:1px solid #ffffff26; font-size:.78rem; text-align:right; overflow-wrap:anywhere; }
.vp-face-row b { flex:none; font-weight:500; opacity:.75; }

/* Section menu */
.vp-menu { display:grid; gap:4px; padding:8px; border:1px solid var(--line); border-radius:16px; background:#fff; animation:vp-up .45s ease .18s backwards; }
.vp-menu-list { display:grid; gap:4px; min-width:0; }
.vp .vp-menu button.vp-menu-results { margin-top:6px; border:1px solid #edcb75; background:#fffaeb; }
.vp .vp-menu button.vp-menu-results:hover { background:#fff2cc; }
.vp .vp-menu button.vp-menu-results[aria-current] { border-color:#ffc933; background:#ffc933; color:#3b2a00; }
.vp .vp-menu-results > svg:last-child { width:16px; height:16px; transition:transform .25s; }
.vp-menu-results:hover > svg:last-child { transform:translateX(4px); }
.vp-unsaved { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px; padding:12px 16px; border:1px dashed var(--gold); border-radius:16px; background:#fffaeb; color:#7a5200; font-size:.82rem; font-weight:600; animation:vp-up .35s ease; }
.vp .vp-menu button { display:flex; align-items:center; gap:10px; padding:9px 12px; border:0; border-radius:10px; background:none; color:var(--navy); font-size:.84rem; font-weight:600; text-align:left; transition:background .2s, color .2s, padding .2s; }
.vp .vp-menu button:hover { background:var(--soft); padding-left:16px; }
.vp .vp-menu button[aria-current] { background:var(--blue); color:#fff; }
.vp-menu span { flex:1; }
.vp-menu b { min-width:22px; height:22px; display:grid; place-items:center; border-radius:20px; background:#fff2cc; color:#7a5200; font-size:.7rem; }
.vp-menu b.done { background:#e4f7ec; color:#14663a; }
.vp .vp-menu b svg { width:13px; height:13px; stroke-width:3; }

/* Content */
.vp-content { display:grid; gap:14px; min-width:0; }
.vp-todo { padding:18px 20px; border:1px dashed var(--gold); border-radius:16px; background:#fffaeb; animation:vp-up .45s ease .1s backwards; }
.vp-todo p { margin-bottom:10px; color:var(--muted); font-size:.82rem; }
.vp-todo div { display:flex; flex-wrap:wrap; gap:8px; }
.vp .vp-todo button { padding:4px 12px; border:1px solid #edcb75; border-radius:30px; background:#fff; color:#7a5200; font-size:.76rem; font-weight:600; transition:transform .2s, background .2s; }
.vp .vp-todo button:hover { transform:translateY(-2px); background:#fff2cc; }
.vp-section { scroll-margin-top:90px; padding:20px; border:1px solid var(--line); border-radius:16px; background:#fff; transition:border-color .25s, box-shadow .25s, transform .25s; animation:vp-up .45s ease backwards; animation-delay:calc(var(--i) * 90ms + 100ms); }
.vp-section:hover { border-color:#a9cdf6; box-shadow:0 10px 24px #0b72e714; }
.vp-section.editing { border-color:#a9cdf6; }
.vp-section-head { display:flex; align-items:center; gap:12px; margin-bottom:16px; }
.vp-section-head > div { flex:1; min-width:0; }
.vp-section-head p { color:var(--muted); font-size:.78rem; }
.vp-icon { flex:none; width:44px; height:44px; display:grid; place-items:center; border-radius:12px; background:var(--soft); color:var(--blue); transition:background .25s, color .25s; }
.vp-section:hover .vp-section-head .vp-icon { background:var(--blue); color:#fff; }
.vp-section:hover .vp-section-head .vp-icon svg { animation:vp-wiggle .5s ease; }
.vp-grid { display:grid; grid-template-columns:repeat(auto-fit, minmax(200px, 1fr)); gap:14px; }
.vp-field { display:flex; flex-direction:column; align-items:stretch; gap:5px; min-width:0; }
.vp-field.wide { grid-column:1 / -1; }
.vp-field label, .vp-label { color:var(--muted); font-size:.74rem; font-weight:600; }
.vp-value { display:flex; align-items:center; gap:8px; min-height:42px; padding:8px 12px; border-radius:10px; background:#f3f7fc; color:var(--navy); font-weight:600; overflow-wrap:anywhere; }
.vp-value.empty { border:1px dashed #c7d6ea; background:none; color:#6b7685; font-weight:400; }
.vp-value.locked { color:var(--muted); }
.vp .vp-value svg { width:16px; height:16px; }
.vp-field input, .vp-field select, .vp-dialog input { width:100%; min-width:0; height:42px; margin:0; padding:0 12px; border:1.5px solid #c7d6ea; border-radius:10px; background:#fff; color:#1b1d21; font:400 .86rem 'Poppins', system-ui, sans-serif; animation:vp-fade .25s ease; }
.vp-field input:focus, .vp-field select:focus, .vp-dialog input:focus { outline:none; border-color:var(--blue); box-shadow:0 0 0 3px #0b72e733; }
.vp-field.bad input { border-color:#c0392b; animation:vp-shake .35s ease; }
.vp-field-error { color:#a02d22; font-size:.74rem; }
.vp-tag { align-self:flex-start; padding:2px 10px; border-radius:20px; background:var(--soft); color:var(--blue-text); font-size:.7rem; font-weight:600; animation:vp-pop .3s ease; }
.vp-tag.ok { background:#e4f7ec; color:#14663a; }
.vp-tag.wait { background:#fff2cc; color:#7a5200; }

.vp-privacy { display:flex; gap:14px; padding:18px 20px; border:1px solid #cfe0f5; border-radius:16px; background:var(--soft); }
.vp .vp-privacy .vp-icon { background:#fff; }
.vp .vp-privacy h2 { font-size:.9rem; }
.vp-privacy p { color:var(--muted); font-size:.78rem; }

.vp-savebar { position:sticky; bottom:12px; z-index:10; display:flex; flex-wrap:wrap; align-items:center; gap:10px; padding:12px 16px; border:1px solid var(--blue); border-radius:16px; background:#fff; box-shadow:0 12px 30px #0c2d5733; animation:vp-up .35s ease; }
.vp-savebar p { flex:1; min-width:160px; display:flex; flex-direction:column; color:var(--navy); line-height:1.4; }
.vp-savebar small { color:var(--muted); font-size:.74rem; }

.vp-backdrop { position:fixed; inset:0; z-index:100; display:grid; place-items:center; padding:16px; background:rgba(12,45,87,.5); animation:vp-fade .2s ease; }
.vp-dialog { width:min(420px, 100%); max-height:calc(100vh - 32px); overflow-y:auto; display:flex; flex-direction:column; align-items:center; gap:12px; padding:26px; border-radius:20px; background:#fff; text-align:center; box-shadow:0 24px 60px #0c2d5740; animation:vp-pop .3s ease; }
.vp-dialog p { color:var(--muted); overflow-wrap:anywhere; }
.vp-dialog input { text-align:center; letter-spacing:.3em; }
.vp-dialog small { color:var(--muted); font-size:.74rem; }
.vp-dialog .vp-field-error { color:#a02d22; }
.vp-dialog > div { width:100%; display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-top:6px; }

.vp-toast { position:fixed; left:50%; top:86px; z-index:110; width:max-content; max-width:calc(100% - 32px); display:flex; align-items:center; gap:10px; padding:11px 18px; border-radius:12px; background:var(--navy); color:#fff; font-size:.82rem; font-weight:600; box-shadow:0 12px 30px #0c2d5750; transform:translateX(-50%); animation:vp-toast .35s ease backwards; }
.vp .vp-toast svg { color:#ffc933; stroke-width:2.6; }
.vp-toast.bad { background:#8a2a1f; }

@keyframes vp-up { from { opacity:0; transform:translateY(16px); } }
@keyframes vp-fade { from { opacity:0; } }
@keyframes vp-pop { from { opacity:0; transform:scale(.85); } 70% { transform:scale(1.04); } }
@keyframes vp-toast { from { opacity:0; transform:translate(-50%, -16px); } }
@keyframes vp-ring { from { stroke-dashoffset:100; } }
@keyframes vp-draw { 0% { stroke-dasharray:100; stroke-dashoffset:100; } 70%, 85% { stroke-dasharray:100; stroke-dashoffset:0; } 100% { stroke-dasharray:100; stroke-dashoffset:-100; } }
@keyframes vp-wiggle { 25% { transform:rotate(-12deg); } 60% { transform:rotate(10deg); } }
@keyframes vp-spin { to { transform:rotate(360deg); } }
@keyframes vp-shake { 25% { transform:translateX(-5px); } 75% { transform:translateX(5px); } }

@media (max-width:860px) {
  .vp-layout { grid-template-columns:minmax(0, 1fr); }
  .vp-side { position:static; }
  .vp-card-flip { max-width:420px; justify-self:center; }
  .vp-menu-list { display:flex; overflow-x:auto; }
  .vp .vp-menu-list button { flex:none; }
  .vp .vp-menu button:hover { padding-left:12px; }
}
@media (max-width:620px) {
  .vp-logo img { width:42px; height:42px; }
  .vp-logo strong { font-size:1.1rem; }
  .vp-nav-actions span { display:none; }
  .vp .vp-nav-actions .vp-btn { padding:9px 11px; }
  .vp-hero { flex-direction:column; gap:14px; padding:22px 16px 54px; text-align:center; }
  .vp-score { align-self:center; text-align:center; }
  .vp-chips, .vp-hero-buttons { justify-content:center; }
  .vp-section { padding:16px; }
  .vp-grid { grid-template-columns:minmax(0, 1fr); }
  .vp-savebar .vp-btn { flex:1; }
}
@media (prefers-reduced-motion:reduce) {
  html { scroll-behavior:auto; }
  .vp *, .vp *::before, .vp *::after { animation:none !important; transition:none !important; }
}
`;