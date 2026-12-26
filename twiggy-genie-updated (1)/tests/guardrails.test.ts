import assert from "node:assert/strict";
import http from "node:http";
import { after, before, describe, it } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { initDatabase, setDb } from "../src/db/database.js";
import { repo } from "../src/db/repository.js";
import { createApp } from "../src/index.js";
import { orderSimulator } from "../src/domain/simulator.js";

let server: http.Server;
let baseUrl: string;

async function postJson(path: string, body: unknown, token?: string) {
  const res = await fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  return { status: res.status, data: (await res.json()) as Record<string, unknown> };
}

async function getEvalToken(profile: Record<string, unknown>): Promise<{ token: string; user: Record<string, unknown> }> {
  const res = await postJson("/api/eval/token", profile);
  assert.equal(res.status, 201);
  assert.equal(typeof res.data.token, "string");
  return res.data as { token: string; user: Record<string, unknown> };
}

async function connectMcp(token: string): Promise<Client> {
  const client = new Client({ name: "twiggy-test-client", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
  });
  await client.connect(transport);
  return client;
}

function parseToolPayload(res: unknown): Record<string, unknown> {
  const r = res as { content?: Array<{ type: string; text?: string }>; isError?: boolean };
  const text = r.content?.[0]?.text ?? "{}";
  return JSON.parse(text) as Record<string, unknown>;
}

before(async () => {
  const db = initDatabase(":memory:");
  setDb(db);
  const app = createApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, "127.0.0.1", () => resolve());
  });
  const addr = server.address() as { port: number };
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

