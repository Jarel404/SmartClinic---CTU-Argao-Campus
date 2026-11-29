import { useState } from "react";

import LoginPage from "./components/LoginPage";cd: "SmartClinic---CTU-Argao-Campus-main"
import CreateAccountPage from "./components/CreateAccountPage";
import ForgotPasswordPage from "./components/ForgotPasswordPage";
import ClinicHomePage from "./components/ClinicHomePage";
import BookingPage from "./components/BookingPage";
import PatientDashboard from "./components/PatientDashboard";
import ViewProfile from "./components/ViewProfile";
import AdminDashboard from "./components/AdminDashboard";
import { PageCurtain, usePageTransition } from "./components/PageTransition";

const ACCOUNT_PAGES = ["login", "register", "forgot"];

// Text shown on the animated screen while changing pages.
function transitionLabel(from, to) {
  if (to === "login") return ["patient", "profile", "admin"].includes(from) ? "Logging you out" : "Opening log in";
  if (to === "register") return "Setting up your new account";
  if (to === "forgot") return "Opening password reset";
  if (to === "patient") return "Welcome back!";
  if (to === "admin") return "Opening the staff workspace";
  return from === "login" ? "Entering as guest" : "Going to the home page";
}

export default function App() {
  const [page, setPage] = useState("home"); // visitors can book without logging in
  const [resetId, setResetId] = useState("");
  const [bookingService, setBookingService] = useState("consultation");
  const [patient, setPatient] = useState(null);
  const [staff, setStaff] = useState(null);
  const [navigate, curtain] = usePageTransition(setPage);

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

      if (data.role === "user") {
        goTo("patient", () => {
          setPatient(data);
          setStaff(null);
        });
      } else {
        goTo("admin", () => {
          setStaff({ idNumber: data.idNumber, name: data.fullName, role: data.role });
          setPatient(null);
        });
      }
      return { ok: true };
    } catch {
      return { ok: false, message: "Could not reach the server. Please try again." };
    }
  };

  const clearUser = () => {
    setPatient(null);
    setStaff(null);
  };

  const logout = () => goTo("login", clearUser);

  const startBooking = (serviceId) => {
    setBookingService(serviceId);
    goTo("booking");
  };

  const renderPage = () => {
    // Booking page
    if (page === "booking") {
      return (
        <BookingPage
          serviceId={bookingService}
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
          onViewProfile={() => goTo("profile")}
          onBook={startBooking}
        />
      );
    }

    // View profile page
    if (page === "profile") {
      return (
        <ViewProfile
          patient={patient}
          onBack={() => goTo("patient")}
          onLogout={logout}
          onSaveProfile={setPatient}
          onBook={startBooking}
          onChangePassword={() => {
            setResetId(patient.idNumber);
            goTo("forgot", clearUser);
          }}
        />
      );
    }

    // Staff dashboard
    if (page === "admin") {
      return <AdminDashboard currentUser={staff} onLogout={logout} />;
    }

    // Login page
    if (page === "login") {
      return (
        <LoginPage
          onLogin={handleLogin}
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
      {renderPage()}
      <PageCurtain curtain={curtain} />
    </>
  );
}