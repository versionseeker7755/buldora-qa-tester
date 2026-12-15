import { Router, type IRouter } from "express";
import healthRouter from "./health";
import testSuitesRouter from "./test-suites";
import testRunsRouter from "./test-runs";
import stressRunsRouter from "./stress-runs";
import specializedRunsRouter from "./specialized-runs";
import deterministicRunsRouter from "./deterministic-runs";
import intelligenceRunsRouter from "./intelligence-runs";
import dashboardKeyRouter from "./dashboard-key";

const router: IRouter = Router();

router.use(healthRouter);
router.use(testSuitesRouter);
router.use(testRunsRouter);
router.use(stressRunsRouter);
router.use(specializedRunsRouter);
router.use(deterministicRunsRouter);
router.use(intelligenceRunsRouter);
router.use(dashboardKeyRouter);

export default router;
