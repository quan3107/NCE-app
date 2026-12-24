/**
 * Location: tests/apiClientAnonymousFence.test.ts
 * Purpose: Verify anonymous admission and session changes.
 * Why: Required requests must fail before fetch and optional ones must not cross a login.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { ApiError, apiClient } from "../src/lib/apiClient";
import { AuthCoordinator } from "../src/lib/auth-coordinator";
import { authBridge } from "../src/lib/authBridge";

function configureAnonymousSession() {
  const coordinator = new AuthCoordinator();
  coordinator.finishBootstrap();
  authBridge.configure({
    waitUntilReady: () => coordinator.waitUntilReady(),
    admit: (mode) => coordinator.admit(mode),
    isCurrent: (value) => coordinator.isCurrent(value),
  });
  return coordinator;
}

test("anonymous required admission rejects with the ApiError contract", async (t) => {
  const coordinator = configureAnonymousSession();
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({ ok: true }));

  try {
    await assert.rejects(
      () => apiClient("/anonymous-required", { auth: "required" }),
      (error: unknown) => error instanceof ApiError && error.status === 401,
    );
    assert.equal(fetch.mock.callCount(), 0);
  } finally {
    coordinator.dispose();
    authBridge.reset();
  }
});

test("anonymous optional work aborts when login changes the session", async () => {
  const coordinator = configureAnonymousSession();
  let requestSignal: AbortSignal | undefined;
  let requestStarted!: () => void;
  const started = new Promise<void>((resolve) => {
    requestStarted = resolve;
  });
  let releaseResponse!: () => void;
  const responseGate = new Promise<void>((resolve) => {
    releaseResponse = resolve;
  });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (_input, init) => {
    requestSignal = init?.signal ?? undefined;
    requestStarted();
    await responseGate;
    return Response.json({ visibility: "public-before-login" });
  };

  try {
    const request = apiClient<{ visibility: string }>(
      "http://localhost:4000/api/v1/public-course",
      { auth: "optional" },
    );
    await started;
    coordinator.authenticate("login-token", {
      id: "user-after-login",
      role: "student",
    });
    assert.equal(requestSignal?.aborted, true);
    releaseResponse();
    await assert.rejects(request, /session changed/i);
  } finally {
    coordinator.dispose();
    globalThis.fetch = originalFetch;
    authBridge.reset();
  }
});
