import { Router, type IRouter } from "express";
import healthRouter from "./health";
import testSuitesRouter from "./test-suites";
import testRunsRouter from "./test-runs";

const router: IRouter = Router();

router.use(healthRouter);
router.use(testSuitesRouter);
router.use(testRunsRouter);

export default router;
