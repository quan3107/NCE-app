// DEP-16 host checks compare every acknowledged revision, not just final counts.
import { isDeepStrictEqual as same } from "node:util";

export function check(ok, reason) {
  if (!ok) throw Error(reason);
}

export function reconcile(before, after, result) {
  check(
    result.run === before.run &&
      result.mode === before.mode &&
      result.complete === true,
    "Missing or unrelated run",
  );
  check(before.target && before.target === after.target, "Database changed");
  check(result.isolation === true, "Isolation missing or failed");
  check(
    Array.isArray(result.writes) &&
      result.writes.length === result.acknowledged,
    "Incomplete receipt list",
  );
  check(before.roster === after.roster, "Roster or assignment changed");
  check(
    before.history === after.history,
    "Historical submission or grade changed",
  );
  check(after.mailAttempts === 0, "Email delivery or retry attempted");
  checkMode(before, after, result);
  return matchWrites(before, after, result);
}

// Diagnostic only. Never issue a successful run report from incomplete evidence.
export function inspectPartial(before, after, result) {
  check(
    before.mode === "burst" &&
      result.mode === before.mode &&
      result.run === before.run &&
      before.target === after.target &&
      result.complete === false &&
      result.writes.length === result.acknowledged,
    "Wrong partial run",
  );
  check(
    before.history === after.history &&
      before.roster === after.roster &&
      !after.mailAttempts &&
      same(result.files, after.files),
    "Unexpected partial state",
  );
  matchWrites(before, after, result);
  return {
    run: before.run,
    complete: false,
    matched: result.acknowledged,
    files: after.files.length,
  };
}
export function checkMode(before, after, result) {
  if (before.mode === "burst") {
    const first = after.work.find((row) => row.studentId === before.active[0]);
    check(
      after.work.length === 48 &&
        new Set(after.work.map((row) => row.studentId)).size === 48 &&
        after.work.every(
          (row) =>
            row.assignmentId === before.deadline &&
            ["submitted", "late", "graded"].includes(row.status),
        ) &&
        after.grades.length === 1 &&
        first?.status === "graded",
      "Incomplete deadline burst",
    );
    check(
      after.files.length === 4 &&
        after.files.every(
          (file) => !file.deletedAt && file.key && file.bucket,
        ) &&
        new Set(after.files.map((file) => file.key)).size === 4 &&
        same(
          after.files.map((file) => file.owner).sort(),
          before.active.slice(0, 4).sort(),
        ) &&
        same(result.files, after.files),
      "Incomplete burst files",
    );
    return;
  }
  check(
    !after.files.length &&
      (result.files === undefined || same(result.files, [])),
    "Unexpected files",
  );
  if (["session", "shared"].includes(before.mode)) {
    check(!result.acknowledged, "Unexpected work");
    return;
  }
  check(["compare", "soak"].includes(before.mode), "Unexpected mode");
}

export function matchWrites(before, after, result) {
  const submissions = new Map();
  const grades = new Map();
  for (const receipt of result.writes) {
    if (receipt.kind === "grade") {
      const { submissionId, grade } = receipt;
      const row = submissions.get(submissionId);
      check(
        ["submitted", "late"].includes(row?.status) &&
          !grades.has(submissionId) &&
          before.teachers[row.assignmentId] === grade.graderId &&
          Date.parse(grade.gradedAt) >= Date.parse(row.submittedAt),
        "Unexpected grade",
      );
      grades.set(submissionId, grade);
      row.status = "graded";
      continue;
    }
    check(receipt.kind === "submission", "Unknown write");
    const { id, studentId, assignmentId, status, payload } = receipt;
    check(
      id &&
        before.active.includes(studentId) &&
        before.enrolled[assignmentId]?.includes(studentId) &&
        payload?.version === 1 &&
        ["draft", "submitted", "late"].includes(status),
      "Invalid submission",
    );
    const row = submissions.get(id);
    const submittedAt = receipt.submittedAt;
    if (status === "draft") check(submittedAt === null, "Dated draft");
    else {
      const deadline = Date.parse(before.due[assignmentId]);
      const instant = Date.parse(submittedAt);
      check(
        Number.isFinite(deadline) &&
          Number.isFinite(instant) &&
          status === (instant > deadline ? "late" : "submitted"),
        "Wrong submission time",
      );
    }
    const next = {
      studentId,
      assignmentId,
      status,
      submittedAt,
      payload,
      previous: [],
    };
    if (row) {
      check(
        row.assignmentId === assignmentId &&
          row.studentId === studentId &&
          row.status === "draft",
        "Submission identity or status changed",
      );
      // The API treats an identical draft as a no-op.
      if (status === "draft" && same(row.payload, payload)) continue;
      next.previous = [...row.previous, row.payload];
    }
    submissions.set(id, next);
  }
  check(
    submissions.size === after.work.length &&
      grades.size === after.grades.length,
    "Unexpected row totals",
  );
  if (["compare", "soak"].includes(before.mode)) {
    check(
      after.work.length === 48 &&
        new Set(after.work.map((row) => row.studentId)).size === 48 &&
        after.work.every(
          (row) =>
            before.active.includes(row.studentId) &&
            row.status === "draft" &&
            before.draftAssignments.includes(row.assignmentId),
        ),
      "Missing paced drafts",
    );
  }
  for (const { id, ...row } of after.work) {
    check(
      same(submissions.get(id), row),
      "Missing, altered or reordered submission",
    );
    submissions.delete(id);
  }
  for (const { submissionId, ...row } of after.grades) {
    check(same(grades.get(submissionId), row), "Missing or altered grade");
    grades.delete(submissionId);
  }
  check(!submissions.size && !grades.size, "Lost work");
  return {
    run: before.run,
    mode: before.mode,
    acknowledged: result.acknowledged,
    submissions: after.work.length,
    grades: after.grades.length,
    retainedGrades: 3400,
    mailAttempts: after.mailAttempts,
    isolation: true,
  };
}
