import React, { useEffect, useState } from "react";
import { Check, Copy, Plus, Users, X } from "lucide-react";
import { api } from "../api";
import type { CartView, GroupOrder } from "../types";

export const GroupOrderModal: React.FC<{
  restaurantId: string;
  restaurantName: string;
  onClose: () => void;
  onCartChanged: (cart: CartView) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}> = ({ restaurantId, restaurantName, onClose, onCartChanged, onNotify }) => {
  const [title, setTitle] = useState(`Group order · ${restaurantName}`);
  const [group, setGroup] = useState<GroupOrder | null>(null);
  const [copied, setCopied] = useState(false);

  const create = async () => {
    try {
      const res = await api.createGroupOrder(restaurantId, title);
      setGroup(res.group);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed to create group order", true);
    }
  };

  const refresh = async () => {
    if (!group) return;
    const res = await api.getGroupOrder(group.code);
    setGroup(res.group);
  };

  const loadIntoCart = async () => {
    if (!group) return;
    try {
      const res = await api.loadGroupOrderToCart(group.code);
      onCartChanged(res.cart);
      const skippedMsg = res.skipped.length > 0 ? ` (${res.skipped.length} item(s) blocked by your profile guardrails)` : "";
      onNotify(`Loaded group order into your cart!${skippedMsg}`);
      onClose();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not load group order", true);
    }
  };

  const shareUrl = group ? `${window.location.origin}/group/${group.code}` : "";

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <h2 style={{ display: "flex", alignItems: "center", gap: 8 }}><Users size={20} color="var(--accent)" /> Group Order</h2>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onClose}><X size={18} /></button>
        </div>

        {!group ? (
          <>
            <p style={{ fontSize: "0.86rem", color: "var(--ink-muted)" }}>
              Create a shareable link for <strong>{restaurantName}</strong> so friends can add their dishes without logging in. Guardrails still protect checkout!
            </p>
            <div className="form-field">
              <label>Group title</label>
              <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>
            <button type="button" className="btn btn-primary" style={{ width: "100%" }} onClick={create}>
              Create shareable link
            </button>
          </>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div className="address-box" style={{ justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.78rem", wordBreak: "break-all" }}>{shareUrl}</span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={async () => {
                  await navigator.clipboard.writeText(shareUrl);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1600);
                }}
              >
                {copied ? <Check size={14} /> : <Copy size={14} />}
              </button>
            </div>

            <div style={{ fontSize: "0.84rem" }}>
              <strong>Items added ({group.items.length}):</strong>
              {group.items.length === 0 ? (
                <div style={{ color: "var(--ink-subtle)", marginTop: 4 }}>Waiting for friends to join…</div>
              ) : (
                group.items.map((it) => (
                  <div key={it.id} className="inline-card-row">
                    <span><strong>{it.participant_name}</strong>: {it.quantity}× {it.dish_name}</span>
                    <span>₹{it.unit_price * it.quantity}</span>
                  </div>
                ))
              )}
            </div>

            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className="btn btn-secondary" onClick={refresh}>Refresh</button>
              <button type="button" className="btn btn-primary" style={{ flex: 1 }} disabled={group.items.length === 0} onClick={loadIntoCart}>
                Load into my cart
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export const GroupJoinPage: React.FC<{ code: string }> = ({ code }) => {
  const [group, setGroup] = useState<GroupOrder | null>(null);
  const [menu, setMenu] = useState<Array<{ id: string; name: string; price: number; veg_type: string; spice_level: number; allergens: string[] }>>([]);
  const [name, setName] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    api.getGroupOrder(code)
      .then((res) => { setGroup(res.group); setMenu(res.menu); })
      .catch((err) => setMsg(err instanceof Error ? err.message : "Not found"));
  }, [code]);

  const add = async (dishId: string, dishName: string) => {
    if (!name.trim()) {
      setMsg("Please enter your name first.");
      return;
    }
    try {
      const res = await api.addGroupOrderItem(code, name.trim(), dishId, 1);
      setGroup(res.group);
      setMsg(`Added ${dishName} for ${name.trim()}!`);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Failed to add");
    }
  };

  if (!group) {
    return (
      <div className="auth-screen">
        <div className="auth-card">
          <h2>Group Order ({code})</h2>
          <p>{msg ?? "Loading…"}</p>
          <a href="/" className="btn btn-primary">Back to Twiggy Genie</a>
        </div>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 820, margin: "0 auto", padding: 24 }}>
      <div className="welcome-hero" style={{ marginBottom: 18 }}>
        <div className="pill pill-accent" style={{ marginBottom: 8 }}><Users size={12} /> Group Order · {group.code}</div>
        <h2>{group.title}</h2>
        <p>{group.restaurant_name} · Add your dish below and the host will check out safely.</p>
        <div className="form-field" style={{ marginTop: 14, maxWidth: 320 }}>
          <label>Your name</label>
          <input className="input" placeholder="e.g. Kabir" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        {msg && <div style={{ fontSize: "0.84rem", color: "var(--veg)", fontWeight: 600 }}>{msg}</div>}
      </div>

      <div className="welcome-hero" style={{ marginBottom: 18 }}>
        <h3 style={{ margin: "0 0 8px" }}>Group basket ({group.items.length})</h3>
        {group.items.length === 0 ? (
          <div style={{ fontSize: "0.84rem", color: "var(--ink-subtle)" }}>No items yet — be the first!</div>
        ) : (
          group.items.map((it) => (
            <div key={it.id} className="inline-card-row">
              <span><strong>{it.participant_name}</strong>: {it.quantity}× {it.dish_name}</span>
              <span>₹{it.unit_price * it.quantity}</span>
            </div>
          ))
        )}
      </div>

      <div className="dish-list">
        {menu.map((d) => (
          <div key={d.id} className="dish-row">
            <div>
              <strong>{d.name}</strong>
              <div style={{ fontSize: "0.78rem", color: "var(--ink-muted)" }}>
                ₹{d.price} · {d.veg_type.toUpperCase()} · Spice {d.spice_level}/5 {d.allergens.length > 0 ? `· ${d.allergens.join(", ")}` : ""}
              </div>
            </div>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => add(d.id, d.name)}>
              <Plus size={14} /> Add
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
