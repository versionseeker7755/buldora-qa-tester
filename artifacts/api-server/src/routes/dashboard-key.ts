import { Router, type IRouter } from "express";
import { requireKey } from "../middlewares/require-key";
import { activeRunKey } from "../lib/run-coordinator";

const router: IRouter = Router();

// Lets the dashboard check a key before unlocking write actions.
router.get("/dashboard-key/verify", requireKey, (_req, res) => {
  res.json({ ok: true });
});

// Public: whether a run is in progress (used to explain a 409).
router.get("/run-status", (_req, res) => {
  res.json({ busy: activeRunKey() !== null });
});

export default router;
