export type Diet = "veg" | "jain" | "eggetarian" | "nonveg";

export interface User {
  id: string;
  email: string;
  name: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  diet: Diet;
  allergens: string[];
  default_budget: number;
}

export interface CartItem {
  dish_id: string;
  name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  prep_minutes: number;
  rating: number;
}

export interface CartView {
  restaurant_id: string | null;
  restaurant_name: string | null;
  restaurant_is_open: boolean | null;
  items: CartItem[];
  item_count: number;
  subtotal: number;
  gst: number;
  delivery_fee: number;
  total: number;
  eta_minutes: number | null;
  requires_second_confirmation: boolean;
  exceeds_default_budget: boolean;
  default_budget: number;
  delivery_address: string;
  active_confirmation_id: string | null;
}

export interface ToolTrace {
  id: string;
  name: string;
  args: Record<string, unknown>;
  result: Record<string, unknown>;
  isError: boolean;
  guardrailCode?: string;
  durationMs: number;
}

export interface OrderPreview {
  confirmation_id: string;
  expires_at?: string;
  restaurant_id: string;
  restaurant_name?: string;
  delivery_address?: string;
  address?: string;
  items: CartItem[];
  subtotal: number;
  gst: number;
  delivery_fee: number;
  total: number;
  eta_minutes: number;
  requires_second_confirmation?: boolean;
  requires_high_value_confirm?: boolean;
  exceeds_default_budget?: boolean;
  warnings?: string[];
}

export interface Order {
  id: string;
  restaurant_id: string;
  restaurant_name: string;
  confirmation_id: string;
  items: CartItem[];
  address: string;
  subtotal: number;
  gst: number;
  delivery_fee: number;
  total: number;
  eta_minutes: number;
  status: "PLACED" | "ACCEPTED" | "PREPARING" | "OUT_FOR_DELIVERY" | "DELIVERED" | "CANCELLED";
  timeline: Array<{ status: string; at: number; note: string }>;
  created_at: number;
  updated_at: number;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolTraces?: ToolTrace[];
  preview?: OrderPreview | null;
  order?: Order | null;
  mode?: string;
  streaming?: boolean;
  created_at: number;
}

export interface FamousDishSummary {
  id: string;
  name: string;
  price: number;
  rating: number;
  veg_type: string;
  spice_level: number;
}

export interface Restaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  safety_flag?: string;
  data_notice?: string;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
  eta_minutes: number;
  distance_km: number;
  min_dish_price: number;
  matching_dish_count: number;
  famous_dishes?: FamousDishSummary[];
}

export interface MenuDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  eta_minutes: number;
  rating: number;
  diet_compatible: boolean;
  allergen_conflicts: string[];
  allowed_for_user: boolean;
  blocked_reason: string | null;
  is_famous?: boolean;
}

export interface SuggestionBundle {
  meal_slot: string;
  greeting: string;
  weather: { condition: string; tempC: number; hint: string };
  usual: {
    restaurant_id: string;
    restaurant_name: string;
    items: Array<{ dish_id: string; name: string; quantity: number; unit_price: number }>;
    order_count: number;
    last_total: number;
  } | null;
  recommended_prompts: string[];
  featured_restaurants: Array<{
    id: string;
    name: string;
    cuisine: string;
    rating: number;
    eta_minutes: number;
    min_dish_price: number;
  }>;
}

export interface GroupOrder {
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
