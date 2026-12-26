import crypto from "node:crypto";
import express, { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { CITIES, CONFIG, resolveCity } from "../config.js";
import { repo, toPublicUser, UserRecord } from "../db/repository.js";
import { detectLlmConfig } from "../agent/llm.js";
import { runGenieTurn } from "../agent/genie.js";
import {
  addDishToCart,
  buildCartView,
  cancelUserOrder,
  clearUserCart,
  getMenuForUser,
  placeUserOrder,
  previewUserOrder,
  searchRestaurantsForUser,
  trackUserOrder,
  updateCartItemQuantity,
} from "../domain/commerce.js";
import {
  generateOpaqueToken,
  GuardrailError,
  hashPassword,
  hashToken,
  normalizeAllergens,
  normalizeDiet,
  verifyPassword,
} from "../domain/guardrails.js";
import { orderSimulator } from "../domain/simulator.js";
import { getSuggestionsForUser } from "../domain/suggestions.js";
import { extractBearerToken, resolveUserFromRequest } from "../mcp/http.js";

interface AuthedRequest extends Request {
  user?: UserRecord;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  let user = resolveUserFromRequest(req);
  // Allow EventSource SSE auth via ?token=... query param on stream endpoints only
  if (!user && req.path.endsWith("/stream") && typeof req.query.token === "string") {
    user = repo.getUserByTokenHash(hashToken(req.query.token));
  }
  if (!user) {
    res.status(401).json({ error: "UNAUTHORIZED", message: "Please sign in or provide a valid Bearer token." });
    return;
  }
  req.user = user;
  next();
}

function handleError(res: Response, err: unknown): void {
  if (err instanceof GuardrailError) {
    res.status(err.status).json({ error: err.code, message: err.message, details: err.details ?? {} });
    return;
  }
  if (err instanceof z.ZodError) {
    res.status(400).json({ error: "VALIDATION_ERROR", message: err.errors.map((e) => e.message).join("; "), issues: err.errors });
    return;
  }
  console.error("[API] unexpected error:", err);
  res.status(500).json({ error: "INTERNAL_ERROR", message: err instanceof Error ? err.message : "Unexpected error" });
}

function issueToken(userId: string, label: string, ttlMs?: number): string {
  const token = generateOpaqueToken("twg");
  repo.createSession(hashToken(token), userId, label, ttlMs ? Date.now() + ttlMs : null);
  return token;
}

export function createApiRouter(): express.Router {
  const router = express.Router();

  // Health & metadata
  router.get("/health", (_req, res) => {
    const llm = detectLlmConfig();
    res.json({
      ok: true,
      service: "twiggy-genie",
      mcp_endpoint: "/mcp",
      cities: Object.values(CITIES).map((c) => c.name),
      agent_mode: llm ? `llm:${llm.provider}:${llm.model}` : "local-planner",
      simulator_step_ms: CONFIG.simulatorStepMs,
      high_value_threshold_inr: CONFIG.highValueThresholdInr,
    });
  });

  // =========================================================================
  // REQUIRED AUTOMATED-TEST CONTRACT: POST /api/eval/token
  // =========================================================================
  const evalTokenSchema = z.object({
    diet: z.string().optional().default("nonveg"),
    allergens: z.array(z.string()).optional().default([]),
    city: z.string().optional().default("Bengaluru"),
    budget: z.number().positive().optional().default(500),
    address: z.string().optional(),
    name: z.string().optional(),
  });

  router.post("/eval/token", (req, res) => {
    try {
      const parsed = evalTokenSchema.parse(req.body ?? {});
      const cityInfo = resolveCity(parsed.city);
      const id = `usr_eval_${crypto.randomBytes(6).toString("hex")}`;
      const user: UserRecord = {
        id,
        email: `${id}@eval.twiggy.local`,
        password_hash: hashPassword(crypto.randomBytes(16).toString("hex")),
        name: parsed.name ?? `Eval User (${parsed.diet})`,
        city: cityInfo.name,
        address: parsed.address?.trim() || cityInfo.defaultAddress,
        lat: cityInfo.lat,
        lng: cityInfo.lng,
        diet: normalizeDiet(parsed.diet),
        allergens: normalizeAllergens(parsed.allergens),
        default_budget: Math.round(parsed.budget),
        is_eval: true,
        created_at: Date.now(),
      };
      repo.createUser(user);
      const token = issueToken(user.id, "eval-token", 24 * 60 * 60 * 1000);
      res.status(201).json({
        token,
        user: toPublicUser(user),
      });
    } catch (err) {
      handleError(res, err);
    }
  });

  // =========================================================================
  // M1: AUTH & PROFILE
  // =========================================================================
  const signupSchema = z.object({
    email: z.string().email(),
    password: z.string().min(6, "Password must be at least 6 characters"),
    name: z.string().min(1).max(80),
    city: z.string().optional().default("Bengaluru"),
    address: z.string().optional(),
    diet: z.string().optional().default("veg"),
    allergens: z.array(z.string()).optional().default([]),
    default_budget: z.number().positive().max(100000).optional().default(500),
  });

  router.post("/auth/signup", (req, res) => {
    try {
      const data = signupSchema.parse(req.body);
      if (repo.getUserByEmail(data.email)) {
        res.status(409).json({ error: "EMAIL_EXISTS", message: "An account with this email already exists." });
        return;
      }
      const cityInfo = resolveCity(data.city);
      const user: UserRecord = {
        id: `usr_${crypto.randomBytes(6).toString("hex")}`,
        email: data.email.toLowerCase(),
        password_hash: hashPassword(data.password),
        name: data.name.trim(),
        city: cityInfo.name,
        address: data.address?.trim() || cityInfo.defaultAddress,
        lat: cityInfo.lat,
        lng: cityInfo.lng,
        diet: normalizeDiet(data.diet),
        allergens: normalizeAllergens(data.allergens),
        default_budget: Math.round(data.default_budget),
        is_eval: false,
        created_at: Date.now(),
      };
      repo.createUser(user);
      const token = issueToken(user.id, "web-signup");
      res.status(201).json({ token, user: toPublicUser(user) });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post("/auth/login", (req, res) => {
    try {
      const schema = z.object({ email: z.string().email(), password: z.string().min(1) });
      const data = schema.parse(req.body);
      const user = repo.getUserByEmail(data.email);
      if (!user || !verifyPassword(data.password, user.password_hash)) {
        res.status(401).json({ error: "INVALID_CREDENTIALS", message: "Invalid email or password." });
        return;
      }
      const token = issueToken(user.id, "web-login");
      res.json({ token, user: toPublicUser(user) });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post("/auth/logout", requireAuth, (req: AuthedRequest, res) => {
    const token = extractBearerToken(req);
    if (token) repo.deleteSession(hashToken(token));
    res.json({ ok: true });
  });

  router.get("/auth/me", requireAuth, (req: AuthedRequest, res) => {
    res.json({ user: toPublicUser(req.user!) });
  });

  router.put("/auth/profile", requireAuth, (req: AuthedRequest, res) => {
    try {
      const schema = z.object({
        name: z.string().min(1).max(80).optional(),
        city: z.string().optional(),
        address: z.string().min(3).max(240).optional(),
        diet: z.string().optional(),
        allergens: z.array(z.string()).optional(),
        default_budget: z.number().positive().max(100000).optional(),
      });
      const data = schema.parse(req.body);
      const patch: Parameters<typeof repo.updateUserProfile>[1] = {};
      if (data.name !== undefined) patch.name = data.name.trim();
      if (data.city !== undefined) {
        const cityInfo = resolveCity(data.city);
        patch.city = cityInfo.name;
        patch.lat = cityInfo.lat;
        patch.lng = cityInfo.lng;
        if (data.address === undefined) patch.address = cityInfo.defaultAddress;
      }
      if (data.address !== undefined) patch.address = data.address.trim();
      if (data.diet !== undefined) patch.diet = normalizeDiet(data.diet);
      if (data.allergens !== undefined) patch.allergens = normalizeAllergens(data.allergens);
      if (data.default_budget !== undefined) patch.default_budget = Math.round(data.default_budget);

      const updated = repo.updateUserProfile(req.user!.id, patch)!;
      res.json({ user: toPublicUser(updated) });
    } catch (err) {
      handleError(res, err);
    }
  });

  // =========================================================================
  // M2: RESTAURANTS & MENUS
  // =========================================================================
  router.get("/restaurants", requireAuth, (req: AuthedRequest, res) => {
    try {
      const q = req.query;
      const result = searchRestaurantsForUser(req.user!, {
        query: typeof q.query === "string" ? q.query : undefined,
        city: typeof q.city === "string" ? q.city : undefined,
        cuisine: typeof q.cuisine === "string" ? q.cuisine : undefined,
        veg_only: q.veg_only === "true",
        diet: typeof q.diet === "string" ? normalizeDiet(q.diet) : undefined,
        min_rating: q.min_rating ? Number(q.min_rating) : undefined,
        max_price: q.max_price ? Number(q.max_price) : undefined,
        max_eta: q.max_eta ? Number(q.max_eta) : undefined,
        min_spice: q.min_spice ? Number(q.min_spice) : undefined,
        max_spice: q.max_spice ? Number(q.max_spice) : undefined,
        open_only: q.open_only === "true",
        sort: q.sort === "eta" || q.sort === "price" || q.sort === "rating" ? q.sort : undefined,
        limit: q.limit ? Number(q.limit) : 40,
      });
      res.json(result);
    } catch (err) {
      handleError(res, err);
    }
  });

  router.get("/restaurants/:id", requireAuth, (req: AuthedRequest, res) => {
    try {
      res.json(getMenuForUser(req.user!, String(req.params.id)));
    } catch (err) {
      handleError(res, err);
    }
  });

  router.get("/restaurants/:id/menu", requireAuth, (req: AuthedRequest, res) => {
    try {
      const q = req.query;
      res.json(
        getMenuForUser(req.user!, String(req.params.id), {
          query: typeof q.query === "string" ? q.query : undefined,
          safe_only: q.safe_only === "true",
          max_price: q.max_price ? Number(q.max_price) : undefined,
          min_spice: q.min_spice ? Number(q.min_spice) : undefined,
          max_spice: q.max_spice ? Number(q.max_spice) : undefined,
          max_eta: q.max_eta ? Number(q.max_eta) : undefined,
        })
      );
    } catch (err) {
      handleError(res, err);
    }
  });

  // =========================================================================
  // CART
  // =========================================================================
  router.get("/cart", requireAuth, (req: AuthedRequest, res) => {
    res.json({ cart: buildCartView(req.user!) });
  });

  router.post("/cart/items", requireAuth, (req: AuthedRequest, res) => {
    try {
      const schema = z.object({
        dish_id: z.string(),
        quantity: z.number().int().min(1).max(50).optional().default(1),
        replace_cart: z.boolean().optional().default(false),
      });
      const data = schema.parse(req.body);
      const cart = addDishToCart(req.user!, data.dish_id, data.quantity, {
        replaceRestaurant: data.replace_cart,
        mode: "increment",
      });
      res.json({ ok: true, cart });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.patch("/cart/items/:dishId", requireAuth, (req: AuthedRequest, res) => {
    try {
      const schema = z.object({ quantity: z.number().int().min(0).max(50) });
      const data = schema.parse(req.body);
      const cart = updateCartItemQuantity(req.user!, String(req.params.dishId), data.quantity);
      res.json({ ok: true, cart });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.delete("/cart/items/:dishId", requireAuth, (req: AuthedRequest, res) => {
    try {
      const cart = updateCartItemQuantity(req.user!, String(req.params.dishId), 0);
      res.json({ ok: true, cart });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.delete("/cart", requireAuth, (req: AuthedRequest, res) => {
    res.json({ ok: true, cart: clearUserCart(req.user!) });
  });

  // =========================================================================
  // ORDERS & LIVE SSE TRACKING (G3)
  // =========================================================================
  router.get("/orders", requireAuth, (req: AuthedRequest, res) => {
    res.json({ orders: repo.listOrdersByUser(req.user!.id, 30) });
  });

  router.post("/orders/preview", requireAuth, (req: AuthedRequest, res) => {
    try {
      res.json(previewUserOrder(req.user!));
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post("/orders/place", requireAuth, (req: AuthedRequest, res) => {
    try {
      const schema = z.object({
        confirmation_id: z.string(),
        confirm_high_value: z.boolean().optional().default(false),
      });
      const data = schema.parse(req.body);
      const order = placeUserOrder(req.user!, data.confirmation_id, data.confirm_high_value);
      res.status(201).json({ ok: true, order });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.get("/orders/:id", requireAuth, (req: AuthedRequest, res) => {
    try {
      res.json({ order: trackUserOrder(req.user!, String(req.params.id)) });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post("/orders/:id/cancel", requireAuth, (req: AuthedRequest, res) => {
    try {
      res.json({ ok: true, order: cancelUserOrder(req.user!, String(req.params.id)) });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post("/orders/:id/advance", requireAuth, (req: AuthedRequest, res) => {
    try {
      const order = trackUserOrder(req.user!, String(req.params.id));
      const next = orderSimulator.advanceOrder(order);
      res.json({ ok: true, order: next });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.get("/orders/:id/stream", requireAuth, (req: AuthedRequest, res) => {
    try {
      const order = trackUserOrder(req.user!, String(req.params.id));
      res.setHeader("Content-Type", "text/event-stream");
      res.setHeader("Cache-Control", "no-cache");
      res.setHeader("Connection", "keep-alive");
      res.flushHeaders?.();

      const send = (payload: unknown) => {
        res.write(`event: status\ndata: ${JSON.stringify(payload)}\n\n`);
      };
      send(order);

      const onUpdate = (updated: unknown) => {
        send(updated);
      };
      orderSimulator.on(`order:${order.id}`, onUpdate);

      const keepAlive = setInterval(() => {
        res.write(": ping\n\n");
      }, 15_000);

      req.on("close", () => {
        clearInterval(keepAlive);
        orderSimulator.off(`order:${order.id}`, onUpdate);
      });
    } catch (err) {
      handleError(res, err);
    }
  });

  // =========================================================================
  // SUGGESTIONS (G2 Preference Memory + Time-of-Day/Weather Bonus)
  // =========================================================================
  router.get("/suggestions", requireAuth, (req: AuthedRequest, res) => {
    res.json(getSuggestionsForUser(req.user!));
  });

  // =========================================================================
  // M4 + G1: GENIE STREAMING CHAT (SSE)
  // =========================================================================
  router.get("/chat/history", requireAuth, (req: AuthedRequest, res) => {
    res.json({ messages: repo.getChatHistory(req.user!.id, 50) });
  });

  router.delete("/chat/history", requireAuth, (req: AuthedRequest, res) => {
    repo.clearChatHistory(req.user!.id);
    res.json({ ok: true });
  });

  router.post("/chat", requireAuth, async (req: AuthedRequest, res) => {
    const schema = z.object({ message: z.string().min(1).max(1000) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "VALIDATION_ERROR", message: "Message cannot be empty." });
      return;
    }

    const wantsStream = req.headers.accept?.includes("text/event-stream") || req.body?.stream !== false;
    if (!wantsStream) {
      const result = await runGenieTurn(req.user!, parsed.data.message);
      res.json(result);
      return;
    }

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();

    const sendEvent = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      const result = await runGenieTurn(req.user!, parsed.data.message, {
        persistHistory: true,
        onEvent: sendEvent,
      });
      sendEvent("done", result);
      res.end();
    } catch (err) {
      sendEvent("error", { message: err instanceof Error ? err.message : "Agent error" });
      res.end();
    }
  });

  // =========================================================================
  // BONUS: GROUP ORDERS (Shared link where friends add items)
  // =========================================================================
  router.post("/group-orders", requireAuth, (req: AuthedRequest, res) => {
    try {
      const schema = z.object({
        restaurant_id: z.string(),
        title: z.string().min(1).max(80).optional().default("Team Lunch"),
      });
      const data = schema.parse(req.body);
      const rest = repo.getRestaurantById(data.restaurant_id);
      if (!rest) {
        res.status(404).json({ error: "RESTAURANT_NOT_FOUND", message: "Restaurant not found." });
        return;
      }
      if (!rest.is_open) {
        res.status(400).json({ error: "RESTAURANT_CLOSED", message: `${rest.name} is currently closed.` });
        return;
      }
      const code = crypto.randomBytes(3).toString("hex").toUpperCase();
      const group = repo.createGroupOrder({
        code,
        host_user_id: req.user!.id,
        restaurant_id: rest.id,
        restaurant_name: rest.name,
        title: data.title,
        status: "OPEN",
        created_at: Date.now(),
      });
      res.status(201).json({ group });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.get("/group-orders", requireAuth, (req: AuthedRequest, res) => {
    res.json({ groups: repo.listGroupOrdersByHost(req.user!.id) });
  });

  // Public read by code so friends opening the shared link can view and join
  router.get("/group-orders/:code", (req, res) => {
    const group = repo.getGroupOrder(String(req.params.code));
    if (!group) {
      res.status(404).json({ error: "GROUP_NOT_FOUND", message: "Group order link not found." });
      return;
    }
    const dishes = repo.getDishesByRestaurant(group.restaurant_id);
    res.json({ group, menu: dishes });
  });

  router.post("/group-orders/:code/items", (req, res) => {
    try {
      const group = repo.getGroupOrder(String(req.params.code));
      if (!group) {
        res.status(404).json({ error: "GROUP_NOT_FOUND", message: "Group order link not found." });
        return;
      }
      const schema = z.object({
        participant_name: z.string().min(1).max(40),
        dish_id: z.string(),
        quantity: z.number().int().min(1).max(10).optional().default(1),
      });
      const data = schema.parse(req.body);
      const dish = repo.getDishById(data.dish_id);
      if (!dish || dish.restaurant_id !== group.restaurant_id) {
        res.status(400).json({ error: "INVALID_DISH", message: "Dish must belong to the group order restaurant." });
        return;
      }
      repo.addGroupOrderItem({
        id: `gi_${crypto.randomBytes(5).toString("hex")}`,
        group_code: group.code,
        participant_name: data.participant_name.trim(),
        dish_id: dish.id,
        dish_name: dish.name,
        unit_price: dish.price,
        quantity: data.quantity,
        created_at: Date.now(),
      });
      res.status(201).json({ group: repo.getGroupOrder(group.code) });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post("/group-orders/:code/load-to-cart", requireAuth, (req: AuthedRequest, res) => {
    try {
      const group = repo.getGroupOrder(String(req.params.code));
      if (!group) {
        res.status(404).json({ error: "GROUP_NOT_FOUND", message: "Group order not found." });
        return;
      }
      clearUserCart(req.user!);
      const skipped: Array<{ dish_name: string; reason: string }> = [];
      for (const item of group.items) {
        try {
          addDishToCart(req.user!, item.dish_id, item.quantity, { mode: "increment" });
        } catch (err) {
          skipped.push({
            dish_name: item.dish_name,
            reason: err instanceof Error ? err.message : "Blocked by guardrail",
          });
        }
      }
      res.json({ ok: true, cart: buildCartView(req.user!), skipped });
    } catch (err) {
      handleError(res, err);
    }
  });

  return router;
}
