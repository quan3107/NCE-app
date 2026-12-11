// Where: isolated October 21 benchmark. What: record provenance and prepare 48 drafts.
// Why: Match the adopted dataset shape without retaining old credentials or touching its DB.
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import os from "node:os";
import { strictEqual } from "node:assert";
const repo = process.cwd();
const dir = process.env.X07_EVIDENCE_DIR ?? "/tmp/nce-x07-performance-20261021";
const fixture = JSON.parse(readFileSync(`${dir}/fixture.json`));
const { password } = JSON.parse(readFileSync(`${dir}/credentials.json`));
const require = createRequire(`${repo}/backend/package.json`);
const { Client } = require("pg");
const db = new Client({
  connectionString:
    "postgres://postgres:x07-local-owner@127.0.0.1:55448/nce_x07",
});
await db.connect();
const status = execFileSync("git", ["status", "--short"], { encoding: "utf8" });
const fingerprint = (path) =>
  createHash("sha256")
    .update(readFileSync(`${repo}/${path}`))
    .digest("hex");
const environment = {
  date: new Date().toISOString(),
  revision: execFileSync("git", ["rev-parse", "HEAD"], {
    encoding: "utf8",
  }).trim(),
  branch: execFileSync("git", ["branch", "--show-current"], {
    encoding: "utf8",
  }).trim(),
  workingCopyStatus: status,
  node: process.version,
  chromium: execFileSync("/usr/bin/chromium", ["--version"], {
    encoding: "utf8",
  }).trim(),
  os: {
    type: os.type(),
    release: os.release(),
    cpus: os.cpus().length,
    cpuModel: os.cpus()[0].model,
    totalMemoryBytes: os.totalmem(),
  },
  postgres: (await db.query("select version()")).rows[0].version,
  container: {
    name: process.env.X07_CONTAINER_NAME ?? "nce-x07-performance-20261021",
    cpus: 2,
    memoryBytes: 2147483648,
    bind: "127.0.0.1:55448",
  },
  fixtureDateShiftDays: fixture.dateShiftDays,
  changesFromOctober1: [
    "New disposable fixture and random local account password",
    `Fixture and analytics dates shifted forward ${fixture.dateShiftDays ?? 0} days`,
    "Current Chromium version recorded above; October 1 used 152.0.7977.82",
    "Current production builds and installed dependencies",
  ],
  lockfileSha256: Object.fromEntries(
    [
      "package-lock.json",
      "frontend/package-lock.json",
      "backend/package-lock.json",
    ].map((p) => [p, fingerprint(p)]),
  ),
  measuredHarnessSha256: Object.fromEntries(
    [
      "docs/performance/x07/setup.mjs",
      "docs/performance/x07/fixture.mjs",
      "docs/performance/x07/load.mjs",
      "docs/performance/x07/browser.mjs",
    ].map((p) => [p, fingerprint(p)]),
  ),
  externalServices:
    "AI disabled; Google/Brevo dummy credentials; R2 unset; browser non-loopback requests blocked",
};
writeFileSync(`${dir}/environment.json`, JSON.stringify(environment, null, 2));
for (const user of fixture.users
  .filter((u) => u.role === "student")
  .slice(0, 48)) {
  const login = await fetch("http://127.0.0.1:4008/api/v1/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: user.email, password }),
  });
  strictEqual(login.status, 200);
  const { accessToken } = await login.json();
  const assignments = await fetch(
    "http://127.0.0.1:4008/api/v1/assignments/accessible",
    { headers: { authorization: `Bearer ${accessToken}` } },
  );
  strictEqual(assignments.status, 200);
  const draft = (await assignments.json()).items.find(
    (a) => a.type === "text" && a.title.endsWith(" 25"),
  );
  const response = await fetch(
    `http://127.0.0.1:4008/api/v1/assignments/${draft.id}/submissions`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        status: "draft",
        payload: {
          version: 1,
          content: `Performance draft revision 4. ${"A considered answer. ".repeat(100)}`,
        },
      }),
    },
  );
  strictEqual(response.status, 201);
}
const counts = {};
for (const table of [
  "users",
  "courses",
  "enrollments",
  "assignments",
  "submissions",
  "grades",
  "files",
  "audit_logs",
])
  counts[table] = Number(
    (await db.query(`select count(*) from ${table}`)).rows[0].count,
  );
counts.drafts = Number(
  (await db.query("select count(*) from submissions where status='draft'"))
    .rows[0].count,
);
strictEqual(counts.users, 103);
strictEqual(counts.courses, 4);
strictEqual(counts.assignments, 120);
strictEqual(counts.submissions, 4848);
strictEqual(counts.grades, 3400);
strictEqual(counts.drafts, 48);
strictEqual(counts.files, 0);
await db.query("ANALYZE");
writeFileSync(
  `${dir}/preflight.json`,
  JSON.stringify(
    {
      date: new Date().toISOString(),
      counts,
      draftsCreatedThroughRealApi: true,
    },
    null,
    2,
  ),
);
console.log(
  JSON.stringify({ ready: true, counts, dateShiftDays: fixture.dateShiftDays }),
);
await db.end();
