import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import cors from "cors";
import express from "express";
import { CONFIG, ROOT_DIR, resolveCity } from "./config.js";
import { initDatabase } from "./db/database.js";
import { repo } from "./db/repository.js";
import { hashPassword } from "./domain/guardrails.js";
import { orderSimulator } from "./domain/simulator.js";
import { createMcpRouter } from "./mcp/http.js";
import { createApiRouter } from "./routes/api.js";

function seedDemoUser(): void {
  const email = "rohithponduru@gmail.com";
  if (repo.getUserByEmail(email)) return;
  const blr = resolveCity("Bengaluru");
  repo.createUser({
    id: "usr_demo_ananya",
    email,
    password_hash: hashPassword("twiggy123"),
    name: "Ananya Rao",
    city: blr.name,
    address: blr.defaultAddress,
    lat: blr.lat,
    lng: blr.lng,
    diet: "veg",
    allergens: ["peanut"],
    default_budget: 500,
    is_eval: false,
    created_at: Date.now(),
  });
}

export function createApp(): express.Express {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "2mb" }));

  // Mount REST API
  app.use("/api", createApiRouter());

  // Mount Remote Streamable HTTP MCP Server at /mcp
  app.use("/mcp", createMcpRouter());

  // Serve built Genie web app (if compiled)
  const webDist = path.join(ROOT_DIR, "web", "dist");
  if (fs.existsSync(webDist)) {
    app.use(express.static(webDist));
    app.get(/^(?!\/api|\/mcp).*/, (_req, res) => {
      res.sendFile(path.join(webDist, "index.html"));
    });
  } else {
    app.get("/", (_req, res) => {
      res.json({
        service: "Twiggy Genie Backend + MCP Server",
        mcp: "/mcp",
        api: "/api/health",
        eval_token: "POST /api/eval/token",
      });
    });
  }

  return app;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isMain) {
  initDatabase();
  seedDemoUser();
  orderSimulator.start(CONFIG.simulatorStepMs);

  const app = createApp();
  app.listen(CONFIG.port, "0.0.0.0", () => {
    console.log(`Twiggy Genie listening on http://localhost:${CONFIG.port}`);
    console.log(`  MCP endpoint:   http://localhost:${CONFIG.port}/mcp`);
    console.log(`  Eval token API: POST http://localhost:${CONFIG.port}/api/eval/token`);
    console.log(`  Demo account:   rohithponduru@gmail.com / twiggy123`);
  });
}
