/**
 * File: src/jobs/jobRunner.ts
 * Purpose: Start and stop the pg-boss worker used by background jobs.
 * Why: Keeps job bootstrap logic separate from the HTTP server entry point.
 */
import PgBoss from "pg-boss";

import { config } from "../config/env.js";
import { logger } from "../config/logger.js";
import { registerAiFeedbackJobs } from "./aiFeedbackJob.js";
import {
  clearJobRunnerBoss,
  setJobRunnerBoss,
} from "./aiFeedbackJob.enqueue.js";
import { registerCleanupJobs } from "./cleanupJob.js";
import { registerNotificationJobs } from "./notificationJob.js";
import { trackWorkerPolls } from "./jobDrain.js";

type Runner = { boss: PgBoss; drainPolls: () => Promise<void> };
let bossInstance: Runner | null = null;
let starting: Promise<void> | undefined;

export async function startJobRunner(): Promise<void> {
  if (starting) return starting;
  if (bossInstance) return;
  starting = initializeRunner();
  try {
    await starting;
  } finally {
    starting = undefined;
  }
}

async function initializeRunner(): Promise<void> {
  const boss = new PgBoss({
    connectionString: config.jobDatabaseUrl,
    application_name: "nce-app-jobs",
    // Schema installation and upgrades run separately with DIRECT_URL.
    migrate: false,
  });

  boss.on("error", (error) => {
    logger.error({ err: error }, "pg-boss encountered an error");
  });

  await boss.start();
  const runner = { boss, drainPolls: trackWorkerPolls(boss) };
  bossInstance = runner;
  try {
    await registerAiFeedbackJobs(boss);
    await registerNotificationJobs(boss);
    await registerCleanupJobs(boss);
  } catch (error) {
    // Earlier registrations may already be processing jobs.
    await drainRunner(runner);
    throw error;
  }
  setJobRunnerBoss(boss);
  logger.info("Job runner started");
}

export async function stopJobRunner(): Promise<void> {
  // Let registration finish or clean up its partial startup first. The
  // bootstrap caller handles the error and always reports failed startup.
  if (starting) await starting.catch(() => undefined);
  if (bossInstance) await drainRunner(bossInstance);
}

async function drainRunner({ boss, drainPolls }: Runner): Promise<void> {
  await drainPolls();
  // Keep pg-boss from marking unfinished jobs failed and resolving a
  // seemingly clean stop before the server's shorter drain deadline.
  await boss.stop({ graceful: true, wait: true, timeout: 130_000 });
  bossInstance = null;
  clearJobRunnerBoss();
  logger.info("Job runner stopped");
}
