import { useState } from "react";
import LoginPage from "./components/LoginPage";
import CreateAccountPage from "./components/CreateAccountPage";
import ForgotPasswordPage from "./components/ForgotPasswordPage";
import PatientDashboard from "./components/PatientDashboard";
import AdminDashboard from "./components/AdminDashboard";

export default function App() {
  const [page, setPage] = useState("login");
  const [resetId, setResetId] = useState("");
  const [patient, setPatient] = useState(null);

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
    setPatient(account);
    setPage("login");
  };

  if (page === "register") {
    return (
      <CreateAccountPage
        onSubmit={register}
        onBackToLogin={() => setPage("login")}
      />
    );
  }

  if (page === "forgot") {
    return (
      <ForgotPasswordPage
        idNumber={resetId}
        onBackToLogin={() => setPage("login")}
      />
    );
  }

  if (page === "home") {
    return (
      <PatientDashboard
        patient={patient}
        onLogout={() => {
          setPatient(null);
          setPage("login");
        }}
      />
    );
  }

  if (page === "admin") {
    return (
      <AdminDashboard
        onLogout={() => {
          setPatient(null);
          setPage("login");
        }}
      />
    );
  }

  return (
    <LoginPage
      onLogin={(login) => {
        setPatient((current) => ({
          idNumber: login.idNumber,
          fullName: current?.idNumber === login.idNumber ? current.fullName : "Profile",
          email: current?.idNumber === login.idNumber ? current.email : "",
          phone: current?.idNumber === login.idNumber ? current.phone : "",
        }));
        setPage(login.role === "admin" ? "admin" : "home");
      }}
      onCreateAccount={() => setPage("register")}
      onForgotPassword={(id) => {
        setResetId(id);
        setPage("forgot");
      }}
    />
  );
}