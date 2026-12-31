// deploy/monitor/readiness.test.mjs exercises the external contract offline.
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import assert from "node:assert/strict";
import { probe } from "./readiness.mjs";
const origin = "https://api.example.invalid";
test("scheduler fallback covers killed, missing and malformed results", () => {
  for (const [status, output, expected] of [
    [124, "", "timeout"],
    [137, "private", "timeout"],
    [127, "", "probe-failed"],
    [0, "private", "probe-failed"],
    [1, "NCE readiness alert private", "probe-failed"],
    [1, "NCE readiness alert access", "access"],
  ]) {
    // Replace only the deadline command within this subprocess.
    const result = spawnSync(
      "bash",
      [
        "-c",
        'timeout() { echo "$OUTPUT"; return "$STATUS"; }; source deploy/monitor/readiness.sh',
      ],
      {
        cwd: new URL("../../", import.meta.url),
        encoding: "utf8",
        env: { OUTPUT: output, STATUS: String(status) },
      },
    );
    assert.equal(result.status, 1);
    assert.equal(result.stderr.trim(), "NCE readiness alert " + expected);
    assert.equal(result.stdout, "");
  }
});
const report = (checkedAt = new Date().toISOString()) => ({
  ok: true,
  checks: { ieltsConfig: { ready: true, checkedAt } },
});
test("only the exact unauthenticated monitor GET is accepted", async () => {
  assert.equal(
    await probe(origin, async (url, init) => {
      assert.equal(url, origin + "/health");
      assert.equal(init.method, "GET");
      assert.equal(init.redirect, "manual");
      assert.equal(init.credentials, "omit");
      assert.equal(init.cache, "no-store");
      assert.ok(init.signal);
      return Response.json(report());
    }),
    "ready",
  );
  for (const value of [
    "http://api.example.invalid",
    origin + "/",
    origin + "?x",
    "https://u:p@host",
  ])
    assert.equal(
      await probe(value, () => {
        throw Error();
      }),
      "configuration",
    );
});
test("rejects stale or false readiness and challenges without logging payloads", async () => {
  for (const [response, result] of [
    [Response.json(report(), { status: 503 }), "unready"],
    [Response.json({ ok: true }), "unready"],
    [Response.json({ ...report(), ok: false }), "unready"],
    [Response.json(report("2020-01-01T00:00:00.000Z")), "stale"],
    [Response.json(report("invalid")), "stale"],
    [Response.redirect(origin), "access"],
    [new Response("challenge"), "unexpected"],
    [
      new Response("x".repeat(17000), {
        headers: { "Content-Type": "application/json" },
      }),
      "unexpected",
    ],
    [
      Response.json(report(), { headers: { "cf-mitigated": "challenge" } }),
      "access",
    ],
    [
      Response.json(report(), { headers: { "set-cookie": "private" } }),
      "access",
    ],
    [
      Response.json(report(), { headers: { "cf-cache-status": "HIT" } }),
      "cache",
    ],
    [Response.json(report(), { headers: { age: "1" } }), "cache"],
  ])
    assert.equal(await probe(origin, () => response), result);
  assert.equal(
    await probe(origin, () => {
      throw Error("private");
    }),
    "transport-or-body",
  );
});
test("deadline covers a stalled body", async () => {
  const keepAlive = setTimeout(() => {}, 2000);
  try {
    assert.equal(
      await probe(
        origin,
        (_, { signal }) =>
          new Response(
            new ReadableStream({
              start(controller) {
                signal.addEventListener("abort", () =>
                  controller.error(signal.reason),
                );
              },
            }),
            { headers: { "content-type": "application/json" } },
          ),
        20,
      ),
      "timeout",
    );
  } finally {
    clearTimeout(keepAlive);
  }
});
