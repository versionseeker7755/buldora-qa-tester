import { createHash, timingSafeEqual } from "node:crypto";
import type { RequestHandler } from "express";

export const requireKey: RequestHandler = (req, res, next) => {
  const configuredKey = process.env.DASHBOARD_KEY;
  const suppliedKey = req.get("x-dashboard-key");

  if (!configuredKey || !suppliedKey) {
    return res.status(403).json({ error: "Forbidden" });
  }

  const expectedDigest = createHash("sha256").update(configuredKey).digest();
  const suppliedDigest = createHash("sha256").update(suppliedKey).digest();
  if (!timingSafeEqual(expectedDigest, suppliedDigest)) {
    return res.status(403).json({ error: "Forbidden" });
  }

  next();
};
