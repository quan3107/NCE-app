// DEP-16 synthetic boundaries protect timing denominators and host window alignment.
import test from "node:test";
import assert from "node:assert/strict";
import { summarize, renewal } from "./paced.mjs";
import { dashboardReads, action } from "./mix.mjs";
import { TransientRead, request } from "./session.mjs";
import { reconcile } from "./integrity.mjs";
import { resources } from "./resources.mjs";

test("the ordinary denominator excludes warmup, rotation and drain starts", () => {
  const rows = [99, 100, 101, 200, 60100, 120100].map((start, index) => ({
    start,
    index,
    ms: index + 1,
    ok: index !== 3,
    draft: index === 1,
    auth: index === 2,
  }));
  const r = summarize(
    rows,
    [...rows, { start: 60150, index: 1, ms: 7 }],
    100,
    2,
  );
  assert.deepEqual(r.api, { n: 3, p50: 4, p95: 5, p99: 5, max: 5 });
  assert.equal(r.refresh.n, 1);
  assert.equal(r.draft.p95, 2);
  assert.equal(r.errors, 1);
  assert.deepEqual(r.perMinute, [3, 2]);
  assert.equal(r.activeEveryMinute, 1);
});
test("count failed reads without masking fatal responses or crediting activity", async (t) => {
  const rows = [],
    vu = {
      record: (r) => rows.push(r),
      index: 0,
      origin: "https://example.test",
    };
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({}, { status: 503 }),
  );
  await assert.rejects(request(vu, "/me"), TransientRead);
  await assert.rejects(
    dashboardReads([request(vu, "/me"), request(vu, "/work", "POST", {})]),
    /Unexpected API status/,
  );
  const report = summarize(
    rows,
    [{ start: 1, ms: 1, index: 0, failed: true }],
    0,
    1,
  );
  assert.equal(report.activityErrors, 1);
  assert.equal(report.activeEveryMinute, 0);
  assert.equal(report.errors, 3);
});
for (const mode of ["compare", "soak"])
  test(mode + " ties all drafts to the host run", () => {
    const active = Array.from({ length: 48 }, (_, i) => "s" + i);
    const before = {
      mode,
      run: "uuid",
      active,
      enrolled: { a: active },
      draftAssignments: ["a"],
      target: "db",
      roster: "r",
      history: "h",
    };
    const work = active.map((studentId) => ({
      id: studentId,
      assignmentId: "a",
      studentId,
      status: "draft",
      submittedAt: null,
      payload: { version: 1, content: "draft" },
      previous: [],
    }));
    const report = reconcile(
      before,
      { ...before, work, grades: [], files: [], mailAttempts: 0 },
      {
        mode,
        run: "uuid",
        complete: true,
        isolation: true,
        acknowledged: 48,
        writes: work.map((row) => ({ ...row, kind: "submission" })),
      },
    );
    assert.equal(report.run, before.run);
  });
test("a peer submission and retryable notification failure together abort the dashboard", async (t) => {
  t.mock.method(globalThis, "fetch", async (url) =>
    url.endsWith("/notifications")
      ? Response.json({}, { status: 503 })
      : Response.json({
          items: url.endsWith("/submissions/accessible")
            ? [{ studentId: "peer" }]
            : [],
        }),
  );
  await assert.rejects(
    action(
      {
        origin: "https://example.test",
        user: { id: "owner", role: "student" },
      },
      0,
      {},
      [],
    ),
    /Peer submission/,
  );
});
test("handle a transport reset while reading a successful GET", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(
        new ReadableStream({
          start(c) {
            c.error(Object.assign(new Error(), { code: "ECONNRESET" }));
          },
        }),
        { headers: { "Content-Type": "application/json" } },
      ),
  );
  await assert.rejects(
    request({ origin: "https://example.test" }, "/courses"),
    TransientRead,
  );
});
test("each actor rotates four times in an hour with headroom for pacing", () => {
  const times = [];
  for (let i = 0; i < 50; i++) {
    let previous = -60000;
    for (let wave = 0; wave < 4; wave++) {
      const time = renewal(0, i, wave);
      assert.ok(time - previous + 8000 < 900000);
      assert.ok(time < 3690000);
      times.push(time);
      previous = time;
    }
    assert.ok(renewal(0, i, 4) > 3690000 && 3690000 - previous < 900000);
  }
  for (const time of times)
    assert.ok(times.filter((t) => t >= time && t < time + 68000).length < 30);
});
test("require contiguous samples around the entire matching run", () => {
  const w = { mode: "compare", run: "abc", startUtc: 2100, endUtc: 5900 };
  const s = [0, 2000, 4000, 6000, 8000].map((at, i) => ({
    ...w,
    at,
    total: at,
    idle: at / 4,
    clients: i,
    rx: at,
    tx: at * 2,
    usedKiB: 1024 * i,
  }));
  assert.deepEqual(resources(s, w), {
    mode: w.mode,
    run: w.run,
    samples: 3,
    from: 2000,
    to: 6000,
    cpuMeanPercent: 75,
    peakUsedMiB: 3,
    peakClients: 3,
    rx: 4000,
    tx: 8000,
  });
  for (const bad of [
    s.slice(2),
    [...s.slice(0, 2), { ...s[2], total: 1 }, ...s.slice(3)],
    s.slice(0, 3),
    [s[0], s[4]],
    [s[0], { ...s[1], run: "other" }, ...s.slice(2)],
    [...s, { ...s[4], at: 9000, rx: 0 }],
  ])
    assert.throws(() => resources(bad, w));
});
