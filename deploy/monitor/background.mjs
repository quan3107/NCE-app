// deploy/monitor/background.mjs evaluates worker and off-host backup evidence separately.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export function alerts(mode, data, now = Date.now()) {
  if (mode === "jobs") {
    const flags = ["schedule", "failed", "stalled", "notification", "ai"];
    if (
      Object.keys(data).length !== flags.length ||
      flags.some((k) => typeof data[k] !== "boolean")
    )
      return ["evidence"];
    return flags.filter((k) => data[k]);
  }
  if (mode !== "backup") return ["configuration"];
  // Integer UTC seconds, independently observed on the recovery host.
  const { checkedAt, capturedAt, verifiedPointAt } = data;
  const seconds = Math.floor(now / 1000);
  if (
    Object.keys(data).length !== 3 ||
    ![checkedAt, capturedAt, verifiedPointAt].every(
      (n) => Number.isSafeInteger(n) && n > 0 && n <= seconds,
    ) ||
    seconds - checkedAt > 600 ||
    capturedAt > checkedAt ||
    verifiedPointAt > capturedAt
  )
    return ["evidence"];
  const due = Math.floor((seconds - 1800) / 10800) * 10800;
  const result = [];
  if (capturedAt < due) result.push("missed-capture");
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
