import React, { useState } from "react";
import { Check, Copy, LogOut, X } from "lucide-react";
import { api, getToken } from "../api";
import type { Diet, User } from "../types";

const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Pune", "Chennai"];
const ALLERGENS = ["peanut", "tree_nut", "dairy", "gluten", "soy", "egg", "shellfish"];

export const ProfileModal: React.FC<{
  user: User;
  onClose: () => void;
  onUpdated: (user: User) => void;
  onLogout: () => void;
}> = ({ user, onClose, onUpdated, onLogout }) => {
  const [name, setName] = useState(user.name);
  const [city, setCity] = useState(user.city);
  const [address, setAddress] = useState(user.address);
  const [diet, setDiet] = useState<Diet>(user.diet);
  const [allergens, setAllergens] = useState<string[]>(user.allergens);
  const [budget, setBudget] = useState(user.default_budget);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  const token = getToken() ?? "";
  const mcpUrl = `${window.location.origin}/mcp`;
  const mcpConfig = JSON.stringify(
    {
      mcpServers: {
        twiggy: {
          url: mcpUrl,
          headers: { Authorization: `Bearer ${token}` },
        },
      },
    },
    null,
    2
  );

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.updateProfile({ name, city, address, diet, allergens, default_budget: budget });
      onUpdated(res.user);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const copyConfig = async () => {
    await navigator.clipboard.writeText(mcpConfig);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <h2>Profile & MCP Config</h2>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSave}>
          <div className="form-field">
            <label>Name</label>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div className="form-field">
              <label>City</label>
              <select className="select" value={city} onChange={(e) => setCity(e.target.value)}>
                {CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div className="form-field">
              <label>Diet (enforced in code)</label>
              <select className="select" value={diet} onChange={(e) => setDiet(e.target.value as Diet)}>
                <option value="veg">Vegetarian</option>
                <option value="jain">Jain</option>
                <option value="eggetarian">Eggetarian</option>
                <option value="nonveg">Non-veg</option>
              </select>
            </div>
          </div>
          <div className="form-field">
            <label>Delivery address (locked from prompt injection)</label>
            <input className="input" value={address} onChange={(e) => setAddress(e.target.value)} required />
          </div>
          <div className="form-field">
            <label>Default budget (₹)</label>
            <input className="input" type="number" min={100} value={budget} onChange={(e) => setBudget(Number(e.target.value))} />
          </div>
          <div className="form-field">
            <label>Allergens strictly blocked</label>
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

          <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
            <button type="submit" className="btn btn-primary" style={{ flex: 1 }} disabled={saving}>
              {saving ? "Saving..." : "Save profile"}
            </button>
            <button type="button" className="btn btn-danger" onClick={onLogout}>
              <LogOut size={15} /> Sign out
            </button>
          </div>
        </form>

        <hr style={{ border: "none", borderTop: "1px solid var(--border)", margin: "20px 0 14px" }} />

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
          <strong style={{ fontSize: "0.84rem" }}>Connect Claude Desktop / Cursor / MCP Inspector</strong>
          <button type="button" className="btn btn-secondary btn-sm" onClick={copyConfig}>
            {copied ? <><Check size={14} /> Copied</> : <><Copy size={14} /> Copy JSON</>}
          </button>
        </div>
        <div className="code-box">{mcpConfig}</div>
      </div>
    </div>
  );
};
