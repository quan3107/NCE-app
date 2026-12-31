// DEP-16 verify application throttle evidence independently of the real lockout clock.
import test from "node:test";
import assert from "node:assert/strict";
import { retrySeconds } from "./shared.mjs";
for (const limit of [60, 900])
  test("require a matching " + limit + " second application refusal", () => {
    const reply = {
      status: 429,
      data: {
        details: { code: "AUTH_RATE_LIMITED", retryAfterSeconds: limit },
      },
      retry: null,
    };
    assert.equal(retrySeconds(reply, limit), limit);
    const delayed = {
      ...reply,
      data: {
        details: { code: "AUTH_RATE_LIMITED", retryAfterSeconds: limit - 2 },
      },
    };
    assert.equal(retrySeconds(delayed, limit, 2100), limit - 2);
    assert.throws(() => retrySeconds(delayed, limit, 1100));
    for (const changed of [
      { status: 403 },
      { data: {} },
      { retry: "0" },
      {
        data: { details: { code: "AUTH_RATE_LIMITED", retryAfterSeconds: 1 } },
      },
    ])
      assert.throws(() => retrySeconds({ ...reply, ...changed }, limit));
  });
