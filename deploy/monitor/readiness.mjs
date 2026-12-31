// deploy/monitor/readiness.mjs checks the single external monitor exception.
// Emit only fixed labels. Never log a response, redirect destination or error.
import { pathToFileURL } from "node:url";

export async function probe(origin, request = fetch, timeout = 5000) {
  if (
    !/^https:\/\/[a-z0-9.-]+$/.test(origin) ||
    new URL(origin).origin !== origin
  )
    return "configuration";
  const signal = AbortSignal.timeout(timeout);
  try {
    const response = await request(origin + "/health", {
      method: "GET",
      redirect: "manual",
      credentials: "omit",
      cache: "no-store",
      signal,
    });
    const { headers, status } = response;
    if (
      headers.has("cf-mitigated") ||
      headers.has("set-cookie") ||
      headers.has("www-authenticate") ||
      status === 401 ||
      status === 403 ||
      (status >= 300 && status < 400)
    )
      return "access";
    if (status !== 200) return "unready";
    if (
      headers.has("age") ||
      !["BYPASS", "DYNAMIC", null].includes(headers.get("cf-cache-status"))
    )
      return "cache";
    if (
      headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
      "application/json"
    )
      return "unexpected";
    let bytes = 0;
    const chunks = [];
    for await (const chunk of response.body) {
      bytes += chunk.length;
      if (bytes > 16384) return "unexpected";
      chunks.push(chunk);
    }
    const data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    const report = data?.checks?.ieltsConfig;
    if (data?.ok !== true || report?.ready !== true) return "unready";
    const time = Date.parse(report.checkedAt);
    if (
      !Number.isFinite(time) ||
      new Date(time).toISOString() !== report.checkedAt ||
      Math.abs(Date.now() - time) > 30000
    )
      return "stale";
    return "ready";
  } catch {
    return signal.aborted ? "timeout" : "transport-or-body";
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const result = await probe(process.env.NCE_MONITOR_ORIGIN).catch(
    () => "configuration",
  );
  if (result !== "ready") {
    console.error("NCE readiness alert", result);
    process.exitCode = 1;
  } else console.log("NCE ready");
}
