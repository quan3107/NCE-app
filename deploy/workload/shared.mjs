// DEP-16 dedicated, synthetic shared-address check. No retries before the API window ends.
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { login, rotate } from "./session.mjs";
import { check } from "./integrity.mjs";

export function retrySeconds({ status, data, retry }, limit, elapsedMs = 0) {
  const wait = data?.details?.retryAfterSeconds;
  check(
    status === 429 &&
      data?.details?.code === "AUTH_RATE_LIMITED" &&
      Number.isInteger(wait) &&
      wait >= Math.max(1, limit - Math.floor((elapsedMs + 1) / 1000)) &&
      wait <= limit &&
      (!retry || Number(retry) === wait),
    "Unexpected throttle",
  );
  return wait;
}

export async function shared({ actors, run, save }) {
  const startUtc = Date.now();
  const start = performance.now();
  const replies = await Promise.all(
    actors.map(async (vu) => {
      const reply = await rotate(vu, [200, 429]);
      return { ...reply, elapsed: performance.now() - start };
    }),
  );
  const ms = performance.now() - start;
  const pending = actors.filter((vu) => replies[vu.index].status === 429);
  const waits = pending.map((vu) =>
    retrySeconds(replies[vu.index], 60, replies[vu.index].elapsed),
  );
  const burst = {
    run,
    startUtc,
    ms,
    success: actors.length - pending.length,
    limited: pending.length,
    waits: [...new Set(waits)],
  };
  save("refresh", burst);
  check(pending.length === 20, "Unexpected refresh capacity");
  await sleep(61000);
  await Promise.all(pending.map((vu) => rotate(vu)));
  const recoveredMs = performance.now() - start;
  // Only five controlled invalid inputs. Check a different, known-good account.
  for (const vu of actors.slice(0, 4)) await login(vu, [401], randomUUID());
  const fifth = performance.now();
  await login(actors[4], [401], randomUUID());
  const blocked = await login(actors[5], [429]);
  const seconds = retrySeconds(blocked, 900, performance.now() - fifth);
  const lock = performance.now();
  save("lock", { run, seconds, recoveredMs });
  // Keep sessions live during the 15-minute observation without touching the login route.
  await sleep(8 * 60000);
  for (const vu of actors) {
    await rotate(vu);
    await sleep(2600);
  }
  await sleep(Math.max(0, 901000 - (performance.now() - lock)));
  await login(actors[5]);
  const report = {
    ...burst,
    recovered: pending.length,
    recoveredMs,
    failures: 5,
    seconds,
    loginRecoveredMs: performance.now() - lock,
  };
  save("shared", report);
  console.log(JSON.stringify(report));
}
