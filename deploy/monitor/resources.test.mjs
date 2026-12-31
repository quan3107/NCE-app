// deploy/monitor/resources.test.mjs checks thresholds without inspecting live services.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpu, report } from "./resources.mjs";
const memory = "MemTotal: 1000 kB\nMemAvailable: 150 kB";
const disk = { blocks: 100, bavail: 20, files: 500, ffree: 100 };
const db = { databaseBytes: 5000, clients: 80, slots: 100, blocked: 1 };
const before = cpu("cpu 10 20 0 70 0 0 0 0 10 20");
const after = cpu("cpu 90 20 0 80 0 0 0 10 50 20");
test("detects pressure at each boundary, including a second mount", () => {
  const calm = { ...disk, bavail: 80, ffree: 400 };
  assert.equal(
    report(before, after, memory, [{ ...disk, files: 0, ffree: 0 }], db)
      .filesystems[0].inodePercent,
    null,
  );
  const result = report(before, after, memory, [calm, disk], db);
  assert.deepEqual(result.alerts, [
    "cpu",
    "memory",
    "space",
    "inodes",
    "connections",
    "lock",
  ]);
  assert.equal(result.cpuPercent, 90);
  assert.equal(result.filesystems[1].spacePercent, 80);
  assert.deepEqual(
    report(
      before,
      { total: 200, idle: 100 },
      memory.replace("150", "151"),
      [calm],
      { ...db, clients: 79, blocked: 0 },
    ).alerts,
    [],
  );
});
test("invalid samples cannot report a healthy host", () => {
  assert.throws(() => cpu("cpu 0"));
  for (const input of [
    [before, memory, [disk], db],
    [after, "", [disk], db],
    [after, memory, [], db],
    [after, memory, [disk], { ...db, slots: 0 }],
    [after, memory, [{ ...disk, files: 0 }], db],
  ])
    assert.throws(() => report(before, ...input));
});
