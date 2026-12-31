// deploy/monitor/background.mjs evaluates worker and off-host backup evidence separately.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const cadence = 3 * 3600;
const jitter = 60;
const serviceLimit = 30 * 60;
const cutoff = jitter + serviceLimit;
const poll = 5 * 60;

export function alerts(mode, data, now = Date.now(), expectedSlot) {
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
  if (mode === "watchdog") {
    // Only the independent receiver supplies arrival time and selects this target.
    const seconds = Math.floor(now / 1000);
    // A delayed check must keep the original deadline across scheduler restarts.
    if (
      !Number.isSafeInteger(expectedSlot) ||
      expectedSlot <= 0 ||
      expectedSlot % cadence !== 0
    )
      return ["configuration"];
    const slot = expectedSlot;
    const deadline = slot + cutoff + poll;
    if (
      !data ||
      Object.keys(data).length !== 3 ||
      data.slot !== slot ||
      seconds < deadline ||
      !Number.isSafeInteger(data.receivedAt) ||
      data.receivedAt > deadline ||
      !data.report ||
      !Number.isSafeInteger(data.report.checkedAt) ||
      data.report.checkedAt < slot + cutoff ||
      data.report.checkedAt > data.receivedAt
    )
      return ["receipt"];
    // Validate the original evidence, not a self-reported success flag.
    return alerts("backup", data.report, data.receivedAt * 1000);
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
    seconds - checkedAt > poll ||
    captures.some(
      (entry) =>
        !entry ||
        Object.keys(entry).length !== 4 ||
        (entry.slot === null && entry.dispatchedAt !== null) ||
        (entry.slot !== null &&
          (!Number.isSafeInteger(entry.slot) ||
            entry.slot <= 0 ||
            entry.slot % cadence !== 0 ||
            !Number.isSafeInteger(entry.dispatchedAt) ||
            entry.slot > entry.dispatchedAt ||
            entry.dispatchedAt > entry.startedAt)) ||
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
  const due = Math.floor((checkedAt - cutoff) / cadence) * cadence;
  const result = [];
  // A later success cannot satisfy an earlier slot, even after pruning.
  for (let i = 0; i < 8; i++) {
    const slot = due - i * cadence;
    if (
      !captures.some(
        ({ slot: scheduled, dispatchedAt, completedAt }) =>
          scheduled === slot &&
          dispatchedAt <= slot + jitter &&
          completedAt - dispatchedAt <= serviceLimit,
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
      Date.now(),
      Number(process.argv[3]),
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
