// deploy/monitor/budget.test.mjs tests exact boundaries and stale evidence offline.
import { test } from "node:test";
import assert from "node:assert/strict";
import { warnings } from "./budget.mjs";

const now = 1800000000;
const base = {
  checkedAt: now,
  finishBy: now + 60,
  storageStart: now - 1000,
  mailStart: now - 200,
  dailyPeakBytes: [7000000000],
  extraBytes: 999999999,
  classA: 799990,
  extraA: 9,
  classB: 7999990,
  extraB: 9,
  accountUsed: 200,
  pending: 4,
  planned: 10,
  retries: 5,
  otherTraffic: 10,
  reserve: 10,
};
const check = (extra) => warnings({ ...base, ...extra }, now);
test("warns before a rehearsal or recovery copy consumes the remaining budget", () => {
  assert.deepEqual(check({}), []);
  assert.deepEqual(
    check({ extraBytes: 1000000000, extraA: 10, extraB: 10, retries: 6 }),
    ["storage", "storage-next", "class-a", "class-b", "mail"],
  );
  assert.deepEqual(check({ planned: 1200 }), ["mail"]);
});
test("charges all prior peaks and uses only remaining days for the forecast", () => {
  const days = { storageStart: now - 29 * 86400, extraBytes: 0 };
  const peaks = Array(29).fill(8000000000);
  assert.deepEqual(
    check({ ...days, dailyPeakBytes: [...peaks, 7999999999] }),
    [],
  );
  assert.deepEqual(check({ ...days, dailyPeakBytes: [...peaks, 8000000000] }), [
    "storage",
    "storage-next",
  ]);
  assert.deepEqual(
    check({ ...days, dailyPeakBytes: [...Array(29).fill(9000000000), 0] }),
    ["storage"],
  );
});
test("a late recovery copy can exceed the following period on its own", () => {
  const finalDay = {
    storageStart: now - 29 * 86400,
    dailyPeakBytes: Array(30).fill(0),
  };
  assert.deepEqual(check({ ...finalDay, extraBytes: 12_000_000_000 }), [
    "storage-next",
  ]);
  assert.deepEqual(check({ ...finalDay, extraBytes: 7_999_999_999 }), []);
  assert.deepEqual(check({ ...finalDay, extraBytes: 8_000_000_000 }), [
    "storage-next",
  ]);
});
test("work must finish before either reset and within the fresh check window", () => {
  const mailStart = now - 86400 + 60;
  const r2 = {
    storageStart: now - 30 * 86400 + 60,
    dailyPeakBytes: Array(30).fill(0),
  };
  for (const boundary of [{ mailStart }, r2]) {
    assert.deepEqual(check({ ...boundary, finishBy: now + 59 }), []);
    assert.throws(() => check(boundary));
    assert.throws(() => check({ ...boundary, finishBy: now + 61 }));
  }
  assert.throws(() => check({ finishBy: now }));
  assert.throws(() => check({ finishBy: now + 301 }));
  assert.throws(() => check({ checkedAt: now - 850, mailStart: now - 1000 }));
});
test("incomplete, expired, unsafe and wrong-period samples cannot pass", () => {
  for (const input of [
    { checkedAt: now + 1 },
    { checkedAt: now - 901 },
    { checkedAt: now - 201 },
    { mailStart: now - 86400 },
    { storageStart: now - 86400 },
    { dailyPeakBytes: [] },
    { classA: 1.5 },
    { extraA: -1 },
    { extraB: 2 ** 54 },
    { retries: null },
    { reserve: 0 },
    { other: 1 },
  ])
    assert.throws(() => check(input));
});
