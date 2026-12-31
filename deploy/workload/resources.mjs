// DEP-16 host monitor. Use an approved Linux interface and one private read-only sampler.
import { readFileSync, writeFileSync, readlinkSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { cpu } from "../monitor/resources.mjs";
import { check } from "./integrity.mjs";

function network() {
  const name = process.env.X07_INTERFACE;
  check(/^[A-Za-z0-9_.-]+$/.test(name ?? ""), "Missing interface");
  // Enter only the database network namespace. Keep host PID and procfs visibility.
  const pid = process.env.X07_HOST_PID;
  const namespace = process.env.X07_HOST_NETNS;
  check(
    /^[1-9]\d*$/.test(pid ?? "") &&
      readlinkSync("/proc/" + pid + "/ns/net") === namespace,
    "Wrong host network namespace",
  );
  const line = readFileSync("/proc/" + pid + "/net/dev", "utf8")
    .split("\n")
    .find((line) => line.trimStart().startsWith(name + ":"));
  const fields = line.split(":")[1].trim().split(/\s+/).map(Number);
  return { rx: fields[0], tx: fields[8] };
}
export async function monitor(db, dir, { run, mode }) {
  const file = dir + "/samples.jsonl";
  let stop = false;
  process.once("SIGTERM", () => {
    stop = true;
  });
  const started = Date.now();
  let flag = "wx";
  while (!stop) {
    const {
      rows: [{ clients }],
    } = await db.query(
      "SELECT numbackends - 1 AS clients FROM pg_stat_database WHERE datname=current_database()",
    );
    // The owner cannot see backend_type for other roles. PostgreSQL exposes the
    // per-database connection count without granting statistics privileges.
    check(
      Number.isInteger(clients) && clients >= 0,
      "Missing connection sample",
    );
    const mem = readFileSync("/proc/meminfo", "utf8");
    const kb = (field) =>
      Number(mem.match(new RegExp("^" + field + ": +([0-9]+) kB", "m"))[1]);
    const row = {
      run,
      mode,
      at: Date.now(),
      clients,
      ...network(),
      ...cpu(readFileSync("/proc/stat", "utf8").split("\n")[0]),
      usedKiB: kb("MemTotal") - kb("MemAvailable"),
    };
    writeFileSync(file, JSON.stringify(row) + "\n", { flag, mode: 0o600 });
    flag = "a";
    check(Date.now() - started < 75 * 60000, "Monitor exceeded bound");
    await sleep(2000);
  }
}

export function resources(samples, { run, mode, startUtc, endUtc }) {
  check(
    samples.length > 1 &&
      samples.every(
        (s, i) =>
          s.run === run &&
          s.mode === mode &&
          [s.at, s.clients, s.total, s.idle, s.usedKiB, s.rx, s.tx].every(
            (n) => Number.isSafeInteger(n) && n >= 0,
          ) &&
          (!i ||
            (s.at > samples[i - 1].at &&
              s.at - samples[i - 1].at < 6000 &&
              s.total > samples[i - 1].total &&
              s.idle >= samples[i - 1].idle &&
              s.idle - samples[i - 1].idle <= s.total - samples[i - 1].total &&
              s.rx >= samples[i - 1].rx &&
              s.tx >= samples[i - 1].tx)),
      ),
    "Incomplete host series",
  );
  const first = samples.findLastIndex((s) => s.at <= startUtc);
  const last = samples.findIndex((s) => s.at >= endUtc);
  check(first >= 0 && last > first, "Missing host coverage");
  const data = samples.slice(first, last + 1);
  const delta = (key) => data.at(-1)[key] - data[0][key];
  const busy = 100 * (1 - delta("idle") / delta("total"));
  check(busy >= 0 && busy <= 100, "Invalid CPU");
  return {
    run,
    mode,
    samples: data.length,
    from: data[0].at,
    to: data.at(-1).at,
    cpuMeanPercent: busy,
    peakUsedMiB: Math.max(...data.map((s) => s.usedKiB)) / 1024,
    peakClients: Math.max(...data.map((s) => s.clients)),
    rx: delta("rx"),
    tx: delta("tx"),
  };
}
