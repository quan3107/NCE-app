// DEP-16 burst boundaries. Exercise the complete host contract without storage or identities.
import test from "node:test";
import assert from "node:assert/strict";
import { reconcile, inspectPartial } from "./integrity.mjs";
import { transfer, verifyGrade, settle } from "./burst.mjs";

test("drain a launched wave before returning a failure", async () => {
  let saved = false;
  await assert.rejects(
    settle([
      Promise.reject(Error("failed")),
      new Promise((resolve) =>
        setImmediate(() => {
          saved = true;
          resolve();
        }),
      ),
    ]),
  );
  assert.equal(saved, true);
});
test("both grade endpoints return feedback, not the request field", () => {
  const expected = {
    id: "id",
    graderId: "teacher",
    gradedAt: "2026-09-26T12:00:10Z",
    feedback: "Good",
  };
  const grade = {
    ...expected,
    submissionId: "work",
    rawScore: "70",
    finalScore: "70",
  };
  verifyGrade(grade, "work", expected);
  verifyGrade({ ...grade, graderName: "Teacher" }, "work", expected);
  assert.throws(() =>
    verifyGrade(
      { ...grade, feedback: undefined, feedbackMd: "Good" },
      "work",
      expected,
    ),
  );
});
test("match a full burst and reject changed object locations", () => {
  const active = Array.from({ length: 48 }, (_, i) => "student" + i);
  const before = {
    run: "b",
    mode: "burst",
    target: "db",
    roster: "fixture",
    history: "original",
    active,
    deadline: "essay",
    teachers: { essay: "teacher" },
    enrolled: { essay: active },
    due: { essay: "2026-09-26T12:00:00Z" },
  };
  const submissions = active.map((studentId) => ({
    id: "id" + studentId,
    assignmentId: "essay",
    studentId,
    status: "submitted",
    submittedAt: "2026-09-26T11:59:58Z",
    payload: { version: 1, content: studentId },
  }));
  const files = active.slice(0, 4).map((owner) => ({
    owner,
    id: "id" + owner,
    key: "uploads/" + owner,
    bucket: "synthetic",
    deletedAt: null,
    mime: "application/pdf",
    size: 1024,
    checksum: "a".repeat(64),
  }));
  const submissionId = submissions[0].id;
  const grade = {
    id: "grade",
    graderId: "teacher",
    raw: "70.00",
    final: "70.00",
    feedback: "Good",
    gradedAt: "2026-09-26T12:00:10Z",
  };
  const writes = [
    ...submissions.map((row) => ({ ...row, kind: "submission" })),
    { kind: "grade", submissionId, grade },
  ];
  const result = {
    ...before,
    complete: true,
    isolation: true,
    files,
    writes,
    acknowledged: writes.length,
  };
  const after = {
    ...before,
    grades: [{ submissionId, ...grade }],
    files: structuredClone(files),
    mailAttempts: 0,
    work: submissions.map((s, i) => ({
      ...s,
      status: i ? s.status : "graded",
      previous: [],
    })),
  };
  assert.equal(reconcile(before, after, result).submissions, 48);
  const partial = {
    ...result,
    complete: false,
    acknowledged: 47,
    writes: writes.slice(1, 48),
  };
  const state = { ...after, work: after.work.slice(1), grades: [] };
  assert.equal(inspectPartial(before, state, partial).matched, 47);
  assert.throws(() => reconcile(before, state, partial));
  assert.throws(() => inspectPartial(before, after, partial));
  after.files[0].bucket = "other";
  assert.throws(() => reconcile(before, after, result));
  after.files[0].bucket = "synthetic";
  [after.files[0].key, after.files[1].key] = [files[1].key, files[0].key];
  assert.throws(() => reconcile(before, after, result));
});
test("pin storage origin without session headers or redirects", async (t) => {
  const origin = "https://storage.example.test";
  const signed = origin + "/bucket/file?X-Amz-Signature=test";
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls++;
    assert.equal(options.redirect, "manual");
    assert.deepEqual(options.headers, {});
    return new Response("ok");
  });
  await transfer(origin, signed, "bucket", "file");
  for (const url of [
    signed.replace("https:", "http:"),
    signed.replace("storage", "other"),
    origin + "/bucket/file",
    signed.replace("bucket", "other"),
    signed.replace("file", "wrong"),
  ])
    await assert.rejects(transfer(origin, url, "bucket", "file"));
  const virtual = origin.replace("storage", "bucket.storage");
  const virtualUrl = signed.replace(origin, virtual);
  await assert.rejects(transfer(virtual, virtualUrl, "bucket", "file"));
  await transfer(
    virtual,
    virtualUrl.replace("/bucket/file", "/file"),
    "bucket",
    "file",
  );
  assert.equal(calls, 2);
});
