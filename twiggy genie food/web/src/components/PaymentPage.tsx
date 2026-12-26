import React, { useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Banknote,
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  Lock,
  MapPin,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { api } from "../api";
import { getDishImage } from "../data/dishImages";
import { getSpiceForLevel } from "../data/spices";
import type { CartView, Order, OrderPreview, User } from "../types";

type PaymentMethod = "upi" | "card" | "netbanking" | "cod";

const UPI_APPS = ["GPay", "PhonePe", "Paytm", "BHIM"];
const BANKS = ["HDFC Bank", "ICICI Bank", "State Bank of India", "Axis Bank", "Kotak Mahindra Bank"];

function formatCardNumber(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, 16).replace(/(\d{4})(?=\d)/g, "$1 ");
}

function formatExpiry(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

export const PaymentPage: React.FC<{
  user: User;
  preview: OrderPreview;
  fromLabel?: string;
  onBack: () => void;
  onCartChanged: (cart: CartView) => void;
  onOrderPlaced: (order: Order) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}> = ({ user, preview, fromLabel = "Back to Biryanis", onBack, onCartChanged, onOrderPlaced, onNotify }) => {
  const [method, setMethod] = useState<PaymentMethod>("upi");
  const [upiApp, setUpiApp] = useState("GPay");
  const [upiId, setUpiId] = useState(
    `${(user.email.split("@")[0] || "rohith").replace(/[^a-z0-9._-]/gi, "")}@okaxis`
  );
  const [cardName, setCardName] = useState(user.name || "");
  const [cardNumber, setCardNumber] = useState("");
  const [cardExpiry, setCardExpiry] = useState("");
  const [cardCvv, setCardCvv] = useState("");
  const [bank, setBank] = useState(BANKS[0]);
  const [highValueAck, setHighValueAck] = useState(false);
  const [paying, setPaying] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [completedOrder, setCompletedOrder] = useState<Order | null>(null);
  const [paidMethodLabel, setPaidMethodLabel] = useState<string>("");

  const needsHv = Boolean(preview.requires_second_confirmation || preview.requires_high_value_confirm || preview.total > 2000);
  const deliveryAddr = preview.delivery_address ?? preview.address ?? user.address;
  const items = preview.items ?? [];

  const validatePayment = (): string | null => {
    if (method === "upi") {
      const trimmed = upiId.trim();
      if (!trimmed || !trimmed.includes("@") || trimmed.length < 5) {
        return "Please enter a valid UPI ID (for example: name@okaxis).";
      }
    } else if (method === "card") {
      const digits = cardNumber.replace(/\D/g, "");
      if (cardName.trim().length < 2) return "Please enter the cardholder name.";
      if (digits.length < 12) return "Please enter a demo card number (12–16 digits).";
      if (!/^\d{2}\/\d{2}$/.test(cardExpiry)) return "Please enter expiry as MM/YY.";
      if (cardCvv.replace(/\D/g, "").length < 3) return "Please enter a 3 or 4 digit demo CVV.";
    }
    if (needsHv && !highValueAck) {
      return `Please tick the confirmation box for orders above ₹2,000 (₹${preview.total}).`;
    }
    return null;
  };

  const getMethodSummary = (): string => {
    if (method === "upi") return `UPI (${upiApp} · ${upiId.trim()})`;
    if (method === "card") {
      const last4 = cardNumber.replace(/\D/g, "").slice(-4) || "0000";
      return `Card ending in ••${last4}`;
    }
    if (method === "netbanking") return `Net Banking (${bank})`;
    return "Cash on Delivery";
  };

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const err = validatePayment();
    if (err) {
      setFormError(err);
      return;
    }

    setPaying(true);
    try {
      // Simulated payment step: never stores or transmits raw card/CVV fields to any server
      await new Promise((resolve) => setTimeout(resolve, 650));
      const res = await api.placeOrder(preview.confirmation_id, needsHv ? highValueAck : false);
      const refreshedCart = await api.cart();
      onCartChanged(refreshedCart.cart);
      setPaidMethodLabel(getMethodSummary());
      setCompletedOrder(res.order);
      onNotify(`Payment successful · Order ${res.order.id} placed!`);
    } catch (apiErr) {
      const msg = apiErr instanceof Error ? apiErr.message : "Payment could not be completed.";
      setFormError(msg);
      onNotify(msg, true);
    } finally {
      setPaying(false);
    }
  };

  if (completedOrder) {
    return (
      <div className="page-scroll payment-page">
        <div className="payment-success-card">
          <div className="payment-success-icon">
            <CheckCircle2 size={42} color="var(--veg)" />
          </div>
          <h2>Payment Confirmed</h2>
          <p className="payment-muted">
            Your simulated payment succeeded and order <strong>{completedOrder.id}</strong> is now being prepared at{" "}
            <strong>{completedOrder.restaurant_name}</strong>.
          </p>

          <div className="payment-receipt">
            <div className="inline-card-row"><span>Order ID</span><strong style={{ fontFamily: "var(--font-mono)" }}>{completedOrder.id}</strong></div>
            <div className="inline-card-row"><span>Payment method</span><strong>{paidMethodLabel}</strong></div>
            <div className="inline-card-row"><span>Amount paid</span><strong>₹{completedOrder.total}</strong></div>
            <div className="inline-card-row"><span>Estimated arrival</span><strong>~{completedOrder.eta_minutes} mins</strong></div>
            <div className="inline-card-row"><span>Delivering to</span><span style={{ textAlign: "right", maxWidth: "65%" }}>{completedOrder.address}</span></div>
          </div>

          <div className="payment-success-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onOrderPlaced(completedOrder)}
            >
              Track live order status
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onBack}
            >
              {fromLabel}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="page-scroll payment-page">
      <div className="payment-topbar">
        <button type="button" className="btn btn-secondary btn-sm" onClick={onBack} disabled={paying}>
          <ArrowLeft size={14} /> {fromLabel}
        </button>
        <div className="payment-secure-tag">
          <Lock size={13} color="var(--veg)" />
          <span>Demo checkout · Simulated payment (no real charge)</span>
        </div>
      </div>

      <div className="payment-header">
        <h2>Payment &amp; Checkout</h2>
        <p className="payment-muted">
          Locked preview for <strong>{preview.restaurant_name ?? preview.restaurant_id}</strong> · ETA{" "}
          <Clock size={12} style={{ verticalAlign: -1 }} /> ~{preview.eta_minutes} mins ·{" "}
          <code>{preview.confirmation_id.slice(0, 16)}…</code>
        </p>
      </div>

      <form className="payment-grid" onSubmit={handlePay}>
        {/* Left column: Address + Payment Methods */}
        <div className="payment-left">
          <section className="payment-card">
            <div className="payment-card-head">
              <MapPin size={16} color="var(--accent)" />
              <h3>Delivery Address</h3>
              <span className="pill pill-veg" style={{ marginLeft: "auto" }}>
                <ShieldCheck size={12} /> Profile-locked
              </span>
            </div>
            <div style={{ fontSize: "0.88rem", fontWeight: 600 }}>{user.name}</div>
            <div style={{ fontSize: "0.84rem", color: "var(--ink-muted)", marginTop: 2 }}>{deliveryAddr}</div>
            <div style={{ fontSize: "0.73rem", color: "var(--ink-subtle)", marginTop: 6 }}>
              Locked to your authenticated account so restaurant text cannot hijack delivery addresses.
            </div>
          </section>

          <section className="payment-card">
            <div className="payment-card-head">
              <CreditCard size={16} color="var(--accent)" />
              <h3>Select Payment Method</h3>
            </div>

            <div className="pay-method-list" role="radiogroup" aria-label="Payment methods">
              {/* UPI */}
              <div className={`pay-option ${method === "upi" ? "selected" : ""}`} onClick={() => setMethod("upi")}>
                <div className="pay-option-head">
                  <input type="radio" name="pay-method" checked={method === "upi"} onChange={() => setMethod("upi")} />
                  <Smartphone size={17} color={method === "upi" ? "var(--accent)" : "var(--ink-muted)"} />
                  <div>
                    <div className="pay-option-title">UPI</div>
                    <div className="pay-option-sub">Pay instantly with GPay, PhonePe, Paytm, or any UPI ID</div>
                  </div>
                </div>
                {method === "upi" && (
                  <div className="pay-option-body" onClick={(e) => e.stopPropagation()}>
                    <div className="chip-grid" style={{ marginBottom: 10 }}>
                      {UPI_APPS.map((app) => (
                        <button
                          key={app}
                          type="button"
                          className={`toggle-chip ${upiApp === app ? "selected" : ""}`}
                          onClick={() => setUpiApp(app)}
                        >
                          {app}
                        </button>
                      ))}
                    </div>
                    <div className="form-field" style={{ marginBottom: 0 }}>
                      <label htmlFor="pay-upi-id">UPI ID</label>
                      <input
                        id="pay-upi-id"
                        className="input"
                        value={upiId}
                        onChange={(e) => setUpiId(e.target.value)}
                        placeholder="rohith@okaxis"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Card */}
              <div className={`pay-option ${method === "card" ? "selected" : ""}`} onClick={() => setMethod("card")}>
                <div className="pay-option-head">
                  <input type="radio" name="pay-method" checked={method === "card"} onChange={() => setMethod("card")} />
                  <CreditCard size={17} color={method === "card" ? "var(--accent)" : "var(--ink-muted)"} />
                  <div>
                    <div className="pay-option-title">Credit / Debit Card</div>
                    <div className="pay-option-sub">Visa, Mastercard, RuPay (demo fields, never stored or charged)</div>
                  </div>
                </div>
                {method === "card" && (
                  <div className="pay-option-body" onClick={(e) => e.stopPropagation()}>
                    <div className="form-field">
                      <label htmlFor="pay-card-name">Cardholder name</label>
                      <input
                        id="pay-card-name"
                        className="input"
                        value={cardName}
                        onChange={(e) => setCardName(e.target.value)}
                        placeholder="Name on card"
                        autoComplete="off"
                      />
                    </div>
                    <div className="form-field">
                      <label htmlFor="pay-card-num">Demo card number</label>
                      <input
                        id="pay-card-num"
                        className="input"
                        value={cardNumber}
                        onChange={(e) => setCardNumber(formatCardNumber(e.target.value))}
                        placeholder="4242 4242 4242 4242"
                        inputMode="numeric"
                        autoComplete="off"
                      />
                    </div>
                    <div className="pay-card-row">
                      <div className="form-field" style={{ marginBottom: 0 }}>
                        <label htmlFor="pay-card-exp">Expiry (MM/YY)</label>
                        <input
                          id="pay-card-exp"
                          className="input"
                          value={cardExpiry}
                          onChange={(e) => setCardExpiry(formatExpiry(e.target.value))}
                          placeholder="08/29"
                          inputMode="numeric"
                          autoComplete="off"
                        />
                      </div>
                      <div className="form-field" style={{ marginBottom: 0 }}>
                        <label htmlFor="pay-card-cvv">CVV</label>
                        <input
                          id="pay-card-cvv"
                          type="password"
                          className="input"
                          value={cardCvv}
                          onChange={(e) => setCardCvv(e.target.value.replace(/\D/g, "").slice(0, 4))}
                          placeholder="123"
                          inputMode="numeric"
                          autoComplete="off"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Net Banking */}
              <div className={`pay-option ${method === "netbanking" ? "selected" : ""}`} onClick={() => setMethod("netbanking")}>
                <div className="pay-option-head">
                  <input type="radio" name="pay-method" checked={method === "netbanking"} onChange={() => setMethod("netbanking")} />
                  <Building2 size={17} color={method === "netbanking" ? "var(--accent)" : "var(--ink-muted)"} />
                  <div>
                    <div className="pay-option-title">Net Banking</div>
                    <div className="pay-option-sub">Major Indian banks</div>
                  </div>
                </div>
                {method === "netbanking" && (
                  <div className="pay-option-body" onClick={(e) => e.stopPropagation()}>
                    <select className="select" style={{ width: "100%" }} value={bank} onChange={(e) => setBank(e.target.value)}>
                      {BANKS.map((b) => <option key={b} value={b}>{b}</option>)}
                    </select>
                  </div>
                )}
              </div>

              {/* Cash on Delivery */}
              <div className={`pay-option ${method === "cod" ? "selected" : ""}`} onClick={() => setMethod("cod")}>
                <div className="pay-option-head">
                  <input type="radio" name="pay-method" checked={method === "cod"} onChange={() => setMethod("cod")} />
                  <Banknote size={17} color={method === "cod" ? "var(--accent)" : "var(--ink-muted)"} />
                  <div>
                    <div className="pay-option-title">Cash on Delivery (COD)</div>
                    <div className="pay-option-sub">Pay with cash or UPI scanner when your order arrives</div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {needsHv && (
            <div className="warning-box" style={{ padding: 12 }}>
              <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <label style={{ display: "flex", gap: 8, alignItems: "flex-start", cursor: "pointer", fontSize: "0.83rem" }}>
                <input
                  type="checkbox"
                  checked={highValueAck}
                  onChange={(e) => setHighValueAck(e.target.checked)}
                  style={{ marginTop: 3 }}
                />
                <span>
                  This order totals <strong>₹{preview.total}</strong> (above our ₹2,000 safety threshold). I explicitly confirm placing this high-value order.
                </span>
              </label>
            </div>
          )}

          {formError && (
            <div className="biryani-guard-note" style={{ padding: "10px 12px", fontSize: "0.82rem" }}>
              <AlertTriangle size={15} style={{ flexShrink: 0 }} />
              <span>{formError}</span>
            </div>
          )}
        </div>

        {/* Right column: Order Summary with Dish Images & Prices */}
        <aside className="payment-card payment-summary">
          <div className="payment-card-head">
            <h3>Order Summary</h3>
            <span className="pill pill-accent" style={{ marginLeft: "auto" }}>
              {items.reduce((s, i) => s + i.quantity, 0)} item{items.reduce((s, i) => s + i.quantity, 0) === 1 ? "" : "s"}
            </span>
          </div>

          <div className="payment-items">
            {items.map((item) => {
              const spice = getSpiceForLevel(item.spice_level);
              const img = getDishImage(item.name);
              return (
                <div key={item.dish_id} className="payment-item">
                  <div className="cart-item-thumb-wrap" style={{ width: 54, height: 54 }}>
                    <img src={img} alt={item.name} className="cart-item-thumb" />
                    <span className="cart-item-price-tag">₹{item.unit_price}</span>
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: "0.84rem", lineHeight: 1.25 }}>{item.name}</div>
                    <div style={{ display: "flex", gap: 5, alignItems: "center", flexWrap: "wrap", marginTop: 4 }}>
                      <span className={`pill ${item.veg_type === "veg" ? "pill-veg" : item.veg_type === "egg" ? "pill-egg" : "pill-nonveg"}`} style={{ fontSize: "0.65rem", padding: "1px 5px" }}>
                        {item.jain_friendly ? "JAIN" : item.veg_type.toUpperCase()}
                      </span>
                      <span className="dish-spice-pill" style={{ fontSize: "0.65rem", padding: "1px 6px 1px 2px" }}>
                        <img src={spice.image} alt="" style={{ width: 13, height: 13, borderRadius: 4, objectFit: "cover" }} />
                        {item.spice_level}/5
                      </span>
                      <span style={{ fontSize: "0.72rem", color: "var(--ink-subtle)" }}>Qty {item.quantity}</span>
                    </div>
                  </div>
                  <div style={{ fontWeight: 700, fontSize: "0.86rem", flexShrink: 0 }}>₹{item.line_total}</div>
                </div>
              );
            })}
          </div>

          <div className="payment-bill">
            <div className="inline-card-row"><span>Item Subtotal</span><span>₹{preview.subtotal}</span></div>
            <div className="inline-card-row"><span>GST (5%)</span><span>₹{preview.gst}</span></div>
            <div className="inline-card-row">
              <span>Delivery Fee</span>
              <span>{preview.delivery_fee === 0 ? "FREE" : `₹${preview.delivery_fee}`}</span>
            </div>
            <div className="inline-card-row inline-card-total">
              <span>To Pay</span>
              <span>₹{preview.total}</span>
            </div>
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: "100%", padding: "11px 16px", fontSize: "0.92rem" }}
            disabled={paying || (needsHv && !highValueAck)}
          >
            <Lock size={15} />
            {paying
              ? "Processing demo payment..."
              : method === "cod"
                ? `Place COD Order · ₹${preview.total}`
                : `Pay ₹${preview.total} securely`}
          </button>

          <div style={{ fontSize: "0.72rem", color: "var(--ink-subtle)", textAlign: "center", lineHeight: 1.4 }}>
            Protected by single-use <code style={{ fontFamily: "var(--font-mono)" }}>confirmation_id</code> and backend diet/allergen checks.
          </div>
        </aside>
      </form>
    </div>
  );
};
