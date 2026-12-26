import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, "..");

export const CONFIG = {
  port: Number(process.env.PORT ?? 3000),
  nodeEnv: process.env.NODE_ENV ?? "development",
  databasePath: process.env.DATABASE_PATH ?? path.join(ROOT_DIR, "twiggy.db"),
  dataDir: path.join(ROOT_DIR, "data"),
  simulatorStepMs: Number(process.env.SIMULATOR_STEP_MS ?? 15_000),
  confirmationTtlMs: Number(process.env.CONFIRMATION_TTL_MS ?? 10 * 60 * 1000),
  highValueThresholdInr: Number(process.env.HIGH_VALUE_THRESHOLD_INR ?? 2000),
  gstRate: 0.05,
  deliveryFeeInr: 29,
  freeDeliveryThresholdInr: 499,
};

export interface CityInfo {
  name: string;
  lat: number;
  lng: number;
  defaultAddress: string;
  weather: { condition: string; tempC: number; hint: string };
}

export const CITIES: Record<string, CityInfo> = {
  bengaluru: {
    name: "Bengaluru",
    lat: 12.9716,
    lng: 77.5946,
    defaultAddress: "12th Main, Indiranagar, Bengaluru 560038",
    weather: { condition: "Light Rain", tempC: 22, hint: "Warm, comforting dishes hit the spot in the rain" },
  },
  mumbai: {
    name: "Mumbai",
    lat: 19.076,
    lng: 72.8777,
    defaultAddress: "Linking Road, Bandra West, Mumbai 400050",
    weather: { condition: "Humid Breeze", tempC: 29, hint: "Crisp, tangy, or light coastal bites feel great" },
  },
  delhi: {
    name: "Delhi",
    lat: 28.6139,
    lng: 77.209,
    defaultAddress: "M Block Market, Greater Kailash, New Delhi 110048",
    weather: { condition: "Cool & Crisp", tempC: 16, hint: "Rich curries, tandoori plates, and warm desserts shine tonight" },
  },
  hyderabad: {
    name: "Hyderabad",
    lat: 17.385,
    lng: 78.4867,
    defaultAddress: "Road No. 36, Jubilee Hills, Hyderabad 500033",
    weather: { condition: "Clear Evening", tempC: 25, hint: "Classic biryani and fiery South Indian plates are trending" },
  },
  pune: {
    name: "Pune",
    lat: 18.5204,
    lng: 73.8567,
    defaultAddress: "Lane 7, Koregaon Park, Pune 411001",
    weather: { condition: "Pleasant", tempC: 24, hint: "Street food, chaat, and comforting North Indian thalis" },
  },
  chennai: {
    name: "Chennai",
    lat: 13.0827,
    lng: 80.2707,
    defaultAddress: "Khader Nawaz Khan Rd, Nungambakkam, Chennai 600006",
    weather: { condition: "Warm & Sunny", tempC: 31, hint: "Light South Indian classics and refreshing healthy bowls" },
  },
};

export function resolveCity(city?: string): CityInfo {
  if (!city) return CITIES.bengaluru;
  const key = city.trim().toLowerCase();
  const aliases: Record<string, string> = {
    bangalore: "bengaluru",
    blr: "bengaluru",
    bom: "mumbai",
    bombay: "mumbai",
    "new delhi": "delhi",
    del: "delhi",
    hyd: "hyderabad",
    pnq: "pune",
    maa: "chennai",
    madras: "chennai",
  };
  return CITIES[aliases[key] ?? key] ?? CITIES.bengaluru;
}

export const ORDER_STATUS_FLOW = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
] as const;

export type OrderStatus = (typeof ORDER_STATUS_FLOW)[number] | "CANCELLED";
