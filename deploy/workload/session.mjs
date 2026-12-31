// DEP-16 HTTPS client. Keep credentials scoped to the approved API and one actor.
import { check } from "./integrity.mjs";

export function originFor(target, approval) {
  const url = new URL(target);
  check(
    url.protocol === "https:" &&
      target === url.origin &&
      target === approval &&
      process.env.NODE_TLS_REJECT_UNAUTHORIZED !== "0",
    "Require approved HTTPS origin",
  );
  return url.origin;
}

export function identity(vu, user) {
  check(
    user?.id === vu.user.id && user.role === vu.user.role,
    "Unexpected identity",
  );
}

export async function bounded(response, max = 16 * 1024 * 1024) {
  const chunks = [];
  let length = 0;
  for await (const chunk of response.body) {
    length += chunk.byteLength;
    check(length <= max, "Response too large");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, length);
}
// Validate the two directives emitted by auth.cookies.ts, including legacy deletion.
function refreshCookie(headers) {
  let active;
  for (const header of headers.getSetCookie()) {
    const [pair, ...parts] = header.split(";");
    if (pair.split("=")[0].trim() !== "refreshToken") continue;
    const attributes = new Map();
    for (const part of parts) {
      const [name, ...rest] = part.split("=");
      const key = name.trim().toLowerCase();
      check(!attributes.has(key), "Conflicting cookie attributes");
      attributes.set(key, rest.join("=").trim());
    }
    check(
      attributes.get("secure") === "" &&
        attributes.get("httponly") === "" &&
        !attributes.has("domain"),
      "Unexpected cookie scope",
    );
    if (
      pair === "refreshToken=" &&
      attributes.get("path") === "/" &&
      attributes.get("expires") === "Thu, 01 Jan 1970 00:00:00 GMT" &&
      !attributes.has("max-age")
    )
      continue;
    const age = attributes.get("max-age");
    check(
      !active &&
        /^refreshToken=[A-Za-z0-9_-]+$/.test(pair) &&
        attributes.get("path") === "/api/v1/auth" &&
        /^[1-9]\d*$/.test(age) &&
        Number.isSafeInteger(Number(age) * 1000),
      "Invalid refresh cookie",
    );
    active = { cookie: pair, seconds: Number(age) };
  }
  check(active, "Missing refresh cookie");
  return active;
}

export class TransientRead extends Error {}
export async function request(
  vu,
  path,
  method = "GET",
  body,
  expected = [200, 201],
  format = "json",
) {
  const start = performance.now();
  const login = path === "/auth/login",
    refresh = path === "/auth/refresh";
  const headers = {};
  if (refresh) {
    check(vu.cookie && vu.expires > start, "Missing cookie");
    headers.cookie = vu.cookie;
  } else if (!login) headers.authorization = "Bearer " + vu.token;
  if (body) headers["content-type"] = "application/json";
  let status = 0,
    bytes = 0,
    ok = false;
  try {
    const response = await fetch(vu.origin + "/api/v1" + path, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      redirect: "manual",
      signal: AbortSignal.timeout(30000),
    });
    status = response.status;
    if (
      method === "GET" &&
      !response.headers.has("cf-mitigated") &&
      [408, 500, 502, 503, 504].includes(status) &&
      response.headers.get("content-type")?.split(";")[0] === "application/json"
    ) {
      await bounded(response);
      throw new TransientRead();
    }
    check(
      !response.headers.has("cf-mitigated") && expected.includes(status),
      "Unexpected API status",
    );
    const type = response.headers.get("content-type")?.split(";")[0];
    check(
      type === (format === "csv" ? "text/csv" : "application/json"),
      "Unexpected API response",
    );
    const raw = await bounded(response);
    bytes = raw.byteLength;
    const text = new TextDecoder().decode(raw);
    const data = format === "csv" ? text : JSON.parse(text);
    if ((login || refresh) && status === 200) {
      identity(vu, data.user);
      const { cookie, seconds } = refreshCookie(response.headers);
      check(
        !vu.issued.has(cookie) &&
          typeof data.accessToken === "string" &&
          data.accessToken.length > 0,
        "Invalid session rotation",
      );
      vu.issued.add(cookie);
      vu.expires = start + seconds * 1000;
      vu.cookie = cookie;
      vu.token = data.accessToken;
      vu.authTime = start;
    }
    ok = true;
    if (login || refresh)
      return {
        status,
        retry: response.headers.get("retry-after"),
        data: status === 200 ? undefined : data,
      };
    return data;
  } catch (e) {
    if (
      method === "GET" &&
      (e.name === "TimeoutError" ||
        ["ECONNRESET", "UND_ERR_SOCKET", "ETIMEDOUT"].includes(
          e.cause?.code ?? e.code,
        ))
    )
      throw new TransientRead();
    throw e;
  } finally {
    vu.record?.({
      start,
      ms: performance.now() - start,
      status,
      bytes,
      ok,
      auth: login || refresh,
      draft: body?.status === "draft",
      index: vu.index,
    });
  }
}

export function login(vu, expected = [200], password = vu.user.password) {
  return request(
    vu,
    "/auth/login",
    "POST",
    { email: vu.user.email, password },
    expected,
  );
}
export function rotate(vu, expected = [200]) {
  return request(vu, "/auth/refresh", "POST", {}, expected);
}
export async function isolation(actors) {
  for (const vu of actors) identity(vu, (await request(vu, "/me")).profile);
  // Prove existence with the owner before testing a classmate and an unrelated teacher.
  const path = "/submissions/70000000-0000-4000-8000-000000010000/grade";
  const grade = await request(actors[0], path);
  check(
    grade.id === "70000000-0000-4000-8000-000000020001" &&
      grade.submissionId === path.split("/")[2] &&
      Number(grade.finalScore) === 65,
    "Unexpected owner grade",
  );
  for (const vu of [actors[1], actors[49]]) {
    const denied = await request(vu, path, "GET", null, [404]);
    check(
      denied.message === "Grade not found." &&
        Object.keys(denied).every((k) => ["message", "details"].includes(k)) &&
        Object.keys(denied.details).join() === "identifier" &&
        denied.details.identifier === path.split("/")[2],
      "Unexpected grade exposure",
    );
  }
}
