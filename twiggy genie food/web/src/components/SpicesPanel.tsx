import React, { useState } from "react";
import { Flame, MapPin, MessageSquare, ShieldCheck, Store } from "lucide-react";
import { SPICES, type SpiceInfo } from "../data/spices";
import type { User } from "../types";

export const SpicesPanel: React.FC<{
  user: User;
  onAskGenie: (prompt: string) => void;
  onFilterMenusBySpice: (minSpice: number, maxSpice: number) => void;
}> = ({ user, onAskGenie, onFilterMenusBySpice }) => {
  const [selectedLevel, setSelectedLevel] = useState<number | null>(null);

  const visibleSpices: SpiceInfo[] =
    selectedLevel === null
      ? SPICES
      : SPICES.filter((s) => selectedLevel >= s.levelMin && selectedLevel <= s.levelMax);

  return (
    <div className="page-scroll">
      <div style={{ marginBottom: 16 }}>
        <h2 style={{ fontFamily: "var(--font-display)", margin: "0 0 4px", fontSize: "1.5rem" }}>
          Indian Spice Guide
        </h2>
        <p style={{ fontSize: "0.86rem", color: "var(--ink-muted)", margin: 0 }}>
          Explore the spices behind Twiggy's <strong>0–5 heat scale</strong>. Click any spice to ask Genie or filter open menus in{" "}
          <strong>{user.city}</strong> while keeping your <strong>{user.diet}</strong> &amp; allergen guardrails locked.
        </p>
      </div>

      {/* Heat scale selector bar */}
      <div className="spice-scale-bar" role="group" aria-label="Filter by spice level">
        <button
          type="button"
          className={`toggle-chip ${selectedLevel === null ? "selected" : ""}`}
          onClick={() => setSelectedLevel(null)}
        >
          All heat levels
        </button>
        {SPICES.map((s) => (
          <button
            key={s.id}
            type="button"
            className={`toggle-chip ${selectedLevel === s.levelMin ? "selected" : ""}`}
            onClick={() => setSelectedLevel(s.levelMin)}
            style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
          >
            <img src={s.image} alt="" className="spice-chip-thumb" />
            {s.levelMin}/5
          </button>
        ))}
      </div>

      {/* Spice grid */}
      <div className="spice-grid">
        {visibleSpices.map((spice) => (
          <article key={spice.id} className="spice-card">
            <div className="spice-image-wrap">
              <img src={spice.image} alt={`${spice.name} (${spice.hindiName})`} className="spice-image" loading="lazy" />
              <span className="spice-heat-badge">
                <Flame size={12} /> {spice.heatLabel}
              </span>
            </div>

            <div className="spice-card-body">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                <div>
                  <h3 className="spice-title">{spice.name}</h3>
                  <div className="spice-subtitle">
                    {spice.hindiName} · <MapPin size={11} style={{ verticalAlign: -1 }} /> {spice.origin}
                  </div>
                </div>
                {spice.jainFriendly && (
                  <span className="pill pill-veg" style={{ fontSize: "0.68rem", padding: "2px 7px" }}>
                    <ShieldCheck size={11} /> Jain
                  </span>
                )}
              </div>

              <p className="spice-desc">{spice.description}</p>

              <div className="spice-heat-dots" aria-label={`Heat level ${spice.levelMin} out of 5`}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <span
                    key={n}
                    className={`spice-dot ${n <= spice.levelMin ? "filled" : ""}`}
                  />
                ))}
                <span style={{ fontSize: "0.72rem", color: "var(--ink-subtle)", marginLeft: 4 }}>
                  {spice.levelMin === 0 ? "No heat" : `Heat ${spice.levelMin}/5`}
                </span>
              </div>

              <div className="spice-notes">
                {spice.flavorNotes.map((note) => (
                  <span key={note} className="pill pill-neutral" style={{ fontSize: "0.7rem", padding: "2px 8px" }}>
                    {note}
                  </span>
                ))}
              </div>

              <div style={{ fontSize: "0.75rem", color: "var(--ink-subtle)" }}>
                <strong>Popular with:</strong> {spice.pairsWith.join(", ")}
              </div>

              <div className="spice-actions">
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  style={{ flex: 1 }}
                  onClick={() => onAskGenie(spice.prompt)}
                >
                  <MessageSquare size={13} /> Ask Genie
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => onFilterMenusBySpice(spice.levelMin, spice.levelMax)}
                >
                  <Store size={13} /> Menus
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
};
