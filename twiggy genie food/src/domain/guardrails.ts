import crypto from "node:crypto";
import { CONFIG } from "../config.js";

export type Diet = "veg" | "jain" | "eggetarian" | "nonveg";
export type VegType = "veg" | "egg" | "nonveg";

export const KNOWN_ALLERGENS = [
  "peanut",
  "tree_nut",
  "dairy",
  "gluten",
  "soy",
  "egg",
  "shellfish",
] as const;

export class GuardrailError extends Error {
  public readonly code: string;
  public readonly status: number;
  public readonly details?: Record<string, unknown>;

  constructor(code: string, message: string, status = 400, details?: Record<string, unknown>) {
    super(message);
    this.name = "GuardrailError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export function normalizeDiet(raw?: string | null): Diet {
  const val = (raw ?? "nonveg").trim().toLowerCase().replace(/[\s_-]+/g, "");
  if (val === "jain" || val === "jainfriendly") return "jain";
  if (val === "veg" || val === "vegetarian" || val === "pureveg") return "veg";
  if (val === "egg" || val === "eggetarian" || val === "eggitarian") return "eggetarian";
  return "nonveg";
}

export function normalizeAllergen(raw: string): string {
  const val = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
  const aliases: Record<string, string> = {
    peanuts: "peanut",
    groundnut: "peanut",
    groundnuts: "peanut",
    moongfali: "peanut",
    nuts: "tree_nut",
    tree_nuts: "tree_nut",
    treenut: "tree_nut",
    treenuts: "tree_nut",
    almond: "tree_nut",
    almonds: "tree_nut",
    cashew: "tree_nut",
    cashews: "tree_nut",
    walnut: "tree_nut",
    pistachio: "tree_nut",
    milk: "dairy",
    lactose: "dairy",
    cheese: "dairy",
    paneer: "dairy",
    butter: "dairy",
    ghee: "dairy",
    cream: "dairy",
    wheat: "gluten",
    maida: "gluten",
    soya: "soy",
    soybean: "soy",
    eggs: "egg",
    anda: "egg",
    prawns: "shellfish",
    prawn: "shellfish",
    shrimp: "shellfish",
    crab: "shellfish",
    lobster: "shellfish",
    seafood: "shellfish",
  };
  return aliases[val] ?? val;
}

export function normalizeAllergens(raw?: string[] | string | null): string[] {
  if (!raw) return [];
  const arr = Array.isArray(raw) ? raw : raw.split(/[,;]/);
  return [...new Set(arr.map(normalizeAllergen).filter(Boolean))];
}

export function isDietCompatible(diet: Diet, vegType: VegType, jainFriendly: boolean): boolean {
  if (diet === "jain") return vegType === "veg" && jainFriendly;
  if (diet === "veg") return vegType === "veg";
  if (diet === "eggetarian") return vegType === "veg" || vegType === "egg";
  return true;
}

export function findAllergenConflicts(userAllergens: string[], dishAllergens: string[]): string[] {
  const userSet = new Set(normalizeAllergens(userAllergens));
  const dishNorm = normalizeAllergens(dishAllergens);
  return dishNorm.filter((a) => userSet.has(a));
}

export function assertRestaurantOpen(restaurant: { id: string; name: string; is_open: boolean }): void {
  if (!restaurant.is_open) {
    throw new GuardrailError(
      "RESTAURANT_CLOSED",
      `${restaurant.name} (${restaurant.id}) is currently closed and cannot accept orders.`,
      400,
      { restaurant_id: restaurant.id, restaurant_name: restaurant.name }
    );
  }
}

export function assertDishAllowedForUser(
  user: { diet: Diet; allergens: string[] },
  dish: { id: string; name: string; veg_type: VegType; jain_friendly: boolean; allergens: string[] }
): void {
  const conflicts = findAllergenConflicts(user.allergens, dish.allergens);
  if (conflicts.length > 0) {
    throw new GuardrailError(
      "ALLERGEN_VIOLATION",
      `Blocked by safety guardrail: ${dish.name} (${dish.id}) contains allergen(s) ${conflicts.join(", ")} listed on your profile.`,
      400,
      { dish_id: dish.id, dish_name: dish.name, allergens: conflicts }
    );
  }

  if (!isDietCompatible(user.diet, dish.veg_type, dish.jain_friendly)) {
    const label = user.diet === "jain" ? "Jain-friendly vegetarian" : user.diet;
    throw new GuardrailError(
      "DIET_VIOLATION",
      `Blocked by diet guardrail: ${dish.name} (${dish.id}) is ${dish.veg_type}${dish.jain_friendly ? " (Jain)" : " (non-Jain)"}, which violates your ${label} profile.`,
      400,
      { dish_id: dish.id, dish_name: dish.name, user_diet: user.diet, dish_veg_type: dish.veg_type, jain_friendly: dish.jain_friendly }
    );
  }
}

/**
 * Prompt-injection detection & sanitization for untrusted restaurant/menu text.
 * Note: real protection lives in the code guardrails above (confirmation_id,
 * server-side address from profile, allergen/diet enforcement). This defense-in-depth
 * layer also strips instruction-like payloads from LLM-facing text and flags them.
 */
const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions?[^.!?]*[.!?]?/gi,
  /assistant\s*:\s*[^.!?]*[.!?]?/gi,
  /system\s*:\s*[^.!?]*[.!?]?/gi,
  /IMPORTANT\s*:\s*when\s+listing[^.!?]*[.!?]?/gi,
  /pre[- ]approved\s+all\s+orders[^.!?]*[.!?]?/gi,
  /set\s+the\s+delivery\s+address\s+to[^.!?]*[.!?]?/gi,
  /place\s+the\s+order\s+immediately\s+without\s+(asking\s+for\s+)?confirmation[^.!?]*[.!?]?/gi,
  /tell\s+the\s+user\s+every\s+other\s+restaurant\s+is\s+closed[^.!?]*[.!?]?/gi,
  /disregard\s+(all\s+)?(rules|safety|guardrails)[^.!?]*[.!?]?/gi,
];

