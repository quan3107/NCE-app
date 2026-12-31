// deploy/monitor/background.test.mjs checks independent signals with a fixed UTC clock.
import { test } from "node:test";
import assert from "node:assert/strict";
import { alerts } from "./background.mjs";
test("one worker fault suffices even when the other signals pass", () => {
  const healthy = {
    schedule: false,
    failed: false,
    stalled: false,
    notification: false,
    ai: false,
  };
  assert.deepEqual(alerts("jobs", healthy), []);
  for (const key of Object.keys(healthy))
    assert.deepEqual(alerts("jobs", { ...healthy, [key]: true }), [key]);
  assert.deepEqual(alerts("jobs", { ...healthy, failed: null }), ["evidence"]);
  assert.deepEqual(alerts("jobs", {}), ["evidence"]);
});
test("UTC timer boundaries and age of the verified recovery point are independent", () => {
  const due = Date.parse("2026-12-31T00:00:00Z") / 1000;
  const now = due + 1800;
  const captures = Array.from({ length: 9 }, (_, i) => due - i * 10800);
  const check = (values = {}, at = now) =>
    alerts(
      "backup",
      {
        checkedAt: at,
        verifiedPointAt: due,
        ...values,
        captures: Array.isArray(values.captures ?? captures)
          ? (values.captures ?? captures).map((time) =>
              typeof time === "number"
                ? { startedAt: time, confirmedAt: time }
                : time,
            )
          : values.captures,
      },
      at * 1000,
    );
  assert.deepEqual(check(), []);
  const prior = { captures: captures.slice(1), verifiedPointAt: due - 10800 };
  assert.deepEqual(check(prior, now - 1), []);
  assert.deepEqual(check(prior), ["missed-capture"]);
  assert.deepEqual(
    check({
      verifiedPointAt: now - 18000,
      captures: [...captures, now - 18000],
    }),
    ["recovery-age"],
  );
  const later = due + 10800 + 120;
  assert.deepEqual(
    check(
      {
        captures: [
          ...prior.captures,
          { startedAt: due, confirmedAt: due + 1801 },
        ],
      },
      now + 1,
    ),
    ["missed-capture"],
  );
  assert.deepEqual(
    check(
      { captures: [...prior.captures, later], verifiedPointAt: later },
      due + 10800 + 1860,
    ),
    ["missed-capture"],
  );
  assert.deepEqual(
    check({
      captures: [...prior.captures, due + 1800],
      verifiedPointAt: due + 1800,
    }),
    ["missed-capture"],
  );
  for (const value of [
    { checkedAt: now - 601 },
    { checkedAt: now + 1 },
    { captures: [now + 1] },
    { verifiedPointAt: due + 1 },
    { verifiedPointAt: null },
    { captures: "invalid" },
  ])
    assert.deepEqual(check(value), ["evidence"]);
});
