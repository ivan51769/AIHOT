// /api/hub/status: read-only run status for the enterprise hub's admin panel. The hub's server calls it with
// HUB_STATUS_KEY in the X-Hub-Status-Key header; there is no session, and without a key of 16+ characters
// every request is refused.
import type { FastifyInstance } from "fastify";
import { loadHubStatus } from "@aihot/backend/site/hub-status";

export function registerHubStatus(app: FastifyInstance) {
  app.get("/api/hub/status", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const status = await loadHubStatus(String(req.headers["x-hub-status-key"] ?? ""));
    if (!status) return reply.code(401).type("text/plain; charset=utf-8").send("Unauthorized");
    return status;
  });
}
