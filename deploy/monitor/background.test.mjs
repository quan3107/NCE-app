// deploy/monitor/background.test.mjs checks independent signals with a fixed UTC clock.
import { test } from "node:test";
import assert from "node:assert/strict";
import { alerts } from "./background.mjs";

test("fixed labels keep retained failures and new stalls separate", () => {
  const key = "a".repeat(64);
  function inspect(faults, schedule = false) {
    return alerts("jobs", { schedule, faults });
  }
  assert.deepEqual(inspect({}), []);
  assert.deepEqual(inspect({}, true), ["schedule"]);
  for (const kind of [
    "failed",
    "stalled",
    "notification-failed",
    "notification-stalled",
    "ai-failed",
    "ai-stalled",
  ])
    assert.deepEqual(inspect({ [kind]: key }), [kind]);
  assert.deepEqual(
    inspect({ "notification-failed": key, "notification-stalled": key }),
    ["notification-failed", "notification-stalled"],
  );
  for (const bad of [{ private: key }, { failed: true }, null, []])
    assert.deepEqual(inspect(bad), ["evidence"]);
  assert.deepEqual(alerts("jobs", {}), ["evidence"]);
});

const due = Date.parse("2026-12-31T00:00:00Z") / 1000;
const scheduled = (slot) => ({
  slot,
  startedAt: slot,
  completedAt: slot + 120,
});
const history = Array.from({ length: 8 }, (_, i) =>
  scheduled(due - (i + 1) * 10800),
);
const sample = {
  checkedAt: due + 1860,
  captures: [...history, scheduled(due)],
  verifiedPointAt: due,
};
function check(values = {}, now = values.checkedAt ?? sample.checkedAt) {
  return alerts("backup", { ...sample, ...values }, now * 1000);
}
test("manual points and later scheduled successes cannot cover a missing timer slot", () => {
  assert.deepEqual(check(), []);
  const prior = { captures: history, verifiedPointAt: due - 10800 };
  assert.deepEqual(check({ ...prior, checkedAt: due + 1859 }), []);
  assert.deepEqual(check(prior), ["missed-capture"]);
  const manual = { ...scheduled(due), slot: null };
  assert.deepEqual(check({ captures: [...history, manual] }), [
    "missed-capture",
  ]);
  const next = due + 10800;
  assert.deepEqual(
    check({
      captures: [...history, scheduled(next)],
      verifiedPointAt: next,
      checkedAt: next + 1860,
    }),
    ["missed-capture"],
  );
  assert.deepEqual(check({ verifiedPointAt: due - 21600 }), ["recovery-age"]);
});
test("a pre-deadline heartbeat followed by silence fails at slot plus 36 minutes", () => {
  const deadline = due + 36 * 60;
  const silent = { checkedAt: due + 29 * 60 };
  assert.deepEqual(check(silent), []);
  assert.deepEqual(check(silent, deadline), ["evidence"]);
  assert.deepEqual(check({ checkedAt: due + 31 * 60 - 1 }, deadline), [
    "evidence",
  ]);
  assert.deepEqual(check({ checkedAt: due + 31 * 60 }, deadline), []);
  assert.deepEqual(check({ checkedAt: due + 32 * 60 }, deadline), []);
});
test("completion time, independent observation and evaluation have different deadlines", () => {
  const observed = due + 1920;
  const jitter = (delay, duration) =>
    check({
      captures: [
        ...history,
        {
          slot: due,
          startedAt: due + delay,
          completedAt: due + delay + duration,
        },
      ],
      verifiedPointAt: due + delay,
      checkedAt: observed,
    });
  assert.deepEqual(jitter(45, 1785), []);
  assert.deepEqual(jitter(60, 1800), []);
  assert.deepEqual(jitter(61, 1800), ["missed-capture"]);
  assert.deepEqual(jitter(0, 1801), ["missed-capture"]);
  const probe = (completedAt) =>
    check({
      captures: [...history, { ...scheduled(due), completedAt }],
      checkedAt: observed,
    });
  assert.deepEqual(probe(due + 1740), []);
  assert.deepEqual(probe(due + 1800), []);
  assert.deepEqual(probe(due + 1861), ["missed-capture"]);
  assert.deepEqual(check({}, sample.checkedAt + 301), ["evidence"]);
  for (const value of [
    { checkedAt: due + 1861 },
    { captures: [] },
    { verifiedPointAt: due + 1 },
    { verifiedPointAt: null },
    { captures: [{ ...scheduled(due), slot: undefined }] },
    { captures: [{ ...scheduled(due), completedAt: due + 1900 }] },
  ])
    assert.deepEqual(check(value, due + 1860), ["evidence"]);
});
