import React from "react";
import { Package } from "lucide-react";
import { api } from "../api";
import type { Order } from "../types";

const STEPS = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];

export const OrdersPanel: React.FC<{
  orders: Order[];
  onOrderUpdated: (order: Order) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}> = ({ orders, onOrderUpdated, onNotify }) => {
  const advance = async (id: string) => {
    try {
      const res = await api.advanceOrder(id);
      onOrderUpdated(res.order);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed to advance", true);
    }
  };

  const cancel = async (id: string) => {
    try {
      const res = await api.cancelOrder(id);
      onOrderUpdated(res.order);
      onNotify(`Cancelled ${id}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed to cancel", true);
    }
  };

  return (
    <div className="page-scroll">
      <h2 style={{ fontFamily: "var(--font-display)", margin: "0 0 4px", fontSize: "1.45rem" }}>Your Orders</h2>
      <p style={{ fontSize: "0.84rem", color: "var(--ink-muted)", margin: "0 0 18px" }}>
        Lifecycle simulator automatically advances every 15s (PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED).
      </p>

      {orders.length === 0 ? (
        <div className="welcome-hero" style={{ textAlign: "center", padding: 36 }}>
          <Package size={36} strokeWidth={1.3} style={{ opacity: 0.45, marginBottom: 8 }} />
          <div><strong>No orders yet.</strong></div>
          <p>Order something with Genie or browse menus to see live tracking here.</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 14, maxWidth: 740 }}>
          {orders.map((o) => {
            const idx = STEPS.indexOf(o.status);
            const canCancel = o.status === "PLACED" || o.status === "ACCEPTED" || o.status === "PREPARING";
            return (
              <div key={o.id} className="welcome-hero" style={{ padding: 18 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 6 }}>
                  <div>
                    <strong>{o.id}</strong> · {o.restaurant_name}
                    <div style={{ fontSize: "0.78rem", color: "var(--ink-subtle)" }}>
                      {o.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")} · ₹{o.total}
                    </div>
                  </div>
                  <span className={`pill ${o.status === "CANCELLED" ? "pill-danger" : o.status === "DELIVERED" ? "pill-veg" : "pill-accent"}`}>
                    {o.status.replace(/_/g, " ")}
                  </span>
                </div>

                {o.status !== "CANCELLED" && (
                  <div className="status-track">
                    {STEPS.map((s, i) => (
                      <div key={s} className={`status-step ${i < idx ? "done" : i === idx ? "active" : ""}`} />
                    ))}
                  </div>
                )}

                <div style={{ fontSize: "0.76rem", color: "var(--ink-muted)", marginBottom: 8 }}>
                  Delivering to: {o.address} · ETA ~{o.eta_minutes} mins
                </div>

                <div style={{ display: "flex", gap: 8 }}>
                  {o.status !== "DELIVERED" && o.status !== "CANCELLED" && (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => advance(o.id)}>
                      Simulate next step
                    </button>
                  )}
                  {canCancel && (
                    <button type="button" className="btn btn-danger btn-sm" onClick={() => cancel(o.id)}>
                      Cancel order
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