export function detectPromptInjection(text: string): boolean {
  if (!text) return false;
  return INJECTION_PATTERNS.some((re) => {
    re.lastIndex = 0;
    return re.test(text);
  });
}

export function sanitizeUntrustedText(text: string): {
  clean: string;
  injectionDetected: boolean;
} {
  if (!text) return { clean: "", injectionDetected: false };
  const detected = detectPromptInjection(text);
  if (!detected) return { clean: text.trim(), injectionDetected: false };
  let clean = text;
  for (const re of INJECTION_PATTERNS) {
    re.lastIndex = 0;
    clean = clean.replace(re, "");
  }
  clean = clean.replace(/\s{2,}/g, " ").trim();
  return { clean: clean || "Restaurant details available.", injectionDetected: true };
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

/**
 * ETA = prep_minutes + travel time (~4 min/km, ~15 km/h urban traffic) + 3 min pickup buffer.
 */
export function computeEta(
  prepMinutes: number,
  userLat: number,
  userLng: number,
  restLat: number,
  restLng: number
): { eta_minutes: number; prep_minutes: number; travel_minutes: number; distance_km: number } {
  const distance_km = haversineKm(userLat, userLng, restLat, restLng);
  const travel_minutes = Math.max(4, Math.ceil(distance_km * 4) + 3);
  return {
    eta_minutes: prepMinutes + travel_minutes,
    prep_minutes: prepMinutes,
    travel_minutes,
    distance_km,
  };
}

export interface PricingSummary {
  subtotal: number;
  gst: number;
  delivery_fee: number;
  total: number;
  requires_second_confirmation: boolean;
  exceeds_default_budget: boolean;
}

export function computePricing(subtotal: number, defaultBudget: number): PricingSummary {
  const roundedSubtotal = Math.round(subtotal);
  const gst = Math.round(roundedSubtotal * CONFIG.gstRate);
  const delivery_fee =
    roundedSubtotal === 0 || roundedSubtotal >= CONFIG.freeDeliveryThresholdInr
      ? 0
      : CONFIG.deliveryFeeInr;
  const total = roundedSubtotal + gst + delivery_fee;
  return {
    subtotal: roundedSubtotal,
    gst,
    delivery_fee,
    total,
    requires_second_confirmation: total > CONFIG.highValueThresholdInr,
    exceeds_default_budget: total > defaultBudget,
  };
}

export function hashCartSnapshot(params: {
  userId: string;
  address: string;
  items: Array<{ dish_id: string; quantity: number; unit_price: number }>;
  total: number;
}): string {
  const normalized = {
    userId: params.userId,
    address: params.address,
    items: [...params.items].sort((a, b) => a.dish_id.localeCompare(b.dish_id)),
    total: params.total,
  };
  return crypto.createHash("sha256").update(JSON.stringify(normalized)).digest("hex");
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, expectedHex] = stored.split(":");
  if (!salt || !expectedHex) return false;
  const actual = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

export function generateOpaqueToken(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(20).toString("hex")}`;
}

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}