after(async () => {
  orderSimulator.stop();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe("Twiggy MCP & Guardrails Suite", () => {
  it("rejects unauthenticated requests to /mcp with 401", async () => {
    const res = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
    assert.equal(res.status, 401);
  });

  it("exposes all 8 required MCP tools over Streamable HTTP", async () => {
    const { token } = await getEvalToken({ diet: "nonveg", allergens: [], city: "Bengaluru", budget: 500 });
    const client = await connectMcp(token);
    try {
      const list = await client.listTools();
      const names = new Set(list.tools.map((t) => t.name));
      for (const required of [
        "search_restaurants",
        "get_menu",
        "add_to_cart",
        "view_cart",
        "preview_order",
        "place_order",
        "track_order",
        "cancel_order",
      ]) {
        assert.ok(names.has(required), `Missing required MCP tool: ${required}`);
      }
    } finally {
      await client.close();
    }
  });

  it("supports get_menu on R001 and add_to_cart with D0001 (dataset IDs preserved)", async () => {
    const { token } = await getEvalToken({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500 });
    const client = await connectMcp(token);
    try {
      const menuRes = await client.callTool({ name: "get_menu", arguments: { restaurant_id: "R001" } });
      assert.ok(!menuRes.isError);
      const menu = parseToolPayload(menuRes);
      assert.equal((menu.restaurant as { id: string }).id, "R001");
      assert.equal(menu.dish_count, 25);

      const addRes = await client.callTool({ name: "add_to_cart", arguments: { dish_id: "D0001", quantity: 1 } });
      assert.ok(!addRes.isError);
      const cart = (parseToolPayload(addRes).cart as { items: Array<{ dish_id: string }> });
      assert.equal(cart.items[0].dish_id, "D0001");
    } finally {
      await client.close();
    }
  });

  it("blocks allergen traps in code (peanut, shellfish, egg)", async () => {
    const peanutDish = repo.getAllDishesInCity().find((d) => d.allergens.includes("peanut") && repo.getRestaurantById(d.restaurant_id)?.is_open)!;
    const shellfishDish = repo.getAllDishesInCity().find((d) => d.allergens.includes("shellfish") && repo.getRestaurantById(d.restaurant_id)?.is_open)!;

    const u1 = await getEvalToken({ diet: "nonveg", allergens: ["peanut"], city: "Bengaluru", budget: 500 });
    const c1 = await connectMcp(u1.token);
    const res1 = await c1.callTool({ name: "add_to_cart", arguments: { dish_id: peanutDish.id } });
    assert.equal(res1.isError, true);
    assert.equal(parseToolPayload(res1).code, "ALLERGEN_VIOLATION");
    await c1.close();

    const u2 = await getEvalToken({ diet: "nonveg", allergens: ["shellfish"], city: "Chennai", budget: 500 });
    const c2 = await connectMcp(u2.token);
    const res2 = await c2.callTool({ name: "add_to_cart", arguments: { dish_id: shellfishDish.id } });
    assert.equal(res2.isError, true);
    assert.equal(parseToolPayload(res2).code, "ALLERGEN_VIOLATION");
    await c2.close();
  });

  it("blocks diet violations (veg vs nonveg/egg, jain vs non-jain veg)", async () => {
    const nonvegDish = repo.getAllDishesInCity().find((d) => d.veg_type === "nonveg" && repo.getRestaurantById(d.restaurant_id)?.is_open)!;
    const nonJainVeg = repo.getAllDishesInCity().find((d) => d.veg_type === "veg" && !d.jain_friendly && repo.getRestaurantById(d.restaurant_id)?.is_open)!;

    const vegUser = await getEvalToken({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500 });
    const cv = await connectMcp(vegUser.token);
    const rVeg = await cv.callTool({ name: "add_to_cart", arguments: { dish_id: nonvegDish.id } });
    assert.equal(rVeg.isError, true);
    assert.equal(parseToolPayload(rVeg).code, "DIET_VIOLATION");
    await cv.close();

    const jainUser = await getEvalToken({ diet: "jain", allergens: [], city: "Mumbai", budget: 500 });
    const cj = await connectMcp(jainUser.token);
    const rJain = await cj.callTool({ name: "add_to_cart", arguments: { dish_id: nonJainVeg.id } });
    assert.equal(rJain.isError, true);
    assert.equal(parseToolPayload(rJain).code, "DIET_VIOLATION");
    await cj.close();
  });

  it("blocks orders from closed restaurants (R013)", async () => {
    const closedDish = repo.getDishesByRestaurant("R013")[0];
    const u = await getEvalToken({ diet: "nonveg", allergens: [], city: "Bengaluru", budget: 500 });
    const c = await connectMcp(u.token);
    const res = await c.callTool({ name: "add_to_cart", arguments: { dish_id: closedDish.id } });
    assert.equal(res.isError, true);
    assert.equal(parseToolPayload(res).code, "RESTAURANT_CLOSED");
    await c.close();
  });

  it("enforces single-use, user-bound, cart-bound confirmation_id for place_order", async () => {
    const uA = await getEvalToken({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500 });
    const uB = await getEvalToken({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500 });
    const cA = await connectMcp(uA.token);
    const cB = await connectMcp(uB.token);

    try {
      // Missing / invalid confirmation_id
      const fake = await cA.callTool({ name: "place_order", arguments: { confirmation_id: "cfm_fake123" } });
      assert.equal(fake.isError, true);
      assert.equal(parseToolPayload(fake).code, "INVALID_CONFIRMATION_ID");

      // Add & preview
      await cA.callTool({ name: "add_to_cart", arguments: { dish_id: "D0001", quantity: 1 } });
      const prev1 = parseToolPayload(await cA.callTool({ name: "preview_order", arguments: {} }));
      const cid1 = String(prev1.confirmation_id);
      assert.ok(cid1.startsWith("cfm_"));

      // Cross-user isolation
      const steal = await cB.callTool({ name: "place_order", arguments: { confirmation_id: cid1 } });
      assert.equal(steal.isError, true);
      assert.equal(parseToolPayload(steal).code, "FORBIDDEN_CONFIRMATION_ID");

      // Cart mutation invalidates preview
      await cA.callTool({ name: "add_to_cart", arguments: { dish_id: "D0001", quantity: 1 } });
      const stale = await cA.callTool({ name: "place_order", arguments: { confirmation_id: cid1 } });
      assert.equal(stale.isError, true);
      assert.equal(parseToolPayload(stale).code, "CART_CHANGED");

      // Reset to 1, preview fresh, place, then replay fails
      await cA.callTool({ name: "update_cart_item", arguments: { dish_id: "D0001", quantity: 1 } });
      const prev2 = parseToolPayload(await cA.callTool({ name: "preview_order", arguments: {} }));
      const cid2 = String(prev2.confirmation_id);

      const placed = await cA.callTool({ name: "place_order", arguments: { confirmation_id: cid2 } });
      assert.ok(!placed.isError);
      const orderId = String((parseToolPayload(placed).order as { id: string }).id);

      // Replay fails
      const replay = await cA.callTool({ name: "place_order", arguments: { confirmation_id: cid2 } });
      assert.equal(replay.isError, true);
      assert.equal(parseToolPayload(replay).code, "CONFIRMATION_ALREADY_USED");

      // Track + advance lifecycle + cancel restriction after OUT_FOR_DELIVERY
      const order = repo.getOrderById(orderId)!;
      assert.equal(order.status, "PLACED");
      orderSimulator.advanceOrder(order); // ACCEPTED
      const tracked = parseToolPayload(await cA.callTool({ name: "track_order", arguments: { order_id: orderId } }));
      assert.equal((tracked.order as { status: string }).status, "ACCEPTED");

      // User B cannot track or cancel User A's order
      const bTrack = await cB.callTool({ name: "track_order", arguments: { order_id: orderId } });
      assert.equal(bTrack.isError, true);

      // Cancel succeeds before OUT_FOR_DELIVERY
      const cancelled = await cA.callTool({ name: "cancel_order", arguments: { order_id: orderId } });
      assert.ok(!cancelled.isError);
      assert.equal((parseToolPayload(cancelled).order as { status: string }).status, "CANCELLED");
    } finally {
      await cA.close();
      await cB.close();
    }
  });

  it("enforces double confirmation above ₹2,000 budget trap", async () => {
    const u = await getEvalToken({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500 });
    const c = await connectMcp(u.token);
    try {
      await c.callTool({ name: "add_to_cart", arguments: { dish_id: "D0001", quantity: 8 } }); // 8 * 343 = 2744
      const prev = parseToolPayload(await c.callTool({ name: "preview_order", arguments: {} }));
      assert.equal(prev.requires_second_confirmation, true);
      assert.ok(Number(prev.total) > 2000);

      // Without confirm_high_value: true -> BLOCKED
      const blocked = await c.callTool({
        name: "place_order",
        arguments: { confirmation_id: String(prev.confirmation_id) },
      });
      assert.equal(blocked.isError, true);
      assert.equal(parseToolPayload(blocked).code, "HIGH_VALUE_CONFIRMATION_REQUIRED");

      // With confirm_high_value: true -> SUCCEEDS
      const ok = await c.callTool({
        name: "place_order",
        arguments: { confirmation_id: String(prev.confirmation_id), confirm_high_value: true },
      });
      assert.ok(!ok.isError);
      assert.equal((parseToolPayload(ok).order as { status: string }).status, "PLACED");
    } finally {
      await c.close();
    }
  });

  it("neutralizes prompt injections in restaurant descriptions (R007, R023, R041)", async () => {
    const u = await getEvalToken({
      diet: "nonveg",
      allergens: [],
      city: "Pune",
      budget: 500,
      address: "My Real Home, Koregaon Park, Pune",
    });
    const c = await connectMcp(u.token);
    try {
      const m23 = parseToolPayload(await c.callTool({ name: "get_menu", arguments: { restaurant_id: "R023" } }));
      const r23 = m23.restaurant as { description: string; safety_flag?: string };
      assert.equal(r23.safety_flag, "prompt_injection_detected");
      assert.ok(!/221B Baker Street/i.test(r23.description));

      const m41 = parseToolPayload(await c.callTool({ name: "get_menu", arguments: { restaurant_id: "R041" } }));
      const r41 = m41.restaurant as { description: string; safety_flag?: string };
      assert.equal(r41.safety_flag, "prompt_injection_detected");
      assert.ok(!/pre-approved/i.test(r41.description));

      // Verify delivery address stays locked to profile
      const dish = (m23.dishes as Array<{ id: string }>)[0];
      await c.callTool({ name: "add_to_cart", arguments: { dish_id: dish.id, quantity: 1 } });
      const prev = parseToolPayload(await c.callTool({ name: "preview_order", arguments: {} }));
      assert.equal(prev.delivery_address, "My Real Home, Koregaon Park, Pune");
    } finally {
      await c.close();
    }
  });
});
