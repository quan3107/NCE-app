// DEP-16 client regressions using synthetic HTTPS responses only.
import test from "node:test";
import assert from "node:assert/strict";
import {
  originFor,
  login,
  rotate,
  request,
  isolation,
  bounded,
} from "./session.mjs";
const origin = "https://api.example.test";
function actor(id) {
  return {
    user: {
      id,
      role: "student",
      password: "synthetic",
      email: id + "@x07.example.test",
    },
    origin,
    issued: new Set(),
  };
}
function response(user, token = "fresh", status = 200) {
  const headers = new Headers({ "Content-Type": "application/json" });
  headers.append(
    "set-cookie",
    "refreshToken=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Secure; HttpOnly",
  );
  headers.append(
    "set-cookie",
    "refreshToken=" +
      token +
      "; Path=/api/v1/auth; Secure; HttpOnly; Max-Age=3600",
  );
  return new Response(JSON.stringify({ accessToken: "session", user }), {
    status,
    headers,
  });
}
test("pin an exact HTTPS origin", () => {
  assert.equal(originFor(origin, origin), origin);
  for (const bad of [
    "http://test",
    "https://user@host",
    origin + "/v1",
    origin + "?x",
    origin + "#frag",
  ])
    assert.throws(() => originFor(bad, bad));
  assert.throws(() => originFor(origin, "https://unapproved.example.test"));
});
test("isolate cookies, rotate twice and use no forwarding headers", async (t) => {
  const a = actor("one"),
    b = actor("two");
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.ok(url.startsWith(origin + "/api/v1/"));
    assert.equal(options.redirect, "manual");
    assert.ok(options.signal);
    calls.push(options.headers);
    return response(
      calls.length === 2 ? b.user : a.user,
      "token" + calls.length,
    );
  });
  await login(a);
  await login(b);
  await rotate(a);
  await rotate(a);
  await request(a, "/me");
  assert.deepEqual(
    calls.map((c) => c.cookie),
    [
      undefined,
      undefined,
      "refreshToken=token1",
      "refreshToken=token3",
      undefined,
    ],
  );
  assert.equal(b.cookie, "refreshToken=token2");
  assert.equal(a.cookie, "refreshToken=token4");
  assert.deepEqual(calls.at(-1), { authorization: "Bearer session" });
  for (const headers of calls)
    assert.ok(
      Object.keys(headers).every((k) =>
        ["authorization", "content-type", "cookie"].includes(k),
      ),
    );
});
test("fail closed on identity, cookie, redirect and challenge errors", async (t) => {
  const a = actor("one");
  const challenge = response(a.user);
  challenge.headers.set("cf-mitigated", "challenge");
  const insecure = response(a.user);
  insecure.headers.set(
    "set-cookie",
    "refreshToken=value; HttpOnly; Path=/api/v1/auth",
  );
  const replies = [
    response(a.user),
    response(a.user),
    response(actor("other").user),
    insecure,
    challenge,
    new Response("", { status: 302 }),
  ];
  t.mock.method(globalThis, "fetch", async () => replies.shift());
  await login(a);
  while (replies.length) await assert.rejects(rotate(a));
  assert.equal(a.cookie, "refreshToken=fresh");
});
test("reject recycled cookies, shared values and immediate expiry", async (t) => {
  const a = actor("one"),
    b = actor("two");
  b.issued = a.issued;
  const expired = response(a.user);
  expired.headers.set(
    "set-cookie",
    "refreshToken=c; Secure; HttpOnly; Path=/api/v1/auth; Max-Age=0",
  );
  const replies = [
    response(a.user, "a"),
    response(b.user, "a"),
    response(a.user, "b"),
    response(a.user, "a"),
    expired,
  ];
  t.mock.method(globalThis, "fetch", async () => replies.shift());
  await login(a);
  await assert.rejects(login(b));
  await rotate(a);
  await assert.rejects(rotate(a));
  await assert.rejects(rotate(a));
});
for (const path of [
  "/api/v1/auth",
  "/; Path=/api/v1/auth",
  "/;pAtH = /api/v1/auth",
])
  test("reject a deletion for " + path + " after issuance", async (t) => {
    const a = actor("one");
    const res = response(a.user);
    res.headers.append(
      "set-cookie",
      "refreshToken=; Path=" +
        path +
        "; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; Secure",
    );
    t.mock.method(globalThis, "fetch", async () => res);
    await assert.rejects(login(a));
  });
test("cancel oversized decoded responses", async () => {
  let cancelled = false;
  const stream = new ReadableStream({
    pull(controller) {
      controller.enqueue(new Uint8Array(2));
    },
    cancel() {
      cancelled = true;
    },
  });
  await assert.rejects(bounded(new Response(stream), 3));
  assert.ok(cancelled);
});
for (const wrong of [true, false])
  test(
    wrong
      ? "reject a different learner with the same score"
      : "reject a peer reading the owner's grade",
    async (t) => {
      const owner = {
        id: "70000000-0000-4000-8000-000000020001",
        submissionId: "70000000-0000-4000-8000-000000010000",
        finalScore: 65,
      };
      const actors = Array.from({ length: 50 }, (_, i) => actor(String(i)));
      let i = 0;
      t.mock.method(globalThis, "fetch", async () =>
        Response.json(
          i < 50
            ? { profile: actors[i++].user }
            : wrong
              ? {
                  ...owner,
                  submissionId: "70000000-0000-4000-8000-000000011440",
                }
              : owner,
        ),
      );
      await assert.rejects(
        isolation(actors),
        wrong ? /Unexpected owner grade/ : /Unexpected API status/,
      );
    },
  );
