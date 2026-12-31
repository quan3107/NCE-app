// DEP-16 private host job. Keep owner access, SQL and snapshots off the runner.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import {
  lstatSync,
  realpathSync,
  readFileSync,
  writeFileSync,
  readdirSync,
} from "node:fs";
import { monitor, resources } from "./resources.mjs";
import { check, reconcile, inspectPartial } from "./integrity.mjs";

const require = createRequire(
  new URL("../../backend/package.json", import.meta.url),
);
const { Client } = require("pg");
const env = process.env;
const [action, mode] = process.argv.slice(2);
const dir = env.X07_EVIDENCE_DIR;
const read = (name) =>
  JSON.parse(readFileSync(dir + "/" + name + ".json", "utf8"));
const write = (name, object) =>
  writeFileSync(dir + "/" + name + ".json", JSON.stringify(object), {
    flag: "wx",
    mode: 0o600,
  });
const hash = (value) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");

// Include all original rows, even deleted ones. New work must match private receipts.
async function snapshot(db) {
  await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  const rows = async (sql) => (await db.query(sql)).rows;
  const roster = await rows("SELECT * FROM users ORDER BY id");
  check(
    roster.length === 103 &&
      roster.every(
        (u) =>
          u.email.endsWith("@x07.example.test") &&
          !u.deletedAt &&
          u.status === "active",
      ),
    "Unexpected accounts",
  );
  const courses = await rows("SELECT * FROM courses ORDER BY id");
  const assignments = await rows("SELECT * FROM assignments ORDER BY id");
  const enrollments = await rows("SELECT * FROM enrollments ORDER BY id");
  check(
    courses.length === 4 &&
      assignments.length === 120 &&
      enrollments.length === 200,
    "Fixture size mismatch",
  );
  const activity = await rows(
    "SELECT *, day::text AS calendar_day FROM learning_activity_days ORDER BY student_id, course_id, day",
  );
  const fixture = read("fixture");
  const seededDay = new Date(
    Date.parse("2026-09-19T00:00:00Z") + fixture.dateShiftDays * 86400000,
  );
  const seeded = activity.filter(
    (row) => row.calendar_day === seededDay.toISOString().slice(0, 10),
  );
  check(
    seeded.length === 100 &&
      seeded.every(
        (row, i) =>
          row.student_id === fixture.users[i].id &&
          row.course_id === fixture.courses[i < 50 ? 0 : 2].id,
      ) &&
      (action === "after" || activity.length === 100),
    "Missing historical activity",
  );
  const coverage = await rows(
    "SELECT * FROM learning_activity_coverage ORDER BY id",
  );
  const [{ today }] = await rows(
    "SELECT (now() AT TIME ZONE 'UTC')::date::text AS today",
  );
  const active = fixture.users.slice(0, 48).map((u) => u.id);
  if (action === "after") {
    const { today: start } = read("before");
    for (const row of activity) {
      if (seeded.includes(row)) continue;
      check(
        row.calendar_day >= start &&
          row.calendar_day <= today &&
          active.includes(row.student_id) &&
          enrollments.some(
            (e) =>
              e.user_id === row.student_id &&
              e.course_id === row.course_id &&
              !e.deletedAt,
          ),
        "Unexpected activity",
      );
    }
  }
  const original =
    "id BETWEEN '70000000-0000-4000-8000-000000010000' AND '70000000-0000-4000-8000-000000014799'";
  const existing = await rows(
    "SELECT * FROM submissions WHERE " + original + " ORDER BY id",
  );
  const gradesBefore = await rows(
    "SELECT * FROM grades WHERE submission_" + original + " ORDER BY id",
  );
  check(
    existing.length === 4800 &&
      existing.every((row) => !row.deletedAt) &&
      gradesBefore.length === 3400 &&
      gradesBefore.every((row) => !row.deletedAt && row.graded_at) &&
      hash(
        existing.filter((row) => row.status === "graded").map((row) => row.id),
      ) === hash(gradesBefore.map((row) => row.submission_id).sort()),
    "Missing historical rows",
  );
  const saved = await rows(
    "SELECT * FROM submissions WHERE NOT (" + original + ")",
  );
  const work = saved.map((row) => {
    check(
      !row.deletedAt && Boolean(row.submitted_at) === (row.status !== "draft"),
      "Invalid submission state",
    );
    const previous = row.revision_history.map((version) => {
      check(
        version.status === "draft" && version.grade === null,
        "Invalid historical state",
      );
      return version.payload;
    });
    return {
      id: row.id,
      studentId: row.student_id,
      assignmentId: row.assignment_id,
      status: row.status,
      submittedAt: row.submitted_at?.toISOString() ?? null,
      payload: row.payload,
      previous,
    };
  });
  const grades = (
    await rows("SELECT * FROM grades WHERE NOT (submission_" + original + ")")
  ).map((row) => {
    check(
      !row.deletedAt &&
        row.graded_at &&
        !row.band &&
        !row.adjustments &&
        !row.rubric_breakdown,
      "Invalid grade state",
    );
    return {
      submissionId: row.submission_id,
      id: row.id,
      graderId: row.grader_id,
      gradedAt: row.graded_at.toISOString(),
      raw: row.raw_score,
      final: row.final_score,
      feedback: row.feedback_md,
    };
  });
  const files = await rows(
    'SELECT id,owner_user_id AS owner,bucket,key,size::int,mime,checksum,"deletedAt" FROM files ORDER BY id',
  );
  check(action === "after" || !files.length, "Unexpected fixture files");
  const [mail] =
    await rows(`SELECT count(*)::int AS attempts FROM notifications WHERE channel='email' AND
    (attempt_count<>0 OR last_attempt_at IS NOT NULL OR sent_at IS NOT NULL OR status IN ('sending','sent','delivery_unknown'))`);
  await db.query("COMMIT");
  return {
    roster: hash([roster, courses, assignments, enrollments]),
    history: hash([existing, gradesBefore, seeded, coverage]),
    today,
    active,
    files,
    teachers: Object.fromEntries(
      assignments.map((a) => [
        a.id,
        courses.find((c) => c.id === a.course_id).owner_teacher_id,
      ]),
    ),
    enrolled: Object.fromEntries(
      assignments.map((a) => [
        a.id,
        enrollments
          .filter((e) => e.course_id === a.course_id && !e.deletedAt)
          .map((e) => e.user_id),
      ]),
    ),
    deadline: assignments.find((a) => a.title === "Course 1 Essay 26").id,
    due: Object.fromEntries(
      assignments.map((a) => [a.id, a.due_at?.toISOString()]),
    ),
    draftAssignments: fixture.assignments
      .filter((a) => /^Course [12] Essay 25$/.test(a.title))
      .map((a) => a.id),
    mailAttempts: mail.attempts,
    work,
    grades,
  };
}

