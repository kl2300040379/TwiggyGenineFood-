import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import express, { Request, Response } from "express";
import { repo, UserRecord } from "../db/repository.js";
import { hashToken } from "../domain/guardrails.js";
import { createTwiggyMcpServer } from "./server.js";

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header) return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

export function resolveUserFromRequest(req: Request): UserRecord | null {
  const token = extractBearerToken(req);
  if (!token) return null;
  return repo.getUserByTokenHash(hashToken(token));
}

export function createMcpRouter(): express.Router {
  const router = express.Router();

  router.all("/", async (req: Request, res: Response) => {
    const user = resolveUserFromRequest(req);
    if (!user) {
      res.status(401).json({
        jsonrpc: "2.0",
        error: {
          code: -32001,
          message: "Unauthorized: provide a valid Bearer token from /api/auth/login or POST /api/eval/token.",
        },
        id: null,
      });
      return;
    }

    if (req.method === "GET" || req.method === "DELETE") {
      // Stateless Streamable HTTP endpoint accepts POST JSON-RPC requests;
      // return 405 cleanly per MCP spec for unsolicited SSE GET / session DELETE.
      res.status(405).json({
        jsonrpc: "2.0",
        error: { code: -32000, message: "Method not allowed in stateless Streamable HTTP mode. Use POST /mcp." },
        id: null,
      });
      return;
    }

    try {
      const server = createTwiggyMcpServer(user);
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
      });

      res.on("close", () => {
        void transport.close();
        void server.close();
      });

      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (err) {
      console.error("[MCP] request error:", err);
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: "2.0",
          error: { code: -32603, message: "Internal MCP server error" },
          id: null,
        });
      }
    }
  });

  return router;
}
