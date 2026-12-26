import React, { useState } from "react";
import { ArrowRight, Clock, MapPin, MessageSquare, Plus, ShieldAlert, ShoppingBag, Star } from "lucide-react";
import { api } from "../api";
import { BIRYANI_VARIETIES, isBiryaniAllowedForProfile } from "../data/biryanis";
import { getDishImage } from "../data/dishImages";
import { getSpiceForLevel } from "../data/spices";
import type { CartView, User } from "../types";

type DietFilter = "all" | "veg" | "jain" | "egg" | "nonveg";

export const BiryanisPanel: React.FC<{
  user: User;
  cart: CartView | null;
  onCartChanged: (cart: CartView) => void;
  onProceedToPayment: () => void;
  onAskGenie: (prompt: string) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}> = ({ user, cart, onCartChanged, onProceedToPayment, onAskGenie, onNotify }) => {
  const [filter, setFilter] = useState<DietFilter>("all");
  const [addingId, setAddingId] = useState<string | null>(null);

  const visible = BIRYANI_VARIETIES.filter((b) => {
    if (filter === "all") return true;
    if (filter === "jain") return b.jainFriendly;
    if (filter === "veg") return b.vegType === "veg";
    if (filter === "egg") return b.vegType === "egg";
    return b.vegType === "nonveg";
  });

  const handleAdd = async (slug: string, name: string, dishId: string) => {
    setAddingId(slug);
    try {
      const res = await api.addToCart(dishId, 1, false);
      onCartChanged(res.cart);
      onNotify(`Added ${name} (${dishId}) — ready to proceed to payment!`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not add biryani";
      if (msg.includes("replace_cart")) {
        if (window.confirm(`${msg}\n\nClear cart and switch to Royal Biryani House (${user.city})?`)) {
          const res = await api.addToCart(dishId, 1, true);
          onCartChanged(res.cart);
          onNotify(`Switched cart and added ${name}.`);
        }
      } else {
        onNotify(msg, true);
      }
    } finally {
      setAddingId(null);
    }
  };

  const hasItems = Boolean(cart && cart.items.length > 0);

  return (
    <div className="page-scroll">
      <div style={{ marginBottom: 16 }}>
        <h2 style={{ fontFamily: "var(--font-display)", margin: "0 0 4px", fontSize: "1.5rem" }}>
          Royal Biryani Collection
        </h2>
        <p style={{ fontSize: "0.86rem", color: "var(--ink-muted)", margin: 0 }}>
          6 regional dum biryanis freshly cooked at <strong>Royal Biryani House ({user.city})</strong>. Select one or more biryanis, then proceed straight to payment.
        </p>
      </div>

      {hasItems && cart && (
        <div className="biryani-checkout-bar" role="region" aria-label="Checkout selected biryanis">
          <div className="biryani-checkout-left">
            <div className="biryani-thumb-stack">
              {cart.items.slice(0, 3).map((item) => (
                <img
                  key={item.dish_id}
                  src={getDishImage(item.name)}
                  alt={item.name}
                  className="biryani-stack-img"
                />
              ))}
            </div>
            <div>
              <div style={{ fontWeight: 700, fontSize: "0.88rem" }}>
                <ShoppingBag size={13} style={{ verticalAlign: -2, marginRight: 4, color: "var(--accent)" }} />
                {cart.item_count} item{cart.item_count === 1 ? "" : "s"} selected · ₹{cart.total}
              </div>
              <div style={{ fontSize: "0.75rem", color: "var(--ink-subtle)" }}>
                {cart.restaurant_name} · incl. GST &amp; delivery
              </div>
            </div>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={onProceedToPayment}>
            Proceed to Payment <ArrowRight size={14} />
          </button>
        </div>
      )}

      <div className="spice-scale-bar" role="group" aria-label="Filter biryanis by diet">
        {(
          [
            ["all", "All (6)"],
            ["veg", "Veg"],
            ["jain", "Jain"],
            ["egg", "Eggetarian"],
            ["nonveg", "Non-veg"],
          ] as Array<[DietFilter, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={`toggle-chip ${filter === key ? "selected" : ""}`}
            onClick={() => setFilter(key)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="spice-grid">
        {visible.map((b) => {
          const spice = getSpiceForLevel(b.spiceLevel);
          const dishId = b.dishIdByCity[user.city] ?? b.dishIdByCity.Bengaluru;
          const restId = b.restaurantIdByCity[user.city] ?? b.restaurantIdByCity.Bengaluru;
          const check = isBiryaniAllowedForProfile(b, user.diet, user.allergens);
          const badgeClass =
            b.vegType === "veg" ? "pill-veg" : b.vegType === "egg" ? "pill-egg" : "pill-nonveg";

          return (
            <article key={b.slug} className={`spice-card ${!check.allowed ? "biryani-blocked" : ""}`}>
              <div className="spice-image-wrap">
                <img src={b.image} alt={b.name} className="spice-image" loading="lazy" />
                <span className="spice-heat-badge">
                  <Star size={12} /> {b.rating} · ₹{b.price}
                </span>
                <span className="biryani-style-badge">{b.styleTag}</span>
              </div>

              <div className="spice-card-body">
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginBottom: 4 }}>
                    <span className={`pill ${badgeClass}`} style={{ fontSize: "0.68rem", padding: "1px 7px" }}>
                      {b.jainFriendly ? "JAIN" : b.vegType.toUpperCase()}
                    </span>
                    <span className="dish-spice-pill" style={{ fontSize: "0.68rem", padding: "1px 7px 1px 2px" }} title={spice.name}>
                      <img src={spice.image} alt={spice.name} style={{ width: 16, height: 16, borderRadius: 4, objectFit: "cover" }} />
                      {spice.hindiName} · {b.spiceLevel}/5
                    </span>
                  </div>
                  <h3 className="spice-title">{b.name}</h3>
                  <div className="spice-subtitle">
                    <MapPin size={11} style={{ verticalAlign: -1 }} /> {b.region} ·{" "}
                    <Clock size={11} style={{ verticalAlign: -1 }} /> ~{b.prepMinutes + 8} min ·{" "}
                    <span style={{ fontFamily: "var(--font-mono)" }}>{dishId}</span>
                  </div>
                </div>

                <p className="spice-desc">{b.description}</p>

                {b.allergens.length > 0 && (
                  <div style={{ fontSize: "0.73rem", color: "var(--ink-subtle)" }}>
                    <strong>Allergens:</strong> {b.allergens.join(", ")}
                  </div>
                )}

                {!check.allowed && check.reason && (
                  <div className="biryani-guard-note">
                    <ShieldAlert size={13} style={{ flexShrink: 0 }} />
                    <span>{check.reason}</span>
                  </div>
                )}

                <div className="spice-actions">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    style={{ flex: 1 }}
                    disabled={!check.allowed || addingId === b.slug}
                    onClick={() => handleAdd(b.slug, b.name, dishId)}
                  >
                    <Plus size={14} /> {addingId === b.slug ? "Adding..." : `Add ₹${b.price}`}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => onAskGenie(`order ${b.name} from ${restId}`)}
                    title="Order via Genie chat"
                  >
                    <MessageSquare size={13} /> Genie
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
};
