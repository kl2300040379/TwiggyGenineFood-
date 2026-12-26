import React, { useState } from "react";
import { AlertTriangle, ArrowRight, MapPin, ShieldCheck, ShoppingBag, Trash2, X } from "lucide-react";
import { api } from "../api";
import { getDishImage } from "../data/dishImages";
import { getSpiceForLevel } from "../data/spices";
import type { CartView, Order, OrderPreview } from "../types";

export const CartPanel: React.FC<{
  cart: CartView | null;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  onCartChanged: (cart: CartView) => void;
  onProceedToPayment?: () => void;
  onOrderPlaced: (order: Order) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}> = ({ cart, mobileOpen, onCloseMobile, onCartChanged, onProceedToPayment, onOrderPlaced, onNotify }) => {
  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [highValueAck, setHighValueAck] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleQty = async (dishId: string, nextQty: number) => {
    try {
      setPreview(null);
      setHighValueAck(false);
      const res = await api.updateCartItem(dishId, nextQty);
      onCartChanged(res.cart);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not update cart", true);
    }
  };

  const handleClear = async () => {
    setPreview(null);
    setHighValueAck(false);
    const res = await api.clearCart();
    onCartChanged(res.cart);
  };

  const handlePreview = async () => {
    setBusy(true);
    try {
      const p = await api.previewOrder();
      setPreview(p);
      setHighValueAck(false);
      const refreshed = await api.cart();
      onCartChanged(refreshed.cart);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Preview failed", true);
    } finally {
      setBusy(false);
    }
  };

  const handlePlace = async () => {
    if (!preview) return;
    setBusy(true);
    try {
      const res = await api.placeOrder(preview.confirmation_id, highValueAck);
      setPreview(null);
      setHighValueAck(false);
      const empty = await api.cart();
      onCartChanged(empty.cart);
      onOrderPlaced(res.order);
      onNotify(`Order ${res.order.id} placed!`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Order failed", true);
    } finally {
      setBusy(false);
    }
  };

  const items = cart?.items ?? [];
  const needsHv = Boolean(preview?.requires_second_confirmation || cart?.requires_second_confirmation);

  return (
    <aside className={`cart-column ${mobileOpen ? "mobile-open" : ""}`} aria-label="Live cart">
      <div className="cart-header">
        <h3>
          <ShoppingBag size={18} color="var(--accent)" />
          Live Cart
          {cart && cart.item_count > 0 && <span className="pill pill-accent">{cart.item_count}</span>}
        </h3>
        <div style={{ display: "flex", gap: 4 }}>
          {items.length > 0 && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={handleClear} title="Clear cart">
              <Trash2 size={14} /> Clear
            </button>
          )}
          {mobileOpen && (
            <button type="button" className="btn btn-ghost btn-icon" onClick={onCloseMobile} aria-label="Close cart">
              <X size={18} />
            </button>
          )}
        </div>
      </div>

      <div className="cart-body">
        {items.length === 0 ? (
          <div className="cart-empty">
            <ShoppingBag size={36} strokeWidth={1.3} style={{ marginBottom: 10, opacity: 0.45 }} />
            <div><strong>Your cart is empty.</strong></div>
            <p style={{ marginTop: 6 }}>Ask Genie to find a safe dish, or browse menus to add items directly.</p>
          </div>
        ) : (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: "0.94rem" }}>{cart?.restaurant_name}</div>
                <div style={{ fontSize: "0.75rem", color: "var(--ink-subtle)" }}>
                  ETA ~{cart?.eta_minutes} mins · Guardrail-verified
                </div>
              </div>
              <span className="pill pill-veg"><ShieldCheck size={12} /> Safe</span>
            </div>

            {items.map((item) => {
              const spice = getSpiceForLevel(item.spice_level);
              const dishImg = getDishImage(item.name);
              return (
                <div className="cart-item" key={item.dish_id}>
                  <div className="cart-item-row">
                    <div className="cart-item-thumb-wrap">
                      <img src={dishImg} alt={item.name} className="cart-item-thumb" loading="lazy" />
                      <span className="cart-item-price-tag">₹{item.unit_price}</span>
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="cart-item-top">
                        <div style={{ fontWeight: 600, fontSize: "0.84rem", lineHeight: 1.25 }}>{item.name}</div>
                        <div style={{ fontWeight: 700, fontSize: "0.88rem", color: "var(--ink)" }}>₹{item.line_total}</div>
                      </div>
                      <div style={{ display: "flex", gap: 4, flexWrap: "wrap", alignItems: "center", marginTop: 5 }}>
                        <span className={`pill ${item.veg_type === "veg" ? "pill-veg" : item.veg_type === "egg" ? "pill-egg" : "pill-nonveg"}`} style={{ fontSize: "0.66rem", padding: "1px 6px" }}>
                          {item.jain_friendly ? "JAIN" : item.veg_type.toUpperCase()}
                        </span>
                        <span className="dish-spice-pill" style={{ fontSize: "0.66rem", padding: "1px 6px 1px 2px" }} title={spice.name}>
                          <img src={spice.image} alt={spice.name} style={{ width: 14, height: 14, borderRadius: 4, objectFit: "cover" }} />
                          {item.spice_level}/5
                        </span>
                      </div>
                      <div className="cart-item-bottom" style={{ marginTop: 6 }}>
                        <span style={{ fontSize: "0.72rem", color: "var(--ink-subtle)" }}>₹{item.unit_price} × {item.quantity}</span>
                        <div className="qty-control">
                          <button type="button" onClick={() => handleQty(item.dish_id, item.quantity - 1)} aria-label="Decrease quantity">−</button>
                          <span>{item.quantity}</span>
                          <button type="button" onClick={() => handleQty(item.dish_id, item.quantity + 1)} aria-label="Increase quantity">+</button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </>
        )}
      </div>

      {items.length > 0 && cart && (
        <div className="cart-footer">
          <div className="address-box">
            <MapPin size={14} style={{ flexShrink: 0, marginTop: 2, color: "var(--accent)" }} />
            <span><strong>Profile address:</strong> {cart.delivery_address}</span>
          </div>

          <div style={{ fontSize: "0.82rem" }}>
            <div className="inline-card-row"><span>Subtotal</span><span>₹{cart.subtotal}</span></div>
            <div className="inline-card-row"><span>GST (5%)</span><span>₹{cart.gst}</span></div>
            <div className="inline-card-row"><span>Delivery fee</span><span>{cart.delivery_fee === 0 ? "FREE" : `₹${cart.delivery_fee}`}</span></div>
            <div className="inline-card-row inline-card-total"><span>Total</span><span>₹{cart.total}</span></div>
          </div>

          {cart.requires_second_confirmation && (
            <div className="warning-box">
              <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>Order is above <strong>₹2,000</strong>. Extra confirmation is required before placing.</span>
            </div>
          )}

          {onProceedToPayment && (
            <button type="button" className="btn btn-primary" onClick={onProceedToPayment} disabled={busy}>
              Proceed to Payment · ₹{cart.total} <ArrowRight size={15} />
            </button>
          )}

          {!onProceedToPayment && (!preview ? (
            <button type="button" className="btn btn-primary" onClick={handlePreview} disabled={busy}>
              {busy ? "Validating..." : "Preview order (lock ID)"}
            </button>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ fontSize: "0.73rem", fontFamily: "var(--font-mono)", color: "var(--ink-muted)", background: "var(--surface)", padding: "6px 8px", borderRadius: 6, border: "1px solid var(--border)" }}>
                confirmation_id: {preview.confirmation_id.slice(0, 18)}…
              </div>
              {needsHv && (
                <label style={{ display: "flex", gap: 8, fontSize: "0.78rem", alignItems: "flex-start", cursor: "pointer" }}>
                  <input type="checkbox" checked={highValueAck} onChange={(e) => setHighValueAck(e.target.checked)} />
                  <span>I explicitly confirm placing this high-value order of <strong>₹{preview.total}</strong>.</span>
                </label>
              )}
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ flex: 1 }}
                  onClick={handlePlace}
                  disabled={busy || (needsHv && !highValueAck)}
                >
                  {busy ? "Placing..." : `Confirm & place ₹${preview.total}`}
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPreview(null)}>
                  Cancel
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </aside>
  );
};
