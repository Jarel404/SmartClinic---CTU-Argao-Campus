import { useState } from "react";
import LoginPage from "./components/LoginPage";
import CreateAccountPage from "./components/CreateAccountPage";
import ForgotPasswordPage from "./components/ForgotPasswordPage";
import ClinicHomePage from "./components/ClinicHomePage";
import BookingPage from "./components/BookingPage";

export default function App() {
  const [page, setPage] = useState("home"); // visitors can book without logging in
  const [resetId, setResetId] = useState("");
  const [bookingService, setBookingService] = useState("consultation");

  const goTo = (next) => {
    window.scrollTo(0, 0);
    setPage(next);
  };

  // Sends the new account to your server.
  const register = async (account) => {
    const response = await fetch("/api/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(account),
    }).catch(() => null);
    const data = await response?.json().catch(() => null);
    if (!response?.ok) return alert(data?.message || "Could not reach the server.");
    alert("Account created. You can now log in.");
    goTo("login");
  };

  if (page === "booking") {
    return <BookingPage serviceId={bookingService} onBack={() => goTo("home")} />;
  }

  if (page === "register") {
    return <CreateAccountPage onSubmit={register} onBackToLogin={() => goTo("login")} />;
  }

  if (page === "forgot") {
    return <ForgotPasswordPage idNumber={resetId} onBackToLogin={() => goTo("login")} />;
  }

  if (page === "login") {
    return (
      <LoginPage
        onLogin={() => goTo("home")}
        onCreateAccount={() => goTo("register")}
        onForgotPassword={(id) => {
          setResetId(id);
          goTo("forgot");
        }}
      />
    );
  }

  return (
    <ClinicHomePage
      onLogin={() => goTo("login")}
      onBook={(serviceId) => {
        setBookingService(serviceId);
        goTo("booking");
      }}
    />
  );
}