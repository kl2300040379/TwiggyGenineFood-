import React from "react";
import { ArrowRight, Clock, MapPin, MessageSquare, ShieldCheck, Sparkles, Store, UtensilsCrossed } from "lucide-react";
import type { User } from "../types";

export const WelcomeReadyScreen: React.FC<{
  user: User;
  onStartBiryanis: () => void;
  onExploreMenus: () => void;
  onOpenChat: () => void;
}> = ({ user, onStartBiryanis, onExploreMenus, onOpenChat }) => {
  const firstName = user.name.split(" ")[0] || "there";
  const heroPhoto =
    user.diet === "jain"
      ? "/biryanis/jain-subz-biryani.jpg"
      : user.diet === "veg"
        ? "/biryanis/lucknowi-veg-dum.jpg"
        : "/biryanis/hyderabadi-chicken.jpg";

  return (
    <div className="ready-screen" role="region" aria-label="Your food is ready within minutes">
      <div className="ready-card">
        <div className="ready-copy">
          <div className="ready-badges">
            <span className="pill pill-accent">
              <Sparkles size={12} /> Twiggy Genie
            </span>
            <span className="pill pill-veg">
              <Clock size={12} /> Ready in 15–25 mins
            </span>
            <span className="pill pill-neutral">
              <MapPin size={12} /> {user.city}
            </span>
          </div>

          <h1 className="ready-title">Your food is ready within minutes</h1>
          <p className="ready-sub">
            Welcome, <strong>{firstName}</strong>! Fresh regional biryanis, crispy dosas, street food, and authentic Indian spices are cooking right now in <strong>{user.city}</strong>.
          </p>

          <div className="ready-highlights">
            <div className="ready-highlight">
              <Clock size={16} color="var(--accent)" />
              <span><strong>Fast ETA</strong> · Prep + live distance</span>
            </div>
            <div className="ready-highlight">
              <ShieldCheck size={16} color="var(--veg)" />
              <span>
                <strong>{user.diet.toUpperCase()} safe</strong>
                {user.allergens.length > 0 ? ` · No ${user.allergens.join(", ")}` : " · Allergen-guarded"}
              </span>
            </div>
          </div>

          <div className="ready-actions">
            <button type="button" className="btn btn-primary" onClick={onStartBiryanis}>
              <UtensilsCrossed size={16} /> Order Biryanis <ArrowRight size={15} />
            </button>
            <button type="button" className="btn btn-secondary" onClick={onExploreMenus}>
              <Store size={15} /> Explore Menus
            </button>
            <button type="button" className="btn btn-ghost" onClick={onOpenChat}>
              <MessageSquare size={15} /> Ask Genie
            </button>
          </div>
        </div>

        <div className="ready-visual">
          <div className="ready-photo-main-wrap">
            <img
              src={heroPhoto}
              alt="Fresh steaming Indian biryani ready within minutes"
              className="ready-photo-main"
            />
            <div className="ready-eta-overlay">
              <Clock size={14} color="var(--accent)" />
              <div>
                <div className="ready-eta-title">Ready in 15–25 min</div>
                <div className="ready-eta-sub">Hot &amp; fresh from nearby kitchens</div>
              </div>
            </div>
          </div>

          <div className="ready-photo-row">
            <div className="ready-photo-small-wrap">
              <img src="/dishes/south-indian-dosa.jpg" alt="Crispy Mysore Masala Dosa" className="ready-photo-small" />
              <span className="ready-photo-caption">South Indian · 18m</span>
            </div>
            <div className="ready-photo-small-wrap">
              <img src="/dishes/street-food-chaat.jpg" alt="Fresh street food chaat platter" className="ready-photo-small" />
              <span className="ready-photo-caption">Street Food · 16m</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
