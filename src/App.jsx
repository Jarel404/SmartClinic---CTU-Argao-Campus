import { forgetLastAnswers } from "./components/clinicApi";
import { Suspense, lazy, useEffect, useState } from "react";

import LoginPage from "./components/LoginPage";
import ClinicHomePage from "./components/ClinicHomePage";
import PageLoader from "./components/PageLoader";
import { PageCurtain, usePageTransition } from "./components/PageTransition";

// The home and login pages load first. Every other page is a separate file that the
// browser downloads only when someone opens it, so the first visit (often on a phone) is lighter.
const VerifyPage = lazy(() => import("./components/VerifyPage"));
const CreateAccountPage = lazy(() => import("./components/CreateAccountPage"));
const ForgotPasswordPage = lazy(() => import("./components/ForgotPasswordPage"));
const BookingPage = lazy(() => import("./components/BookingPage"));
const PatientDashboard = lazy(() => import("./components/PatientDashboard"));
const ViewProfile = lazy(() => import("./components/ViewProfile"));
const AdminDashboard = lazy(() => import("./components/AdminDashboard"));
const SecretaryDashboard = lazy(() => import("./components/SecretaryDashboard"));
const NurseDashboard = lazy(() => import("./components/NurseDashboard"));
const DoctorDashboard = lazy(() => import("./components/DoctorDashboard"));
const ChatAssistant = lazy(() => import("./components/ChatAssistant"));

// Each staff role has its own page and dashboard file.
const STAFF_PAGES = ["admin", "secretary", "nurse", "doctor"];
const staffPage = (role) => (STAFF_PAGES.includes(role) ? role : "admin");
const ACCOUNT_PAGES = ["login", "register", "forgot"];
const SESSION_KEY = "smartclinic.session";
const SESSION_EXPIRES_KEY = "smartclinic.session.expiresAt";

function clearStoredSession() {
  sessionStorage.removeItem(SESSION_KEY);
  sessionStorage.removeItem(SESSION_EXPIRES_KEY);
}

// Text shown on the animated screen while changing pages.
function transitionLabel(from, to) {
  if (to === "login") return ["patient", "profile", ...STAFF_PAGES].includes(from) ? "Logging you out" : "Opening log in";
  if (to === "register") return "Setting up your new account";
  if (to === "forgot") return "Opening password reset";
  if (to === "patient") return "Welcome back!";
  if (STAFF_PAGES.includes(to)) return `Opening the ${to} workspace`;
  return from === "login" ? "Entering as guest" : "Going to the home page";
}

// Scanning the QR code on a document opens /?verify=CODE, a public page that needs no login.
export default function App() {
  const code = new URLSearchParams(window.location.search).get("verify");
  if (!code) return <MainApp />;
  return <Suspense fallback={<PageLoader />}><VerifyPage code={code.slice(0, 40)} /></Suspense>;
}

