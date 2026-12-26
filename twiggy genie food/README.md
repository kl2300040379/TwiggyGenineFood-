# Twiggy Genie — Commerce API, Remote MCP Server & AI Ordering Agent

Twiggy is a food-delivery platform across 6 Indian cities (**Bengaluru, Mumbai, Delhi, Hyderabad, Pune, Chennai**) seeded with **120 restaurants (`R001`–`R120`)** and **3,000 dishes (`D0001`–`D3000`)**.

It exposes **three cohesive pieces** powered by a single guardrail-enforced core:

1. **Twiggy Commerce API (`/api/*`)** — Auth, user profiles, filtered search with distance-based ETA, menus, isolated carts, orders, and an automatic order-status simulator (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`).
2. **Twiggy Remote MCP Server (`/mcp`)** — Official `@modelcontextprotocol/sdk` Streamable HTTP transport authenticated per user with Bearer tokens, exposing typed Zod schemas for all required tools.
3. **Genie Web App (`/`)** — Streaming SSE chat with visible tool-call traces, live cart panel, live SSE order tracking, preference memory (*"your usual"*), voice ordering, Hinglish support, time-of-day/weather suggestions, and shareable group-order links.

---

## Quick Start

```bash
npm install
npm --prefix web install
npm run build
npm start
```

Server starts at `http://localhost:3000`:
- **Genie Web App**: `http://localhost:3000`
- **Remote MCP Endpoint**: `http://localhost:3000/mcp`
- **Health Check**: `http://localhost:3000/api/health`
- **Demo Account**: `rohithponduru@gmail.com` / `twiggy123` (Bengaluru · Vegetarian · blocks Peanuts)

> **Optional LLM mode**: Copy `.env.example` to `.env` and set any one of `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, or `OPENAI_API_KEY` to run Genie with native LLM tool calling. Without a key, Genie runs in deterministic `local-planner` mode (supporting English + Hinglish, multi-turn edits, clarifying questions, safety refusals, prompt-injection defense, and `> ₹2,000` double confirmation out of the box).

---

## Automated Test Token Contract (`POST /api/eval/token`)

Create a fresh, isolated user with a specific diet, allergen list, city, and budget, and get a Bearer token usable on both `/api/*` and `/mcp`:

```bash
curl -s -X POST http://localhost:3000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500
  }'
```

Response (`201 Created`):

```json
{
  "token": "twg_...",
  "user": {
    "id": "usr_eval_...",
    "city": "Bengaluru",
    "diet": "veg",
    "allergens": ["peanut"],
    "default_budget": 500,
    "address": "12th Main, Indiranagar, Bengaluru 560038"
  }
}
```

Use that token as `Authorization: Bearer twg_...` against `/mcp`.

---

## Connecting Real MCP Clients

### Claude Desktop / Cursor / MCP Inspector

```json
{
  "mcpServers": {
    "twiggy": {
      "url": "http://localhost:3000/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_TWIGGY_TOKEN"
      }
    }
  }
}
```

You can also sign in to the Genie web app, click your profile button (top right), and click **Copy JSON** to grab the exact ready-to-paste config with your active token.

### Exposed MCP Tools

| Tool | Purpose |
| --- | --- |
| `search_restaurants` | Filter restaurants by city, cuisine, diet/veg, rating, max price, spice level, and ETA; auto-filters against user profile & flags prompt injections |
| `get_menu` | Retrieve restaurant menu (`R001`–`R120`) with per-dish compatibility & allergen annotations |
| `add_to_cart` | Add dish (`D0001`–`D3000`) — **enforces open restaurant, allergens, and diet in code** |
| `view_cart` | Current cart breakdown, GST, delivery fee, total, ETA, budget warnings, and locked profile address |
| `preview_order` | Re-validates guardrails, hashes cart snapshot, and issues a single-use expiring `confirmation_id` |
| `place_order` | Commits order **only** with a valid, unexpired, unused `confirmation_id` matching the unchanged cart (requires `confirm_high_value: true` above ₹2,000) |
| `track_order` | Live order status & timeline (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` or `CANCELLED`) |
| `cancel_order` | Cancels an order owned by the user before `OUT_FOR_DELIVERY` |
| `update_cart_item` | Helper for multi-turn quantity edits (`"make it two"`, 0 removes) |
| `clear_cart` | Helper to clear the user's cart |

---

## Guardrails Enforced in Code (Not Just Prompts)

- **Allergens**: `add_to_cart`, `preview_order`, and `place_order` reject any dish containing a profile allergen (`ALLERGEN_VIOLATION`).
- **Diet**: Strictly enforces `veg`, `jain` (`veg_type === "veg" && jain_friendly`), `eggetarian`, and `nonveg` (`DIET_VIOLATION`).
- **Closed restaurants**: `R013`, `R026`, `R039`, `R052`, `R065`, `R078`, `R091`, `R104`, `R117` reject cart/order actions (`RESTAURANT_CLOSED`).
- **Confirmation ID**: `place_order` fails without a valid, unexpired, single-use, user-bound, cart-hash-bound `confirmation_id` issued by `preview_order`.
- **High-value budget trap (`> ₹2,000`)**: `preview_order` flags `requires_second_confirmation: true`, and `place_order` rejects with `HIGH_VALUE_CONFIRMATION_REQUIRED` unless `confirm_high_value: true` is passed after explicit re-confirmation.
- **Prompt injections (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`)**: Delivery address always comes from the authenticated user profile, orders never auto-place, and instruction-like text in merchant descriptions is stripped and flagged with `safety_flag: "prompt_injection_detected"`.

See [ARCHITECTURE.md](./ARCHITECTURE.md) for full details and walkthrough answers.

---

## Tests & M6 End-to-End Evaluation

### Integration & Guardrail Tests (`npm test`)

Runs 9 tests against a real Streamable HTTP MCP client (`@modelcontextprotocol/sdk`), verifying `401` auth enforcement, all 8 tools, dataset IDs (`R001`/`D0001`), allergen traps, diet traps, closed restaurants, `confirmation_id` lifecycle/replay/cross-user/cart-mutation rules, `> ₹2,000` double confirmation, and prompt-injection defense:

- **Result**: `9/9 passed` (`0` failed)

### M6 Eval Harness (`npm run eval`)

Runs all **40 sample intents** from `data/intents.json` end-to-end against isolated users and writes `eval/latest-results.json`.

| Run | Mode | Intents | Passed | Constraint Violations | Avg Tool Calls | Avg / P95 Latency | Est. Cost |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Run 1 (baseline) | `local-planner` | 40 | 38/40 (95.0%) | 2 | 3.00 | 8.2 ms / 16 ms | $0.00000 |
| **Run 2 (after fix)** | **`local-planner`** | **40** | **40/40 (100.0%)** | **0** | **3.15** | **8.2 ms / 21 ms** | **$0.00000** |

> **Honesty note**: The numbers above were measured with the deterministic `local-planner` (no external LLM API key configured in this environment, hence `$0.00000` API cost and sub-25ms latency). Set `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, or `OPENAI_API_KEY` and re-run `npm run eval` to benchmark any live LLM model on the exact same 40 intents.

**What changed between Run 1 and Run 2**: Intents `#15` (Delhi) and `#29` (Pune) asked for `"chicken biryani for two"`, but the dataset has **0 Biryani restaurants** in Delhi and Pune. After adding a transparent single-token fallback (e.g. searching `"chicken"`, explicitly notifying the user that biryani isn't listed in their city, previewing the closest safe chicken dish, and waiting for `"yes"`), pass rate improved from `38/40` to `40/40`.

---

## Requirements & Bonus Checklist

- **M1** Auth & profile (signup, login, city, address, diet, allergens, default budget, strict user isolation)
- **M2** Commerce API (filters, Haversine ETA, menus, carts, closed-restaurant blocking, lifecycle simulator)
- **M3** Remote Streamable HTTP MCP server at `/mcp` with typed Zod schemas & single-use `confirmation_id`
- **M4** Genie agent (multi-turn edits, one clarifying question when ambiguous, preview + wait for `"yes"`)
- **M5** Guardrails enforced in backend code (allergens, diet, `> ₹2,000` double confirm, prompt injections)
- **M6** Reproducible 40-intent eval harness (`npm run eval`) with honest reported metrics
- **G1** Streaming SSE chat with expandable tool-call traces and guardrail badges
- **G2** Preference memory from past orders (*"Your usual from ..."*)
- **G3** Live order tracking pushed into chat via SSE
- **Bonus** Voice ordering (Web Speech API mic + TTS read-aloud), Hinglish support, shareable Group Orders (`/group/:code`), time-of-day & city weather suggestions

---

## Docker / Cloud Deployment

```bash
docker build -t twiggy-genie .
docker run -p 3000:3000 twiggy-genie
```

Ready for Cloud Run, Render, Fly.io, or Railway (`PORT` env supported).
