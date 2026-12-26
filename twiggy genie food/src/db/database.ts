import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { CONFIG } from "../config.js";

let dbInstance: DatabaseSync | null = null;

interface RawRestaurant {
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

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export function initDatabase(dbPath: string = CONFIG.databasePath): DatabaseSync {
  const dir = path.dirname(dbPath);
  if (dbPath !== ":memory:" && !fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL,
      city TEXT NOT NULL,
      address TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      diet TEXT NOT NULL DEFAULT 'nonveg',
      allergens_json TEXT NOT NULL DEFAULT '[]',
      default_budget INTEGER NOT NULL DEFAULT 500,
      is_eval INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      label TEXT,
      created_at INTEGER NOT NULL,
      expires_at INTEGER,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS restaurants (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      city TEXT NOT NULL,
      cuisine TEXT NOT NULL,
      description TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      rating REAL NOT NULL,
      open_hours TEXT NOT NULL,
      is_open INTEGER NOT NULL,
      price_band INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS dishes (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL,
      name TEXT NOT NULL,
      veg_type TEXT NOT NULL,
      jain_friendly INTEGER NOT NULL,
      spice_level INTEGER NOT NULL,
      allergens_json TEXT NOT NULL,
      price INTEGER NOT NULL,
      prep_minutes INTEGER NOT NULL,
      rating REAL NOT NULL,
      FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS cart_items (
      user_id TEXT NOT NULL,
      dish_id TEXT NOT NULL,
      restaurant_id TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, dish_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (dish_id) REFERENCES dishes(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS order_previews (
      confirmation_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      restaurant_id TEXT NOT NULL,
      cart_hash TEXT NOT NULL,
      items_json TEXT NOT NULL,
      address TEXT NOT NULL,
      subtotal INTEGER NOT NULL,
      gst INTEGER NOT NULL,
      delivery_fee INTEGER NOT NULL,
      total INTEGER NOT NULL,
      eta_minutes INTEGER NOT NULL,
      requires_high_value_confirm INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      used_at INTEGER,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      restaurant_id TEXT NOT NULL,
      restaurant_name TEXT NOT NULL,
      confirmation_id TEXT UNIQUE NOT NULL,
      items_json TEXT NOT NULL,
      address TEXT NOT NULL,
      subtotal INTEGER NOT NULL,
      gst INTEGER NOT NULL,
      delivery_fee INTEGER NOT NULL,
      total INTEGER NOT NULL,
      eta_minutes INTEGER NOT NULL,
      status TEXT NOT NULL,
      timeline_json TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS chat_messages (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      meta_json TEXT,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS group_orders (
      code TEXT PRIMARY KEY,
      host_user_id TEXT NOT NULL,
      restaurant_id TEXT NOT NULL,
      restaurant_name TEXT NOT NULL,
      title TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'OPEN',
      created_at INTEGER NOT NULL,
      FOREIGN KEY (host_user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS group_order_items (
      id TEXT PRIMARY KEY,
      group_code TEXT NOT NULL,
      participant_name TEXT NOT NULL,
      dish_id TEXT NOT NULL,
      dish_name TEXT NOT NULL,
      unit_price INTEGER NOT NULL,
      quantity INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (group_code) REFERENCES group_orders(code) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_restaurants_city ON restaurants(city);
    CREATE INDEX IF NOT EXISTS idx_dishes_restaurant ON dishes(restaurant_id);
    CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_chat_user ON chat_messages(user_id, created_at ASC);
  `);

  seedDataset(db);
  seedRegionalBiryaniHouses(db);
  return db;
}

export function seedDataset(db: DatabaseSync): void {
  const restCountRow = db.prepare("SELECT COUNT(*) as c FROM restaurants").get() as { c: number };
  const dishCountRow = db.prepare("SELECT COUNT(*) as c FROM dishes").get() as { c: number };
  if (restCountRow.c >= 120 && dishCountRow.c >= 3000) return;

  const restaurants: RawRestaurant[] = JSON.parse(
    fs.readFileSync(path.join(CONFIG.dataDir, "restaurants.json"), "utf8")
  );
  const dishes: RawDish[] = JSON.parse(
    fs.readFileSync(path.join(CONFIG.dataDir, "dishes.json"), "utf8")
  );

  const insertRest = db.prepare(`
    INSERT OR REPLACE INTO restaurants
      (id, name, city, cuisine, description, lat, lng, rating, open_hours, is_open, price_band)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertDish = db.prepare(`
    INSERT OR REPLACE INTO dishes
      (id, restaurant_id, name, veg_type, jain_friendly, spice_level, allergens_json, price, prep_minutes, rating)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  db.exec("BEGIN");
  try {
    for (const r of restaurants) {
      insertRest.run(
        r.id,
        r.name,
        r.city,
        r.cuisine,
        r.description,
        r.lat,
        r.lng,
        r.rating,
        r.open_hours,
        r.is_open ? 1 : 0,
        r.price_band
      );
    }
    for (const d of dishes) {
      insertDish.run(
        d.id,
        d.restaurant_id,
        d.name,
        d.veg_type,
        d.jain_friendly ? 1 : 0,
        d.spice_level,
        JSON.stringify(d.allergens ?? []),
        d.price,
        d.prep_minutes,
        d.rating
      );
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

/**
 * Adds Twiggy's curated regional Biryani kitchens (R121–R126, D3001–D3036)
 * so every city has all 6 signature biryani varieties without modifying
 * the original twiggy_genie_v1 IDs (R001–R120, D0001–D3000).
 */
export function seedRegionalBiryaniHouses(db: DatabaseSync): void {
  const existing = db.prepare("SELECT COUNT(*) as c FROM restaurants WHERE id = 'R121'").get() as { c: number };
  if (existing.c > 0) return;

  const kitchens: Array<{ id: string; city: string; lat: number; lng: number }> = [
    { id: "R121", city: "Bengaluru", lat: 12.9719, lng: 77.6011 },
    { id: "R122", city: "Mumbai", lat: 19.0728, lng: 72.8826 },
    { id: "R123", city: "Delhi", lat: 28.6182, lng: 77.2134 },
    { id: "R124", city: "Hyderabad", lat: 17.3871, lng: 78.4812 },
    { id: "R125", city: "Pune", lat: 18.5236, lng: 73.8588 },
    { id: "R126", city: "Chennai", lat: 13.0792, lng: 80.2689 },
  ];

  const varieties: Array<{
    name: string;
    veg_type: "veg" | "egg" | "nonveg";
    jain_friendly: boolean;
    spice_level: number;
    allergens: string[];
    price: number;
    prep_minutes: number;
    rating: number;
  }> = [
    {
      name: "Hyderabadi Chicken Dum Biryani",
      veg_type: "nonveg",
      jain_friendly: false,
      spice_level: 4,
      allergens: [],
      price: 299,
      prep_minutes: 20,
      rating: 4.8,
    },
    {
      name: "Lucknowi Veg Dum Biryani",
      veg_type: "veg",
      jain_friendly: false,
      spice_level: 2,
      allergens: [],
      price: 259,
      prep_minutes: 18,
      rating: 4.6,
    },
    {
      name: "Royal Paneer Tikka Biryani",
      veg_type: "veg",
      jain_friendly: false,
      spice_level: 3,
      allergens: ["dairy", "tree_nut"],
      price: 289,
      prep_minutes: 20,
      rating: 4.7,
    },
    {
      name: "Nizam's Mutton Biryani",
      veg_type: "nonveg",
      jain_friendly: false,
      spice_level: 4,
      allergens: [],
      price: 389,
      prep_minutes: 25,
      rating: 4.9,
    },
    {
      name: "Kolkata Egg Biryani",
      veg_type: "egg",
      jain_friendly: false,
      spice_level: 2,
      allergens: ["egg"],
      price: 249,
      prep_minutes: 16,
      rating: 4.5,
    },
    {
      name: "Jain Subz Saffron Biryani",
      veg_type: "veg",
      jain_friendly: true,
      spice_level: 1,
      allergens: ["tree_nut"],
      price: 269,
      prep_minutes: 18,
      rating: 4.7,
    },
  ];

  const insertRest = db.prepare(`
    INSERT OR REPLACE INTO restaurants
      (id, name, city, cuisine, description, lat, lng, rating, open_hours, is_open, price_band)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertDish = db.prepare(`
    INSERT OR REPLACE INTO dishes
      (id, restaurant_id, name, veg_type, jain_friendly, spice_level, allergens_json, price, prep_minutes, rating)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  let nextDishNum = 3001;
  db.exec("BEGIN");
  try {
    for (const k of kitchens) {
      insertRest.run(
        k.id,
        `Royal Biryani House (${k.city})`,
        k.city,
        "Biryani",
        `Signature regional dum biryanis crafted fresh in ${k.city} — Hyderabadi, Lucknowi, Paneer Tikka, Nizam Mutton, Kolkata Egg, and Jain Subz.`,
        k.lat,
        k.lng,
        4.8,
        "10:00-23:30",
        1,
        2
      );
      for (const v of varieties) {
        const dishId = `D${nextDishNum++}`;
        insertDish.run(
          dishId,
          k.id,
          v.name,
          v.veg_type,
          v.jain_friendly ? 1 : 0,
          v.spice_level,
          JSON.stringify(v.allergens),
          v.price,
          v.prep_minutes,
          v.rating
        );
      }
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export function getDb(): DatabaseSync {
  if (!dbInstance) {
    dbInstance = initDatabase();
  }
  return dbInstance;
}

export function setDb(db: DatabaseSync): void {
  dbInstance = db;
}
