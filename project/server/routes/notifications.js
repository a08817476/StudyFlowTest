const express = require("express");
const { onUser } = require("../notifications/bus");

function requireAuth(req, res, next) {
  if (!req.session?.userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  next();
}

function createNotificationsRouter({ pool }) {
  const router = express.Router();
  router.use(requireAuth);

  router.get("/stream", async (req, res) => {
    const userId = req.session.userId;

    res.status(200);
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();

    const writeEvent = (event, data) => {
      res.write(`event: ${event}\n`);
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    // Initial hello so the client can refresh immediately.
    writeEvent("hello", { ts: Date.now() });

    const unsubscribe = onUser(userId, (payload) => {
      writeEvent("changed", payload);
    });

    const ping = setInterval(() => {
      res.write(`event: ping\ndata: {"ts":${Date.now()}}\n\n`);
    }, 25000);

    req.on("close", () => {
      clearInterval(ping);
      unsubscribe();
      res.end();
    });
  });

  router.get("/", async (req, res) => {
    const userId = req.session.userId;
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
    const offset = Math.max(Number(req.query.offset) || 0, 0);
    const unreadOnly = String(req.query.unreadOnly || "") === "1";

    try {
      const where = unreadOnly ? "AND (read_at IS NULL AND COALESCE(status, 'unread') <> 'read')" : "";
      const result = await pool.query(
        `
          SELECT id, user_id, deadline_id, type, message, status, send_time, created_at, read_at, payload
          FROM public.notifications
          WHERE user_id = $1
          ${where}
          ORDER BY COALESCE(send_time, created_at) DESC, id DESC
          LIMIT $2 OFFSET $3
        `,
        [userId, limit, offset],
      );

      res.json(result.rows);
    } catch (err) {
      console.error("GET /api/notifications error:", err);
      res.status(500).json({ error: "Server error" });
    }
  });

  router.get("/unread-count", async (req, res) => {
    const userId = req.session.userId;
    try {
      const result = await pool.query(
        `
          SELECT COUNT(*)::int AS count
          FROM public.notifications
          WHERE user_id = $1
            AND (read_at IS NULL AND COALESCE(status, 'unread') <> 'read')
        `,
        [userId],
      );
      res.json({ count: result.rows[0]?.count ?? 0 });
    } catch (err) {
      console.error("GET /api/notifications/unread-count error:", err);
      res.status(500).json({ error: "Server error" });
    }
  });

  router.post("/:id/read", async (req, res) => {
    const userId = req.session.userId;
    const id = Number(req.params.id);
    if (!id) return res.status(400).json({ error: "Invalid id" });

    try {
      const result = await pool.query(
        `
          UPDATE public.notifications
          SET status = 'read',
              read_at = COALESCE(read_at, timezone('Europe/Moscow', now()))
          WHERE id = $1 AND user_id = $2
        `,
        [id, userId],
      );

      if (result.rowCount === 0) return res.status(404).json({ error: "Not found" });
      res.json({ success: true });
    } catch (err) {
      console.error("POST /api/notifications/:id/read error:", err);
      res.status(500).json({ error: "Server error" });
    }
  });

  router.post("/read-all", async (req, res) => {
    const userId = req.session.userId;
    try {
      await pool.query(
        `
          UPDATE public.notifications
          SET status = 'read',
              read_at = COALESCE(read_at, timezone('Europe/Moscow', now()))
          WHERE user_id = $1
            AND (read_at IS NULL AND COALESCE(status, 'unread') <> 'read')
        `,
        [userId],
      );
      res.json({ success: true });
    } catch (err) {
      console.error("POST /api/notifications/read-all error:", err);
      res.status(500).json({ error: "Server error" });
    }
  });

  return router;
}

module.exports = createNotificationsRouter;
