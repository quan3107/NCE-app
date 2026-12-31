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
      const cookies = response.headers
        .getSetCookie()
        .filter(
          (c) =>
            c.startsWith("refreshToken=") &&
            !(
              /^refreshToken=;/.test(c) &&
              /; Path=\/(?:;|$)/.test(c) &&
              /; Expires=Thu, 01 Jan 1970 00:00:00 GMT(?:;|$)/i.test(c) &&
              !/; Max-Age=/i.test(c)
            ),
        );
      const cookie = cookies[0]?.split(";")[0];
      const ages = cookies[0]
        ?.split(/;\s*/)
        .filter((a) => /^Max-Age=/i.test(a));
      const seconds = Number(ages?.[0]?.split("=")[1]);
      const value = decodeURIComponent(cookie ?? "");
      check(
        cookies.length === 1 &&
          /^refreshToken=[A-Za-z0-9_-]+$/.test(cookie) &&
          cookies[0].match(/; Path=/gi)?.length === 1 &&
          /; Secure(?:;|$)/i.test(cookies[0]) &&
          /; HttpOnly(?:;|$)/i.test(cookies[0]) &&
          /; Path=\/api\/v1\/auth(?:;|$)/.test(cookies[0]) &&
          !/; Domain=/i.test(cookies[0]) &&
          ages.length === 1 &&
          /^Max-Age=[1-9]\d*$/i.test(ages[0]) &&
          Number.isSafeInteger(seconds) &&
          !vu.issued.has(value) &&
          typeof data.accessToken === "string" &&
          data.accessToken.length > 0,
        "Invalid session rotation",
      );
      vu.issued.add(value);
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
