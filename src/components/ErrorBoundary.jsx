import { Component } from "react";

// Catches a crash while drawing the page, so people see a message instead of a blank screen.
// A page file that is missing after a new deploy is fixed by reloading once.
export default class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error) {
    console.error("SmartClinic page crashed:", error);
    const message = String(error?.message || error);
    if (/dynamically imported module|Importing a module script failed|Loading chunk/i.test(message)) {
      try {
        if (!sessionStorage.getItem("sc-reloaded")) {
          sessionStorage.setItem("sc-reloaded", "1");
          window.location.reload();
        }
      } catch { /* storage blocked: show the message below */ }
    }
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" style={{ maxWidth: 480, margin: "15vh auto", padding: 24, textAlign: "center", fontFamily: "Poppins, system-ui, sans-serif" }}>
        <h2 style={{ color: "#0b2a5b" }}>Something went wrong</h2>
        <p style={{ color: "#556" }}>This page could not be shown. Reload it, or sign in again.</p>
        <p style={{ color: "#99a", fontSize: 12, wordBreak: "break-word" }}>{String(this.state.error?.message || this.state.error).slice(0, 200)}</p>
        <button type="button" onClick={() => window.location.reload()}
          style={{ padding: "10px 20px", border: 0, borderRadius: 10, background: "#0b6fe0", color: "#fff", fontWeight: 600, cursor: "pointer" }}>
          Reload
        </button>
      </div>
    );
  }
}
