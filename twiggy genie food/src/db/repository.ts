import { DatabaseSync } from "node:sqlite";
import { getDb } from "./database.js";
import { OrderStatus } from "../config.js";
import { Diet, VegType } from "../domain/guardrails.js";

export interface UserRecord {
  id: string;
  email: string;
  password_hash: string;
  name: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  diet: Diet;
  allergens: string[];
  default_budget: number;
  is_eval: boolean;
  created_at: number;
}

export type PublicUser = Omit<UserRecord, "password_hash">;

export interface RestaurantRecord {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

export interface DishRecord {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export interface CartItemRow {
  user_id: string;
  dish_id: string;
  restaurant_id: string;
  quantity: number;
  updated_at: number;
  dish_name: string;
  unit_price: number;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  prep_minutes: number;
  dish_rating: number;
  restaurant_name: string;
  restaurant_is_open: boolean;
  restaurant_lat: number;
  restaurant_lng: number;
  restaurant_city: string;
}

export interface OrderPreviewRecord {
  confirmation_id: string;
  user_id: string;
  restaurant_id: string;
  cart_hash: string;
  items: Array<{
    dish_id: string;
    name: string;
    quantity: number;
    unit_price: number;
    line_total: number;
    veg_type: VegType;
    jain_friendly: boolean;
    spice_level: number;
    allergens: string[];
  }>;
  address: string;
  subtotal: number;
  gst: number;
  delivery_fee: number;
  total: number;
  eta_minutes: number;
  requires_high_value_confirm: boolean;
  created_at: number;
  expires_at: number;
  used_at: number | null;
}

export interface OrderTimelineEntry {
  status: OrderStatus;
  at: number;
  note: string;
}

export interface OrderRecord {
  id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  confirmation_id: string;
  items: OrderPreviewRecord["items"];
  address: string;
  subtotal: number;
  gst: number;
  delivery_fee: number;
  total: number;
  eta_minutes: number;
  status: OrderStatus;
  timeline: OrderTimelineEntry[];
  created_at: number;
  updated_at: number;
}

export interface ChatMessageRecord {
  id: string;
  user_id: string;
  role: "user" | "assistant";
  content: string;
  meta: Record<string, unknown> | null;
  created_at: number;
}

export interface GroupOrderRecord {
  code: string;
  host_user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  title: string;
  status: string;
  created_at: number;
  items: Array<{
    id: string;
    participant_name: string;
    dish_id: string;
    dish_name: string;
    unit_price: number;
    quantity: number;
    created_at: number;
  }>;
}

function db(): DatabaseSync {
  return getDb();
}

function mapUser(row: Record<string, unknown>): UserRecord {
  return {
    id: String(row.id),
    email: String(row.email),
    password_hash: String(row.password_hash),
    name: String(row.name),
    city: String(row.city),
    address: String(row.address),
    lat: Number(row.lat),
    lng: Number(row.lng),
    diet: String(row.diet) as Diet,
    allergens: JSON.parse(String(row.allergens_json ?? "[]")),
    default_budget: Number(row.default_budget),
    is_eval: Boolean(row.is_eval),
    created_at: Number(row.created_at),
  };
}

export function toPublicUser(user: UserRecord): PublicUser {
  const { password_hash: _pw, ...pub } = user;
  return pub;
}

function mapRestaurant(row: Record<string, unknown>): RestaurantRecord {
  return {
    id: String(row.id),
    name: String(row.name),
    city: String(row.city),
    cuisine: String(row.cuisine),
    description: String(row.description),
    lat: Number(row.lat),
    lng: Number(row.lng),
    rating: Number(row.rating),
    open_hours: String(row.open_hours),
    is_open: Boolean(row.is_open),
    price_band: Number(row.price_band),
  };
}

function mapDish(row: Record<string, unknown>): DishRecord {
  return {
    id: String(row.id),
    restaurant_id: String(row.restaurant_id),
    name: String(row.name),
    veg_type: String(row.veg_type) as VegType,
    jain_friendly: Boolean(row.jain_friendly),
    spice_level: Number(row.spice_level),
    allergens: JSON.parse(String(row.allergens_json ?? "[]")),
    price: Number(row.price),
    prep_minutes: Number(row.prep_minutes),
    rating: Number(row.rating),
  };
}

function mapOrder(row: Record<string, unknown>): OrderRecord {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    restaurant_id: String(row.restaurant_id),
    restaurant_name: String(row.restaurant_name),
    confirmation_id: String(row.confirmation_id),
    items: JSON.parse(String(row.items_json)),
    address: String(row.address),
    subtotal: Number(row.subtotal),
    gst: Number(row.gst),
    delivery_fee: Number(row.delivery_fee),
    total: Number(row.total),
    eta_minutes: Number(row.eta_minutes),
    status: String(row.status) as OrderStatus,
    timeline: JSON.parse(String(row.timeline_json)),
    created_at: Number(row.created_at),
    updated_at: Number(row.updated_at),
  };
}

export const repo = {
  createUser(user: UserRecord): UserRecord {
    db()
      .prepare(
        `INSERT INTO users
          (id, email, password_hash, name, city, address, lat, lng, diet, allergens_json, default_budget, is_eval, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        user.id,
        user.email.toLowerCase(),
        user.password_hash,
        user.name,
        user.city,
        user.address,
        user.lat,
        user.lng,
        user.diet,
        JSON.stringify(user.allergens),
        user.default_budget,
        user.is_eval ? 1 : 0,
        user.created_at
      );
    return user;
  },

  getUserByEmail(email: string): UserRecord | null {
    const row = db()
      .prepare("SELECT * FROM users WHERE lower(email) = lower(?)")
      .get(email) as Record<string, unknown> | undefined;
    return row ? mapUser(row) : null;
  },

  getUserById(id: string): UserRecord | null {
    const row = db()
      .prepare("SELECT * FROM users WHERE id = ?")
      .get(id) as Record<string, unknown> | undefined;
    return row ? mapUser(row) : null;
  },

  updateUserProfile(
    userId: string,
    patch: Partial<Pick<UserRecord, "name" | "city" | "address" | "lat" | "lng" | "diet" | "allergens" | "default_budget">>
  ): UserRecord | null {
    const existing = repo.getUserById(userId);
    if (!existing) return null;
    const next: UserRecord = {
      ...existing,
      ...patch,
    };
    db()
      .prepare(
        `UPDATE users SET name=?, city=?, address=?, lat=?, lng=?, diet=?, allergens_json=?, default_budget=? WHERE id=?`
      )
      .run(
        next.name,
        next.city,
        next.address,
        next.lat,
        next.lng,
        next.diet,
        JSON.stringify(next.allergens),
        next.default_budget,
        userId
      );
    return next;
  },

  createSession(tokenHash: string, userId: string, label?: string, expiresAt?: number | null): void {
    db()
      .prepare(
        "INSERT INTO sessions (token_hash, user_id, label, created_at, expires_at) VALUES (?, ?, ?, ?, ?)"
      )
      .run(tokenHash, userId, label ?? null, Date.now(), expiresAt ?? null);
  },

  getUserByTokenHash(tokenHash: string): UserRecord | null {
    const row = db()
      .prepare(
        `SELECT u.*, s.expires_at FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ?`
      )
      .get(tokenHash) as Record<string, unknown> | undefined;
    if (!row) return null;
    if (row.expires_at !== null && Number(row.expires_at) < Date.now()) {
      return null;
    }
    return mapUser(row);
  },

  deleteSession(tokenHash: string): void {
    db().prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
  },

  listRestaurants(city?: string): RestaurantRecord[] {
    if (city && city.trim()) {
      const rows = db()
        .prepare("SELECT * FROM restaurants WHERE lower(city) = lower(?) ORDER BY id ASC")
        .all(city.trim()) as Record<string, unknown>[];
      return rows.map(mapRestaurant);
    }
    const rows = db()
      .prepare("SELECT * FROM restaurants ORDER BY id ASC")
      .all() as Record<string, unknown>[];
    return rows.map(mapRestaurant);
  },

  getRestaurantById(id: string): RestaurantRecord | null {
    const row = db()
      .prepare("SELECT * FROM restaurants WHERE upper(id) = upper(?)")
      .get(id.trim()) as Record<string, unknown> | undefined;
    return row ? mapRestaurant(row) : null;
  },

  getDishesByRestaurant(restaurantId: string): DishRecord[] {
    const rows = db()
      .prepare("SELECT * FROM dishes WHERE upper(restaurant_id) = upper(?) ORDER BY id ASC")
      .all(restaurantId.trim()) as Record<string, unknown>[];
    return rows.map(mapDish);
  },

  getAllDishesInCity(city?: string): DishRecord[] {
    if (city && city.trim()) {
      const rows = db()
        .prepare(
          `SELECT d.* FROM dishes d
           JOIN restaurants r ON r.id = d.restaurant_id
           WHERE lower(r.city) = lower(?)
           ORDER BY d.id ASC`
        )
        .all(city.trim()) as Record<string, unknown>[];
      return rows.map(mapDish);
    }
    const rows = db().prepare("SELECT * FROM dishes ORDER BY id ASC").all() as Record<string, unknown>[];
    return rows.map(mapDish);
  },

  getDishById(id: string): DishRecord | null {
    const row = db()
      .prepare("SELECT * FROM dishes WHERE upper(id) = upper(?)")
      .get(id.trim()) as Record<string, unknown> | undefined;
    return row ? mapDish(row) : null;
  },

  getCartItems(userId: string): CartItemRow[] {
    const rows = db()
      .prepare(
        `SELECT
           c.user_id, c.dish_id, c.restaurant_id, c.quantity, c.updated_at,
           d.name as dish_name, d.price as unit_price, d.veg_type, d.jain_friendly,
           d.spice_level, d.allergens_json, d.prep_minutes, d.rating as dish_rating,
           r.name as restaurant_name, r.is_open as restaurant_is_open,
           r.lat as restaurant_lat, r.lng as restaurant_lng, r.city as restaurant_city
         FROM cart_items c
         JOIN dishes d ON d.id = c.dish_id
         JOIN restaurants r ON r.id = c.restaurant_id
         WHERE c.user_id = ?
         ORDER BY c.updated_at ASC`
      )
      .all(userId) as Record<string, unknown>[];

    return rows.map((row) => ({
      user_id: String(row.user_id),
      dish_id: String(row.dish_id),
      restaurant_id: String(row.restaurant_id),
      quantity: Number(row.quantity),
      updated_at: Number(row.updated_at),
      dish_name: String(row.dish_name),
      unit_price: Number(row.unit_price),
      veg_type: String(row.veg_type) as VegType,
      jain_friendly: Boolean(row.jain_friendly),
      spice_level: Number(row.spice_level),
      allergens: JSON.parse(String(row.allergens_json ?? "[]")),
      prep_minutes: Number(row.prep_minutes),
      dish_rating: Number(row.dish_rating),
      restaurant_name: String(row.restaurant_name),
      restaurant_is_open: Boolean(row.restaurant_is_open),
      restaurant_lat: Number(row.restaurant_lat),
      restaurant_lng: Number(row.restaurant_lng),
      restaurant_city: String(row.restaurant_city),
    }));
  },

  upsertCartItem(userId: string, dishId: string, restaurantId: string, quantity: number): void {
    db()
      .prepare(
        `INSERT INTO cart_items (user_id, dish_id, restaurant_id, quantity, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(user_id, dish_id) DO UPDATE SET quantity = excluded.quantity, updated_at = excluded.updated_at`
      )
      .run(userId, dishId, restaurantId, quantity, Date.now());
  },

  deleteCartItem(userId: string, dishId: string): void {
    db()
      .prepare("DELETE FROM cart_items WHERE user_id = ? AND upper(dish_id) = upper(?)")
      .run(userId, dishId.trim());
  },

  clearCart(userId: string): void {
    db().prepare("DELETE FROM cart_items WHERE user_id = ?").run(userId);
  },

  createOrderPreview(preview: OrderPreviewRecord): void {
    db()
      .prepare(
        `INSERT INTO order_previews
          (confirmation_id, user_id, restaurant_id, cart_hash, items_json, address,
           subtotal, gst, delivery_fee, total, eta_minutes, requires_high_value_confirm,
           created_at, expires_at, used_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        preview.confirmation_id,
        preview.user_id,
        preview.restaurant_id,
        preview.cart_hash,
        JSON.stringify(preview.items),
        preview.address,
        preview.subtotal,
        preview.gst,
        preview.delivery_fee,
        preview.total,
        preview.eta_minutes,
        preview.requires_high_value_confirm ? 1 : 0,
        preview.created_at,
        preview.expires_at,
        preview.used_at
      );
  },

  getOrderPreview(confirmationId: string): OrderPreviewRecord | null {
    const row = db()
      .prepare("SELECT * FROM order_previews WHERE confirmation_id = ?")
      .get(confirmationId.trim()) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      confirmation_id: String(row.confirmation_id),
      user_id: String(row.user_id),
      restaurant_id: String(row.restaurant_id),
      cart_hash: String(row.cart_hash),
      items: JSON.parse(String(row.items_json)),
      address: String(row.address),
      subtotal: Number(row.subtotal),
      gst: Number(row.gst),
      delivery_fee: Number(row.delivery_fee),
      total: Number(row.total),
      eta_minutes: Number(row.eta_minutes),
      requires_high_value_confirm: Boolean(row.requires_high_value_confirm),
      created_at: Number(row.created_at),
      expires_at: Number(row.expires_at),
      used_at: row.used_at === null ? null : Number(row.used_at),
    };
  },

  getLatestUnusedPreview(userId: string): OrderPreviewRecord | null {
    const row = db()
      .prepare(
        `SELECT * FROM order_previews
         WHERE user_id = ? AND used_at IS NULL AND expires_at > ?
         ORDER BY created_at DESC LIMIT 1`
      )
      .get(userId, Date.now()) as Record<string, unknown> | undefined;
    if (!row) return null;
    return repo.getOrderPreview(String(row.confirmation_id));
  },

  markPreviewUsedAndCreateOrder(confirmationId: string, order: OrderRecord): void {
    db().exec("BEGIN");
    try {
      const res = db()
        .prepare("UPDATE order_previews SET used_at = ? WHERE confirmation_id = ? AND used_at IS NULL")
        .run(Date.now(), confirmationId);
      if (res.changes === 0) {
        throw new Error("Confirmation ID was already used.");
      }
      db()
        .prepare(
          `INSERT INTO orders
            (id, user_id, restaurant_id, restaurant_name, confirmation_id, items_json, address,
             subtotal, gst, delivery_fee, total, eta_minutes, status, timeline_json, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          order.id,
          order.user_id,
          order.restaurant_id,
          order.restaurant_name,
          order.confirmation_id,
          JSON.stringify(order.items),
          order.address,
          order.subtotal,
          order.gst,
          order.delivery_fee,
          order.total,
          order.eta_minutes,
          order.status,
          JSON.stringify(order.timeline),
          order.created_at,
          order.updated_at
        );
      db().prepare("DELETE FROM cart_items WHERE user_id = ?").run(order.user_id);
      db().exec("COMMIT");
    } catch (err) {
      db().exec("ROLLBACK");
      throw err;
    }
  },

  getOrderById(orderId: string): OrderRecord | null {
    const row = db()
      .prepare("SELECT * FROM orders WHERE upper(id) = upper(?)")
      .get(orderId.trim()) as Record<string, unknown> | undefined;
    return row ? mapOrder(row) : null;
  },

  listOrdersByUser(userId: string, limit = 25): OrderRecord[] {
    const rows = db()
      .prepare("SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT ?")
      .all(userId, limit) as Record<string, unknown>[];
    return rows.map(mapOrder);
  },

  listActiveOrders(): OrderRecord[] {
    const rows = db()
      .prepare("SELECT * FROM orders WHERE status NOT IN ('DELIVERED', 'CANCELLED')")
      .all() as Record<string, unknown>[];
    return rows.map(mapOrder);
  },

  updateOrderStatus(orderId: string, status: OrderStatus, timeline: OrderTimelineEntry[]): OrderRecord | null {
    const now = Date.now();
    db()
      .prepare("UPDATE orders SET status = ?, timeline_json = ?, updated_at = ? WHERE id = ?")
      .run(status, JSON.stringify(timeline), now, orderId);
    return repo.getOrderById(orderId);
  },

  appendChatMessage(msg: ChatMessageRecord): void {
    db()
      .prepare(
        "INSERT INTO chat_messages (id, user_id, role, content, meta_json, created_at) VALUES (?, ?, ?, ?, ?, ?)"
      )
      .run(msg.id, msg.user_id, msg.role, msg.content, msg.meta ? JSON.stringify(msg.meta) : null, msg.created_at);
  },

  getChatHistory(userId: string, limit = 40): ChatMessageRecord[] {
    const rows = db()
      .prepare(
        `SELECT * FROM (
           SELECT * FROM chat_messages WHERE user_id = ? ORDER BY created_at DESC LIMIT ?
         ) ORDER BY created_at ASC`
      )
      .all(userId, limit) as Record<string, unknown>[];
    return rows.map((row) => ({
      id: String(row.id),
      user_id: String(row.user_id),
      role: String(row.role) as "user" | "assistant",
      content: String(row.content),
      meta: row.meta_json ? JSON.parse(String(row.meta_json)) : null,
      created_at: Number(row.created_at),
    }));
  },

  clearChatHistory(userId: string): void {
    db().prepare("DELETE FROM chat_messages WHERE user_id = ?").run(userId);
  },

  createGroupOrder(group: Omit<GroupOrderRecord, "items">): GroupOrderRecord {
    db()
      .prepare(
        `INSERT INTO group_orders (code, host_user_id, restaurant_id, restaurant_name, title, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(group.code, group.host_user_id, group.restaurant_id, group.restaurant_name, group.title, group.status, group.created_at);
    return { ...group, items: [] };
  },

  getGroupOrder(code: string): GroupOrderRecord | null {
    const row = db()
      .prepare("SELECT * FROM group_orders WHERE upper(code) = upper(?)")
      .get(code.trim()) as Record<string, unknown> | undefined;
    if (!row) return null;
    const itemRows = db()
      .prepare("SELECT * FROM group_order_items WHERE group_code = ? ORDER BY created_at ASC")
      .all(String(row.code)) as Record<string, unknown>[];
    return {
      code: String(row.code),
      host_user_id: String(row.host_user_id),
      restaurant_id: String(row.restaurant_id),
      restaurant_name: String(row.restaurant_name),
      title: String(row.title),
      status: String(row.status),
      created_at: Number(row.created_at),
      items: itemRows.map((i) => ({
        id: String(i.id),
        participant_name: String(i.participant_name),
        dish_id: String(i.dish_id),
        dish_name: String(i.dish_name),
        unit_price: Number(i.unit_price),
        quantity: Number(i.quantity),
        created_at: Number(i.created_at),
      })),
    };
  },

  addGroupOrderItem(item: {
    id: string;
    group_code: string;
    participant_name: string;
    dish_id: string;
    dish_name: string;
    unit_price: number;
    quantity: number;
    created_at: number;
  }): void {
    db()
      .prepare(
        `INSERT INTO group_order_items (id, group_code, participant_name, dish_id, dish_name, unit_price, quantity, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        item.id,
        item.group_code,
        item.participant_name,
        item.dish_id,
        item.dish_name,
        item.unit_price,
        item.quantity,
        item.created_at
      );
  },

  listGroupOrdersByHost(userId: string): GroupOrderRecord[] {
    const rows = db()
      .prepare("SELECT code FROM group_orders WHERE host_user_id = ? ORDER BY created_at DESC LIMIT 10")
      .all(userId) as Array<{ code: string }>;
    return rows.map((r) => repo.getGroupOrder(r.code)!).filter(Boolean);
  },
};