function MainApp() {
  const [page, setPage] = useState("home"); // visitors can book without logging in
  const [resetId, setResetId] = useState("");
  const [bookingService, setBookingService] = useState("consultation");
  const [patient, setPatient] = useState(null);
  const [profileStart, setProfileStart] = useState(null); // where My profile opens, set by a notification
  const [staff, setStaff] = useState(null);
  const [session, setSession] = useState(null);
  const [authChecking, setAuthChecking] = useState(true);

  const loadPatientProfile = async (accessToken, user) => {
    try {
      const response = await fetch("/api/me/profile", {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const data = await response.json();
      return response.ok ? { ...user, ...data } : user;
    } catch {
      return user;
    }
  };
  const [authNotice, setAuthNotice] = useState("");
  const [navigate, curtain] = usePageTransition(setPage);

  useEffect(() => {
    let active = true;

    const restoreSession = async () => {
      const accessToken = sessionStorage.getItem(SESSION_KEY);
      const expiresAt = Number(sessionStorage.getItem(SESSION_EXPIRES_KEY));
      if (!accessToken) {
        sessionStorage.removeItem(SESSION_EXPIRES_KEY);
        setAuthChecking(false);
        return;
      }
      if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
        clearStoredSession();
        if (active) setAuthNotice("Your saved session expired. Please log in again.");
        setAuthChecking(false);
        return;
      }

      const headers = { Authorization: `Bearer ${accessToken}` };
      try {
        const response = await fetch("/api/me", { headers });
        const data = await response.json();
        if (!response.ok) {
          if (response.status === 401) {
            clearStoredSession();
            if (active) setAuthNotice("Your saved session expired. Please log in again.");
          } else if (active) {
            setAuthNotice(data.message || "Could not verify your saved session.");
          }
          return;
        }

        let user = data;
        if (user.role !== "user") {
          const staffResponse = await fetch("/api/staff/me", { headers });
          const staffData = await staffResponse.json();
          if (!staffResponse.ok) {
            clearStoredSession();
            if (active) {
              setAuthNotice(staffData.message || "This account cannot access the staff workspace.");
            }
            return;
          }
          user = staffData;
        }

        if (!active) return;
        setSession({ accessToken, user, expiresAt });
        if (user.role === "user") {
          setPatient(await loadPatientProfile(accessToken, user));
          setPage("patient");
        } else {
          setStaff({ idNumber: user.idNumber, name: user.fullName, role: user.role });
          setPage(staffPage(user.role));
        }
      } catch {
        if (active) setAuthNotice("Could not verify your saved session. Please try again.");
      } finally {
        if (active) setAuthChecking(false);
      }
    };

    restoreSession();
    return () => {
      active = false;
    };
  }, []);

  // "apply" updates user data at the moment the next page appears.
  const goTo = (next, apply) => {
    const animated = ACCOUNT_PAGES.includes(page) || ACCOUNT_PAGES.includes(next);
    navigate(next, { apply, label: animated ? transitionLabel(page, next) : null });
  };

  // Register patient account
  const register = async (account) => {
    try {
      const response = await fetch("/api/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(account),
      });
      const data = await response.json();
      if (!response.ok) {
        return { ok: false, message: data.message || "Could not create the account." };
      }
      // A new account goes straight to its dashboard; if that sign-in fails, the "Account created" screen still shows.
      await handleLogin({ idNumber: account.idNumber, password: account.password, role: "user" });
      return { ok: true };
    } catch {
      return { ok: false, message: "Could not reach the server. Please try again." };
    }
  };

  const handleLogin = async (login) => {
    try {
      const response = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(login),
      });
      const data = await response.json();
      if (!response.ok) {
        return { ok: false, message: data.message || "Could not log in." };
      }

      const accessToken = data.accessToken;
      let user = data.user;
      const expiresIn = Number(data.expiresIn);
      if (!accessToken || !Number.isFinite(expiresIn) || expiresIn <= 0) {
        return { ok: false, message: "The server returned an invalid session." };
      }
      if (user.role !== "user") {
        const staffResponse = await fetch("/api/staff/me", {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        const staffData = await staffResponse.json();
        if (!staffResponse.ok) {
          return { ok: false, message: staffData.message || "This account cannot access the staff workspace." };
        }
        user = staffData;
      }

      const expiresAt = Date.now() + expiresIn * 1000;
      sessionStorage.setItem(SESSION_KEY, accessToken);
      sessionStorage.setItem(SESSION_EXPIRES_KEY, String(expiresAt));
      setSession({ accessToken, user, expiresAt });
      setAuthNotice("");
      if (user.role === "user") {
        user = await loadPatientProfile(accessToken, user);
        goTo("patient", () => {
          setPatient(user);
          setStaff(null);
        });
      } else {
        goTo(staffPage(user.role), () => {
          setStaff({ idNumber: user.idNumber, name: user.fullName, role: user.role });
          setPatient(null);
        });
      }
      return { ok: true };
    } catch {
      return { ok: false, message: "Could not reach the server. Please try again." };
    }
  };

  const clearUser = () => {
    clearStoredSession();
    setSession(null);
    setPatient(null);
    setStaff(null);
  };

  const savePatientProfile = async (profile) => {
    if (!session?.accessToken) return { ok: false, message: "Please log in again." };
    try {
      const response = await fetch("/api/me/profile", {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${session.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(profile),
      });
      const data = await response.json();
      if (!response.ok) return { ok: false, message: data.message || "Could not save the profile." };
      setPatient({ ...patient, ...data.profile });
      return { ok: true, profile: data.profile };
    } catch {
      return { ok: false, message: "Could not reach the server. Please try again." };
    }
  };

  // Changing the email is two steps: a code is sent to the NEW address, then the code is entered.
  const emailRequest = async (path, body) => {
    if (!session?.accessToken) return { ok: false, message: "Please log in again." };
    try {
      const response = await fetch(`/api/me/email/${path}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${session.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) return { ok: false, message: data?.message || "Could not change the email." };
      return { ok: true, data };
    } catch {
      return { ok: false, message: "Could not reach the server. Please try again." };
    }
  };

  const requestEmailCode = (email) => emailRequest("code", { email });

  const confirmEmailCode = async (email, code) => {
    const result = await emailRequest("confirm", { email, code });
    if (result.ok) setPatient((current) => ({ ...current, email: result.data.email }));
    return result;
  };

  // Changes only the profile picture, so a long or invalid field elsewhere cannot block it.
  const savePatientPhoto = async (photoUrl) => {
    if (!session?.accessToken) return { ok: false, message: "Please log in again." };
    try {
      const response = await fetch("/api/me/profile/photo", {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${session.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ photoUrl }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) return { ok: false, message: data?.message || "Could not save the photo." };
      setPatient((current) => ({ ...current, photoUrl: data.profile.photoUrl }));
      return { ok: true };
    } catch {
      return { ok: false, message: "Could not reach the server. Please try again." };
    }
  };

  // Re-reads the signed-in patient's profile (the Refresh button on the profile page).
  const refreshPatient = async () => {
    if (!session?.accessToken) return { ok: false, message: "Please log in again." };
    try {
      const response = await fetch("/api/me/profile", { headers: { Authorization: `Bearer ${session.accessToken}` } });
      const data = await response.json().catch(() => null);
      if (!response.ok) return { ok: false, message: data?.message || "Could not refresh your profile." };
      setPatient((current) => ({ ...current, ...data }));
      return { ok: true, profile: data };
    } catch {
      return { ok: false, message: "Could not reach the server. Please try again." };
    }
  };

  const logout = async (destination = "login") => {
    forgetLastAnswers();
    if (session?.accessToken) {
      try {
        const response = await fetch("/api/session", {
          method: "DELETE",
          headers: { Authorization: `Bearer ${session.accessToken}` },
        });
        if (!response.ok && response.status !== 401) {
          const data = await response.json().catch(() => null);
          setAuthNotice(data?.message || "Could not end the session. Please try again.");
          return;
        }
      } catch {
        setAuthNotice("Could not reach the server to end your session. Please try again.");
        return;
      }
    }
    setAuthNotice("");
    goTo(destination, clearUser);
  };

  useEffect(() => {
    if (!session) return undefined;
    const timer = window.setTimeout(() => {
      clearStoredSession();
      setSession(null);
      setPatient(null);
      setStaff(null);
      setAuthNotice("Your session expired. Please log in again.");
      setPage("login");
    }, Math.max(0, session.expiresAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [session]);

  const startBooking = (serviceId) => {
    setBookingService(serviceId);
    goTo("booking");
  };

  const renderPage = () => {
    if (authChecking) {
      return <main aria-busy="true"><p role="status">Checking your session...</p></main>;
    }

    // Booking page
    if (page === "booking") {
      return (
        <BookingPage
          serviceId={bookingService}
          accessToken={patient ? session?.accessToken : undefined}
          onBack={() => goTo(patient ? "patient" : "home")}
        />
      );
    }

    // Create account page
    if (page === "register") {
      return <CreateAccountPage onSubmit={register} onBackToLogin={() => goTo("login")} />;
    }

    // Forgot password page
    if (page === "forgot") {
      return <ForgotPasswordPage idNumber={resetId} onBackToLogin={() => goTo("login")} />;
    }

    // Patient dashboard
    if (page === "patient") {
      return (
        <PatientDashboard
          patient={patient}
          onLogout={logout}
          onViewProfile={(start) => { setProfileStart(start?.view ? start : null); goTo("profile"); }}
          onBook={startBooking}
        />
      );
    }

    // View profile page
    if (page === "profile") {
      return (
        <ViewProfile
          start={profileStart}
          patient={patient}
          onBack={() => goTo("patient")}
          onLogout={logout}
          onSaveProfile={savePatientProfile}
          onSavePhoto={savePatientPhoto}
          onRefresh={refreshPatient}
          onRequestEmailCode={requestEmailCode}
          onConfirmEmailCode={confirmEmailCode}
          accessToken={session?.accessToken}
          onBook={startBooking}
          onChangePassword={() => {
            setResetId(patient.idNumber);
            logout("forgot");
          }}
        />
      );
    }

    // Staff dashboard
    if (STAFF_PAGES.includes(page) && staff?.role === page) {
      const Dashboard = { admin: AdminDashboard, secretary: SecretaryDashboard, nurse: NurseDashboard, doctor: DoctorDashboard }[page];
      return <Dashboard currentUser={staff} onLogout={logout} accessToken={session?.accessToken} />;
    }

    // Login page
    if (page === "login") {
      return (
        <LoginPage
          onLogin={handleLogin}
          authNotice={authNotice}
          onCreateAccount={() => goTo("register")}
          onContinueAsGuest={() => goTo("home", clearUser)}
          onForgotPassword={(id) => {
            setResetId(id);
            goTo("forgot");
          }}
        />
      );
    }

    // Public home page
    return (
      <ClinicHomePage
        onLogin={() => goTo("login")}
        onBook={startBooking}
      />
    );
  };

  return (
    <>
      {authNotice && page !== "login" && <p role="alert">{authNotice}</p>}
      <Suspense fallback={<PageLoader />}>
        {renderPage()}
      </Suspense>
      {!staff && <Suspense fallback={null}><ChatAssistant /></Suspense>}
      <PageCurtain curtain={curtain} />
    </>
  );
}