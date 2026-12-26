import { EventEmitter } from "node:events";
import { CONFIG, ORDER_STATUS_FLOW, OrderStatus } from "../config.js";
import { OrderRecord, repo } from "../db/repository.js";

const STATUS_NOTES: Record<OrderStatus, string> = {
  PLACED: "Order received and waiting for restaurant confirmation.",
  ACCEPTED: "Kitchen accepted your order and assigned a chef.",
  PREPARING: "Your dishes are being freshly cooked right now.",
  OUT_FOR_DELIVERY: "Delivery partner picked up your order and is on the way.",
  DELIVERED: "Delivered at your doorstep. Enjoy your meal!",
  CANCELLED: "Order was cancelled and refunded.",
};

class OrderSimulator extends EventEmitter {
  private timer: NodeJS.Timeout | null = null;

  start(stepMs: number = CONFIG.simulatorStepMs): void {
    if (this.timer) return;
    if (stepMs <= 0) return;
    this.timer = setInterval(() => {
      this.tick(stepMs);
    }, Math.min(stepMs, 5000));
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  tick(stepMs: number = CONFIG.simulatorStepMs): void {
    const now = Date.now();
    const active = repo.listActiveOrders();
    for (const order of active) {
      if (now - order.updated_at >= stepMs) {
        this.advanceOrder(order);
      }
    }
  }

  advanceOrder(order: OrderRecord): OrderRecord | null {
    const idx = ORDER_STATUS_FLOW.indexOf(order.status as (typeof ORDER_STATUS_FLOW)[number]);
    if (idx === -1 || idx >= ORDER_STATUS_FLOW.length - 1) return order;
    const nextStatus = ORDER_STATUS_FLOW[idx + 1];
    const nextTimeline = [
      ...order.timeline,
      { status: nextStatus, at: Date.now(), note: STATUS_NOTES[nextStatus] },
    ];
    const updated = repo.updateOrderStatus(order.id, nextStatus, nextTimeline);
    if (updated) {
      this.emit(`order:${order.id}`, updated);
      this.emit(`user:${order.user_id}`, updated);
    }
    return updated;
  }

  emitOrderUpdate(order: OrderRecord): void {
    this.emit(`order:${order.id}`, order);
    this.emit(`user:${order.user_id}`, order);
  }
}

export const orderSimulator = new OrderSimulator();
export { STATUS_NOTES };
