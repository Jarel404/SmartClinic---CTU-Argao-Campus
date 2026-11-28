import { useState } from "react";

import LoginPage from "./components/LoginPage";
import CreateAccountPage from "./components/CreateAccountPage";
import ForgotPasswordPage from "./components/ForgotPasswordPage";
import ClinicHomePage from "./components/ClinicHomePage";
import BookingPage from "./components/BookingPage";
import PatientDashboard from "./components/PatientDashboard";
import ViewProfile from "./components/ViewProfile";
import AdminDashboard from "./components/AdminDashboard";

export default function App() {
  const [page, setPage] = useState("home"); // visitors can book without logging in
  const [resetId, setResetId] = useState("");
  const [bookingService, setBookingService] = useState("consultation");
  const [patient, setPatient] = useState(null);
  const [staff, setStaff] = useState(null);

  const goTo = (next) => {
    window.scrollTo(0, 0);
    setPage(next);
  };

  // Register patient account
  const register = async (account) => {
    const response = await fetch("/api/register", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(account),
    }).catch(() => null);

    const data = await response?.json().catch(() => null);

    if (!response?.ok) {
      alert(data?.message || "Could not reach the server.");
      return;
    }

    alert("Account created. You can now log in.");

    // Keep the profile details for the dashboard (not the password).
    const { idNumber, fullName, email, phone } = account;
    setPatient({ idNumber, fullName, email, phone });
    goTo("login");
  };

  const handleLogin = (login) => {
    // Patient login
    if (login.role === "user") {
      setPatient((current) => {
        const known = current?.idNumber === login.idNumber ? current : null;
        return {
          idNumber: login.idNumber,
          fullName: known ? known.fullName : "Profile",
          email: known ? known.email : "",
          phone: known ? known.phone : "",
        };
      });
      setStaff(null);
      goTo("patient");
    }
    // Admin, Secretary, Nurse, or Doctor login
    else {
      setStaff({
        idNumber: login.idNumber,
        name: login.idNumber,
        role: login.role,
      });
      setPatient(null);
      goTo("admin");
    }
  };

  const logout = () => {
    setPatient(null);
    setStaff(null);
    goTo("login");
  };

  const startBooking = (serviceId) => {
    setBookingService(serviceId);
    goTo("booking");
  };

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
        onChangePassword={() => {
          setResetId(patient.idNumber);
          setPatient(null);
          goTo("forgot");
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
}