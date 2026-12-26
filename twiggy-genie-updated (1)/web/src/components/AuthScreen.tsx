import React, { useState } from "react";
import { ShieldCheck, Sparkles } from "lucide-react";
import { api, setToken } from "../api";
import type { User } from "../types";

const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Pune", "Chennai"];
const ALLERGENS = ["peanut", "tree_nut", "dairy", "gluten", "soy", "egg", "shellfish"];

export const AuthScreen: React.FC<{ onAuth: (user: User) => void }> = ({ onAuth }) => {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("rohithponduru@gmail.com");
  const [password, setPassword] = useState("twiggy123");
  const [name, setName] = useState("");
  const [city, setCity] = useState("Bengaluru");
  const [address, setAddress] = useState("12th Main, Indiranagar, Bengaluru 560038");
  const [diet, setDiet] = useState("veg");
  const [allergens, setAllergens] = useState<string[]>(["peanut"]);
  const [budget, setBudget] = useState(500);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res =
        mode === "login"
          ? await api.login(email, password)
          : await api.signup({ email, password, name, city, address, diet, allergens, default_budget: budget });
      setToken(res.token);
      onAuth(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-screen">
      <div className="auth-card">
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
          <div className="brand-mark">
            <Sparkles size={18} />
          </div>
          <div>
            <h1 className="brand-title" style={{ fontSize: "1.45rem" }}>Twiggy Genie</h1>
            <div style={{ fontSize: "0.78rem", color: "var(--ink-subtle)" }}>
              AI Food Ordering · Remote MCP Server
            </div>
          </div>
        </div>

        <div className="nav-tabs" style={{ width: "100%", marginBottom: 18 }}>
          <button
            type="button"
            className={`nav-tab ${mode === "login" ? "active" : ""}`}
            style={{ flex: 1, justifyContent: "center" }}
            onClick={() => { setMode("login"); setError(null); }}
          >
            Sign in
          </button>
          <button
            type="button"
            className={`nav-tab ${mode === "signup" ? "active" : ""}`}
            style={{ flex: 1, justifyContent: "center" }}
            onClick={() => { setMode("signup"); setError(null); }}
          >
            Create account
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          {mode === "signup" && (
            <div className="form-field">
              <label htmlFor="auth-name">Full name</label>
              <input id="auth-name" className="input" value={name} onChange={(e) => setName(e.target.value)} required placeholder="Rohan Kulkarni" />
            </div>
          )}

          <div className="form-field">
            <label htmlFor="auth-email">Email</label>
            <input id="auth-email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>

          <div className="form-field">
            <label htmlFor="auth-password">Password</label>
            <input id="auth-password" className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} />
          </div>

          {mode === "signup" && (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div className="form-field">
                  <label htmlFor="auth-city">City</label>
                  <select id="auth-city" className="select" value={city} onChange={(e) => setCity(e.target.value)}>
                    {CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div className="form-field">
                  <label htmlFor="auth-diet">Diet</label>
                  <select id="auth-diet" className="select" value={diet} onChange={(e) => setDiet(e.target.value)}>
                    <option value="veg">Vegetarian</option>
                    <option value="jain">Jain</option>
                    <option value="eggetarian">Eggetarian</option>
                    <option value="nonveg">Non-veg</option>
                  </select>
                </div>
              </div>

              <div className="form-field">
                <label htmlFor="auth-address">Delivery address</label>
                <input id="auth-address" className="input" value={address} onChange={(e) => setAddress(e.target.value)} required />
              </div>

              <div className="form-field">
                <label htmlFor="auth-budget">Default budget (₹)</label>
                <input id="auth-budget" className="input" type="number" min={100} value={budget} onChange={(e) => setBudget(Number(e.target.value))} />
              </div>

              <div className="form-field">
                <label>Allergens to block in code</label>
                <div className="chip-grid">
                  {ALLERGENS.map((a) => (
                    <button
                      type="button"
                      key={a}
                      className={`toggle-chip ${allergens.includes(a) ? "selected" : ""}`}
                      onClick={() => toggleAllergen(a)}
                    >
                      {a.replace("_", " ")}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {error && (
            <div className="warning-box" style={{ background: "var(--nonveg-soft)", borderColor: "#efb8b8", color: "var(--nonveg)", marginBottom: 12 }}>
              {error}
            </div>
          )}

          <button type="submit" className="btn btn-primary" style={{ width: "100%", padding: "10px 14px" }} disabled={busy}>
            {busy ? "Please wait..." : mode === "login" ? "Sign in to Twiggy Genie" : "Create profile & start ordering"}
          </button>
        </form>

        <div style={{ marginTop: 14, padding: "10px 12px", background: "var(--surface-soft)", borderRadius: 10, fontSize: "0.78rem", color: "var(--ink-muted)", display: "flex", gap: 8, alignItems: "flex-start" }}>
          <ShieldCheck size={16} style={{ flexShrink: 0, marginTop: 2, color: "var(--veg)" }} />
          <span>
            Demo account pre-filled: <strong>rohithponduru@gmail.com</strong> / <strong>twiggy123</strong> (Bengaluru, Vegetarian, blocks Peanuts).
          </span>
        </div>
      </div>
    </div>
  );
};
