import { createHash, timingSafeEqual } from "node:crypto";
import type { RequestHandler } from "express";

/** Write actions need the x-dashboard-key header to match the DASHBOARD_KEY secret. */
export const requireKey: RequestHandler = (req, res, next) => {
  const configuredKey = process.env.DASHBOARD_KEY;
  const suppliedKey = req.get("x-dashboard-key");

  if (!configuredKey || !suppliedKey) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  const expectedDigest = createHash("sha256").update(configuredKey).digest();
  const suppliedDigest = createHash("sha256").update(suppliedKey).digest();
  if (!timingSafeEqual(expectedDigest, suppliedDigest)) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  next();
};