async function prepare(db) {
  check(!readdirSync(dir).length, "Expected empty private directory");
  const { populate } = await import("../../docs/performance/x07/fixture.mjs");
  const bcrypt = require("bcrypt");
  const day = Math.floor(
    (Date.now() - Date.parse("2026-09-26T00:00:00Z")) / 86400000,
  );
  const actors = [];
  const result = await populate(db, dir, day, async (user) => {
    const password = randomBytes(24).toString("hex");
    if (
      user.role === "teacher" ||
      (user.role === "student" && actors.length < 48)
    )
      actors.push({ ...user, password });
    return bcrypt.hash(password, 10);
  });
  const state = await snapshot(db);
  check(
    !state.mailAttempts && !state.work.length && !state.grades.length,
    "Dirty fixture",
  );
  write("prepared", { roster: state.roster, history: state.history });
  write("actors", actors);
  return result;
}

async function main() {
  process.umask(0o077);
  process.env.TZ = "UTC";
  const stat = lstatSync(dir);
  check(
    stat.isDirectory() &&
      stat.uid === process.getuid() &&
      !(stat.mode & 0o077) &&
      realpathSync(dir) === dir,
    "Private directory required",
  );
  check(
    env.X07_CONFIRM === "disposable-mail-blocked" &&
      env.NCE_WORKERS_PAUSED === "true",
    "Require isolated rehearsal",
  );
  const target = new URL(env.DIRECT_URL);
  check(
    target.protocol === "postgresql:" &&
      target.hostname === "127.0.0.1" &&
      target.username === "postgres" &&
      ["/nce_test", "/nce"].includes(target.pathname) &&
      !target.search &&
      !target.hash,
    "Private owner connection required",
  );
  const db = new Client({ connectionString: target.href });
  await db.connect();
  try {
    const [database] = (
      await db.query(`SELECT system_identifier::text AS cluster, current_database() AS name,
      current_user AS actor, current_setting('server_version_num')::int / 10000 AS major FROM pg_control_system()`)
    ).rows;
    check(
      database.cluster === env.X07_CLUSTER &&
        database.major === 17 &&
        database.actor === "postgres" &&
        "/" + database.name === target.pathname,
      "Wrong target",
    );
    if (action === "prepare") {
      const [empty] = (
        await db.query(`SELECT NOT EXISTS (SELECT FROM users) AND NOT EXISTS (SELECT FROM courses)
        AND NOT EXISTS (SELECT FROM notifications) AND NOT EXISTS (SELECT FROM pg_stat_activity
        WHERE datname=current_database() AND pid<>pg_backend_pid()) AS ok`)
      ).rows;
      check(empty.ok, "Expected unused database");
      return await prepare(db);
    }
    if (action === "monitor") return await monitor(db, dir, read("before"));
    let state = await snapshot(db);
    state.target = hash(database);
    if (action === "before") {
      check(
        ["session", "compare", "soak", "shared", "burst"].includes(mode),
        "Unknown mode",
      );
      check(
        !state.mailAttempts && !state.work.length && !state.grades.length,
        "Require a clean fixture copy",
      );
      const prepared = read("prepared");
      check(
        prepared.history === state.history && prepared.roster === state.roster,
        "Fixture changed after setup",
      );
      let deadline;
      if (mode === "burst") {
        // Move only the synthetic assignment on the approved disposable installation.
        check(
          env.X07_BURST === "isolated-transfer-window",
          "Require isolated burst",
        );
        const result = await db.query(
          "UPDATE assignments SET due_at=date_trunc('milliseconds', now())+interval '2 minutes' WHERE id=$1 AND title='Course 1 Essay 26' AND type='text' AND \"deletedAt\" IS NULL RETURNING due_at",
          [state.deadline],
        );
        check(result.rowCount === 1, "Missing deadline");
        deadline = result.rows[0].due_at.toISOString();
        state = { ...(await snapshot(db)), target: state.target };
        check(state.due[state.deadline] === deadline, "Unexpected deadline");
      }
      const run = randomUUID();
      write("before", { ...state, run, mode });
      write("run", { run, mode, deadline });
      return { mode, ready: true };
    }
    if (action === "after" && readdirSync(dir).includes("partial.json")) {
      const diagnostic = inspectPartial(read("before"), state, read("partial"));
      write("diagnostic", diagnostic);
      throw Error("Incomplete burst");
    }
    check(action === "after", "Unknown command");
    const report = reconcile(read("before"), state, read("receipts"));
    if (["soak", "compare"].includes(report.mode)) {
      const timing = read("timing");
      check(
        timing.complete === true &&
          timing.api.n > 0 &&
          timing.draft.n > 0 &&
          Number.isInteger(timing.errors) &&
          timing.errors >= 0 &&
          timing.errors <= timing.api.n &&
          timing.run === report.run &&
          timing.mode === report.mode &&
          timing.endUtc - timing.startUtc ===
            (report.mode === "compare" ? 300000 : 3600000),
        "Unexpected measurement",
      );
      const samples = readFileSync(dir + "/samples.jsonl", "utf8")
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line));
      report.resources = resources(samples, timing);
    }
    write("verified", report);
    return report;
  } finally {
    await db.end();
  }
}
try {
  console.log(JSON.stringify(await main()));
} catch {
  console.error(
    "Host workload check failed. Keep evidence private and withhold acceptance.",
  );
  process.exitCode = 1;
}
