/**
 * File: src/app.ts
 * Purpose: Construct the Express application with core middleware, versioned routes, and error handling.
 * Why: Serves as the single place to compose HTTP concerns before exporting the app factory.
 */
import cors from "cors";
import express, { type Request, type Response } from "express";
import helmet from "helmet";

import { config } from "./config/env.js";
import { logger } from "./config/logger.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { trackedBodyParser } from "./middleware/requestDrain.js";
import { pointJson } from "./modules/grades/grades.json.js";
import { rlsContext } from "./middleware/rlsContext.js";
import { getIeltsConfigReadinessReport } from "./modules/ielts-config/ielts-config.readiness.js";
import { apiRouter } from "./modules/router.js";

const app = express();
const corsAllowedOrigins = new Set(config.cors.allowedOrigins);

app.set("trust proxy", config.trustProxy);
app.use(helmet());
// Apply before parsing or authentication so errors, redirects and signed
// sendFile ranges get the same policy as successful JSON responses.
app.use("/api/v1", (_req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
});
app.use(
  cors({
    origin(origin, callback) {
      callback(null, origin !== undefined && corsAllowedOrigins.has(origin) ? origin : false);
    },
    credentials: true,
  }),
);
// Inspect numeric tokens only on grade and assignment writes. The
// general parser skips bodies already consumed by these route handlers.
const points = trackedBodyParser(pointJson);
app.put("/api/v1/submissions/:submissionId/grade", points);
app.post("/api/v1/courses/:courseId/assignments", points);
app.patch("/api/v1/courses/:courseId/assignments/:assignmentId", points);
app.use(trackedBodyParser(express.json({ limit: "1mb" })));
app.use(trackedBodyParser(express.urlencoded({ extended: true })));

app.use((req, _res, next) => {
  logger.debug({ method: req.method }, "Incoming request");
  next();
});

app.get("/health", async (_req: Request, res: Response) => {
  try {
    const report = await getIeltsConfigReadinessReport();
    const status = report.ready ? 200 : 503;
    res.status(status).json({
      ok: report.ready,
      checks: {
        ieltsConfig: report,
      },
    });
  } catch (error) {
    logger.error({ err: error }, "Health check failed while checking IELTS config");
    res.status(503).json({
      ok: false,
      checks: {
        ieltsConfig: {
          ready: false,
          reason: "Health check query failed.",
        },
      },
    });
  }
});

app.use("/api/v1", rlsContext, apiRouter);

app.use((_req: Request, res: Response) => {
  res.status(404).json({ message: "Not Found" });
});

app.use(errorHandler);

export { app };
