// deploy/monitor/resources.mjs measures Linux host pressure alongside a private SQL sample.
import { readFileSync, statfsSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { pathToFileURL } from "node:url";

function requireSample(ok) {
  if (!ok) throw Error("Incomplete sample");
}
const count = (n) => Number.isSafeInteger(n) && n >= 0;

// Linux includes guest time in user and nice. Count I/O wait and steal as pressure.
export function cpu(line) {
  const [name, ...fields] = line.trim().split(/\s+/);
  const times = fields.slice(0, 8).map(Number);
  requireSample(name === "cpu" && times.length === 8 && times.every(count));
  return { total: times.reduce((a, b) => a + b), idle: times[3] };
}

export function report(before, after, memory, disks, db) {
  const alerts = [];
  function percent(name, used, total, limit) {
    requireSample(count(used) && count(total) && total > 0);
    if (used * 100 >= total * limit && !alerts.includes(name))
      alerts.push(name);
    return Math.round((1000 * used) / total) / 10;
  }
  function kb(field) {
    const match = memory.match(
      new RegExp("^" + field + ": +([0-9]+) kB$", "m"),
    );
    requireSample(match && count(Number(match[1])));
    return Number(match[1]);
  }
  function pressure(name, available, total, limit) {
    requireSample(count(available) && available <= total);
    return percent(name, total - available, total, limit);
  }
  requireSample(
    disks.length > 0 &&
      count(db.databaseBytes) &&
      db.databaseBytes > 0 &&
      count(db.blocked),
  );
  const total = kb("MemTotal");
  const cpuPercent = pressure(
    "cpu",
    after.idle - before.idle,
    after.total - before.total,
    90,
  );
  const memoryPercent = pressure("memory", kb("MemAvailable"), total, 85);
  function diskSpace({ blocks, bfree, bavail }) {
    requireSample(
      count(blocks) &&
        count(bfree) &&
        count(bavail) &&
        bavail <= bfree &&
        bfree <= blocks,
    );
    const used = blocks - bfree;
    return percent("space", used, used + bavail, 80);
  }
  const filesystems = disks.map((d) => ({
    spacePercent: diskSpace(d),
    // Dynamic inode filesystems such as Btrfs report no fixed capacity.
    inodePercent:
      d.files === 0 && d.ffree === 0
        ? null
        : pressure("inodes", d.ffree, d.files, 80),
  }));
  const clientPercent = percent("connections", db.clients, db.slots, 80);
  if (db.blocked) alerts.push("lock");
  return {
    cpuPercent,
    memoryPercent,
    filesystems,
    clientPercent,
    databaseBytes: db.databaseBytes,
    blocked: db.blocked,
    alerts,
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    const db = JSON.parse(readFileSync(0, "utf8"));
    const paths = process.argv.slice(2);
    requireSample(paths.length && paths.every((p) => p.startsWith("/")));
    const sample = () => cpu(readFileSync("/proc/stat", "utf8").split("\n")[0]);
    const before = sample();
    await wait(1000);
    const result = report(
      before,
      sample(),
      readFileSync("/proc/meminfo", "utf8"),
      paths.map((p) => statfsSync(p)),
      db,
    );
    console.log(JSON.stringify(result));
    if (result.alerts.length) process.exitCode = 2;
  } catch {
    console.error("NCE resource sample unavailable");
    process.exitCode = 1;
  }
}
