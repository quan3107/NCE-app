/**
 * File: src/server.ts
 * Purpose: Bootstrap the HTTP server for local development and production entry.
 * Why: Ensures the backend runs from TypeScript using the Express app factory.
 */
// Check the effective owner boundary before the application reads any settings.
import "./config/apiCredentials.js";
import { createServer } from "node:http";
import type { Router } from "express";

import { app } from "./app.js";
import { config } from "./config/env.js";
import { logger } from "./config/logger.js";
import { startJobRunner, stopJobRunner } from "./jobs/jobRunner.js";
import { trackRequestWork } from "./middleware/requestDrain.js";
import { getIeltsConfigReadinessReport } from "./modules/ielts-config/ielts-config.readiness.js";
import { shutdownPrisma } from "./prisma/client.js";

const port = config.port;

// Express 5 exposes a Router here despite the legacy string declaration.
const waitForRequests = trackRequestWork(app.router as unknown as Router);
const server = createServer(app);

async function runStartupChecks(): Promise<void> {
  const report = await getIeltsConfigReadinessReport();
  if (report.ready) {
    logger.info(
      {
        activeVersion: report.activeVersion,
        counts: report.counts,
      },
      "IELTS configuration readiness check passed",
    );
    return;
  }

  logger.error(
    {
      activeVersion: report.activeVersion,
      counts: report.counts,
      reason: report.reason,
    },
    "IELTS configuration readiness check failed",
  );

  if (config.nodeEnv === "production") {
    throw new Error(
      `Startup blocked: IELTS configuration is not ready. ${report.reason ?? ""}`.trim(),
    );
  }
}

let draining = false;
async function bootstrapServer(): Promise<void> {
  try {
    await runStartupChecks();
    if (draining) return;
    const paused = process.env.NCE_WORKERS_PAUSED ?? "false";
    if (paused !== "true" && paused !== "false") {
      throw new Error("Invalid NCE_WORKERS_PAUSED value");
    }
    if (config.nodeEnv !== "test" && paused === "false") {
      await startJobRunner();
    }
    if (draining) return;
    server.listen(port, () => {
      logger.info({ port }, "API listening");
    });
  } catch (error) {
    logger.fatal({ err: error }, "Server bootstrap failed");
    if (!draining) process.exit(1);
  }
}

const startup = bootstrapServer();

export { server };

const handleShutdown = async (signal: string): Promise<void> => {
  if (draining) return;
  draining = true;
  logger.info({ signal }, "Shutting down server");
  // A signal during startup cannot certify a completed drain.
  const wasListening = server.listening;
  // Fail before the 120s Compose stop deadline or pg-boss can time out.
  const deadline = setTimeout(() => process.exit(1), 110_000);
  try {
    // In-flight handlers can still enqueue work until the HTTP server closes.
    if (wasListening) {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    } else {
      await startup;
    }
    await waitForRequests();
    await stopJobRunner();
    await shutdownPrisma();
    logger.info("Database connections closed");
    process.exit(wasListening ? 0 : 1);
  } catch (error) {
    logger.error({ err: error }, "Failed to close database connections");
    process.exit(1);
  } finally {
    clearTimeout(deadline);
  }
};

process.on("SIGINT", () => void handleShutdown("SIGINT"));
process.on("SIGTERM", () => void handleShutdown("SIGTERM"));
