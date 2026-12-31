// DEP-16 client regressions using synthetic HTTPS responses only.
import test from "node:test";
import assert from "node:assert/strict";
import { originFor, login, rotate, request, isolation } from "./session.mjs";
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
  };
}
function response(user, token = "fresh", status = 200) {
  const headers = new Headers({ "Content-Type": "application/json" });
  headers.append("set-cookie", "refreshToken=; Path=/; Secure; HttpOnly");
  headers.append(
    "set-cookie",
    "refreshToken=" + token + "; Path=/api/v1/auth; Secure; HttpOnly",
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
test("reject a peer reading the owner's grade", async (t) => {
  const actors = Array.from({ length: 50 }, (_, i) => actor(String(i)));
  let i = 0;
  t.mock.method(globalThis, "fetch", async () =>
    Response.json(i < 50 ? { profile: actors[i++].user } : { finalScore: 65 }),
  );
  await assert.rejects(isolation(actors));
});
