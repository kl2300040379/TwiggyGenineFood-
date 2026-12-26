import type {
  CartView,
  ChatMessage,
  GroupOrder,
  MenuDish,
  Order,
  OrderPreview,
  Restaurant,
  SuggestionBundle,
  ToolTrace,
  User,
} from "./types";

const TOKEN_KEY = "twiggy_token";

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function req<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(init.headers as Record<string, string> | undefined),
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(path, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  health: () => req<{ ok: boolean; agent_mode: string; cities: string[]; high_value_threshold_inr: number }>("/api/health"),

  signup: (payload: {
    email: string;
    password: string;
    name: string;
    city: string;
    address: string;
    diet: string;
    allergens: string[];
    default_budget: number;
  }) => req<{ token: string; user: User }>("/api/auth/signup", { method: "POST", body: JSON.stringify(payload) }),

  login: (email: string, password: string) =>
    req<{ token: string; user: User }>("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) }),

  logout: () => req<{ ok: boolean }>("/api/auth/logout", { method: "POST" }),
  me: () => req<{ user: User }>("/api/auth/me"),
  updateProfile: (patch: Partial<Pick<User, "name" | "city" | "address" | "diet" | "allergens" | "default_budget">>) =>
    req<{ user: User }>("/api/auth/profile", { method: "PUT", body: JSON.stringify(patch) }),

  restaurants: (params: Record<string, string | number | boolean | undefined>) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== "" && v !== false) sp.set(k, String(v));
    }
    return req<{ city: string; total_matches: number; restaurants: Restaurant[] }>(`/api/restaurants?${sp}`);
  },

  menu: (restaurantId: string, safeOnly = false) =>
    req<{ restaurant: Restaurant; famous_dishes?: MenuDish[]; dish_count: number; dishes: MenuDish[] }>(
      `/api/restaurants/${encodeURIComponent(restaurantId)}/menu?safe_only=${safeOnly}`
    ),

  cart: () => req<{ cart: CartView }>("/api/cart"),
  addToCart: (dish_id: string, quantity = 1, replace_cart = false) =>
    req<{ ok: boolean; cart: CartView }>("/api/cart/items", {
      method: "POST",
      body: JSON.stringify({ dish_id, quantity, replace_cart }),
    }),
  updateCartItem: (dish_id: string, quantity: number) =>
    req<{ ok: boolean; cart: CartView }>(`/api/cart/items/${encodeURIComponent(dish_id)}`, {
      method: "PATCH",
      body: JSON.stringify({ quantity }),
    }),
  clearCart: () => req<{ ok: boolean; cart: CartView }>("/api/cart", { method: "DELETE" }),

  previewOrder: () => req<OrderPreview>("/api/orders/preview", { method: "POST" }),
  placeOrder: (confirmation_id: string, confirm_high_value = false) =>
    req<{ ok: boolean; order: Order }>("/api/orders/place", {
      method: "POST",
      body: JSON.stringify({ confirmation_id, confirm_high_value }),
    }),
  orders: () => req<{ orders: Order[] }>("/api/orders"),
  cancelOrder: (orderId: string) =>
    req<{ ok: boolean; order: Order }>(`/api/orders/${encodeURIComponent(orderId)}/cancel`, { method: "POST" }),
  advanceOrder: (orderId: string) =>
    req<{ ok: boolean; order: Order }>(`/api/orders/${encodeURIComponent(orderId)}/advance`, { method: "POST" }),

  suggestions: () => req<SuggestionBundle>("/api/suggestions"),

  chatHistory: () =>
    req<{
      messages: Array<{
        id: string;
        role: "user" | "assistant";
        content: string;
        meta: Record<string, unknown> | null;
        created_at: number;
      }>;
    }>("/api/chat/history"),
  clearChat: () => req<{ ok: boolean }>("/api/chat/history", { method: "DELETE" }),

  createGroupOrder: (restaurant_id: string, title: string) =>
    req<{ group: GroupOrder }>("/api/group-orders", {
      method: "POST",
      body: JSON.stringify({ restaurant_id, title }),
    }),
  listGroupOrders: () => req<{ groups: GroupOrder[] }>("/api/group-orders"),
  getGroupOrder: (code: string) =>
    req<{ group: GroupOrder; menu: Array<{ id: string; name: string; price: number; veg_type: string; spice_level: number; allergens: string[] }> }>(
      `/api/group-orders/${encodeURIComponent(code)}`
    ),
  addGroupOrderItem: (code: string, participant_name: string, dish_id: string, quantity = 1) =>
    req<{ group: GroupOrder }>(`/api/group-orders/${encodeURIComponent(code)}/items`, {
      method: "POST",
      body: JSON.stringify({ participant_name, dish_id, quantity }),
    }),
  loadGroupOrderToCart: (code: string) =>
    req<{ ok: boolean; cart: CartView; skipped: Array<{ dish_name: string; reason: string }> }>(
      `/api/group-orders/${encodeURIComponent(code)}/load-to-cart`,
      { method: "POST" }
    ),

  async streamChat(
    message: string,
    handlers: {
      onToken: (text: string) => void;
      onToolResult: (trace: ToolTrace) => void;
      onPreview: (preview: OrderPreview) => void;
      onOrder: (order: Order) => void;
      onCart: (cart: CartView) => void;
      onDone: (payload: { reply: string; mode: string; toolTraces: ToolTrace[] }) => void;
      onError: (msg: string) => void;
    }
  ): Promise<void> {
    const token = getToken();
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ message, stream: true }),
    });
    if (!res.ok || !res.body) {
      handlers.onError(`Chat failed (${res.status})`);
      return;
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const chunks = buffer.split("\n\n");
      buffer = chunks.pop() ?? "";
      for (const chunk of chunks) {
        const lines = chunk.split("\n");
        let event = "message";
        let dataRaw = "";
        for (const line of lines) {
          if (line.startsWith("event:")) event = line.slice(6).trim();
          if (line.startsWith("data:")) dataRaw += line.slice(5).trim();
        }
        if (!dataRaw) continue;
        try {
          const data = JSON.parse(dataRaw);
          if (event === "token") handlers.onToken(data.text);
          else if (event === "tool_result") handlers.onToolResult(data);
          else if (event === "preview") handlers.onPreview(data);
          else if (event === "order") handlers.onOrder(data);
          else if (event === "cart") handlers.onCart(data);
          else if (event === "done") handlers.onDone(data);
          else if (event === "error") handlers.onError(data.message ?? "Agent error");
        } catch {
          // ignore malformed SSE chunk
        }
      }
    }
  },
};

export function mapHistoryMessages(
  rows: Array<{ id: string; role: "user" | "assistant"; content: string; meta: Record<string, unknown> | null; created_at: number }>
): ChatMessage[] {
  return rows.map((r) => ({
    id: r.id,
    role: r.role,
    content: r.content,
    toolTraces: (r.meta?.toolTraces as ToolTrace[] | undefined) ?? undefined,
    preview: (r.meta?.preview as OrderPreview | null | undefined) ?? undefined,
    order: (r.meta?.order as Order | null | undefined) ?? undefined,
    mode: typeof r.meta?.mode === "string" ? r.meta.mode : undefined,
    created_at: r.created_at,
  }));
}
