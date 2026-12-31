// deploy/monitor/background.mjs evaluates worker and off-host backup evidence separately.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export function alerts(mode, data, now = Date.now()) {
  if (mode === "jobs") {
    const kinds = [
      "failed",
      "stalled",
      "notification-failed",
      "notification-stalled",
      "ai-failed",
      "ai-stalled",
    ];
    const { schedule, faults } = data;
    if (
      Object.keys(data).length !== 2 ||
      typeof schedule !== "boolean" ||
      !faults ||
      typeof faults !== "object" ||
      Array.isArray(faults) ||
      Object.entries(faults).some(
        ([kind, key]) =>
          !kinds.includes(kind) ||
          typeof key !== "string" ||
          !/^[a-f0-9]{64}$/.test(key),
      )
    )
      return ["evidence"];
    return [
      ...(schedule ? ["schedule"] : []),
      ...kinds.filter((kind) => Object.hasOwn(faults, kind)),
    ];
  }
  if (mode !== "backup") return ["configuration"];
  // Integer UTC seconds, independently observed on the recovery host.
  const { checkedAt, captures, verifiedPointAt } = data;
  const seconds = Math.floor(now / 1000);
  if (
    Object.keys(data).length !== 3 ||
    !Array.isArray(captures) ||
    ![checkedAt, verifiedPointAt].every(
      (n) => Number.isSafeInteger(n) && n > 0 && n <= seconds,
    ) ||
    seconds - checkedAt > 300 ||
    captures.some(
      (entry) =>
        !entry ||
        Object.keys(entry).length !== 3 ||
        (entry.slot !== null &&
          (!Number.isSafeInteger(entry.slot) ||
            entry.slot <= 0 ||
            entry.slot % 10800 !== 0 ||
            entry.slot > entry.startedAt)) ||
        !Number.isSafeInteger(entry.startedAt) ||
        !Number.isSafeInteger(entry.completedAt) ||
        entry.startedAt <= 0 ||
        entry.startedAt > entry.completedAt ||
        entry.completedAt > checkedAt,
    ) ||
    verifiedPointAt > checkedAt ||
    !captures.some((entry) => entry.startedAt === verifiedPointAt)
  )
    return ["evidence"];
  // Check slots whose deadline has passed at observation time. Allow one polling interval.
  // AccuracySec=1min permits dispatch jitter before TimeoutStartSec=30min.
  const cutoff = 60 + 30 * 60;
  const due = Math.floor((checkedAt - cutoff) / 10800) * 10800;
  const result = [];
  // A later success cannot satisfy an earlier slot, even after pruning.
  for (let i = 0; i < 8; i++) {
    const slot = due - i * 10800;
    if (
      !captures.some(
        ({ slot: scheduled, startedAt, completedAt }) =>
          scheduled === slot &&
          startedAt >= slot &&
          startedAt < slot + cutoff &&
          completedAt - startedAt <= 1800 &&
          completedAt <= slot + cutoff,
      )
    ) {
      result.push("missed-capture");
      break;
    }
  }
  if (seconds - verifiedPointAt >= 5 * 3600) result.push("recovery-age");
  return result;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    const failures = alerts(
      process.argv[2],
      JSON.parse(readFileSync(0, "utf8")),
    );
    if (failures.length) {
      console.error("NCE background alert", failures.join(" "));
      process.exitCode = 2;
    } else console.log("NCE background check passed");
  } catch {
    console.error("NCE background evidence unavailable");
    process.exitCode = 1;
  }
}
