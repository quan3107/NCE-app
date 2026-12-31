// DEP-16 negative controls for host verification using synthetic receipts.
import test from "node:test";
import assert from "node:assert/strict";
import { reconcile } from "./integrity.mjs";

const before = {
  run: "one",
  mode: "burst",
  target: "db",
  roster: "fixture",
  history: "unchanged",
};
const submission = {
  kind: "submission",
  id: "work",
  assignmentId: "a",
  studentId: "s",
  status: "submitted",
  payload: { content: "essay", version: 1 },
};
const grade = {
  id: "g",
  graderId: "t",
  raw: "70.00",
  final: "70.00",
  feedback: "Good",
};
const draft = {
  ...submission,
  id: "draft",
  assignmentId: "b",
  status: "draft",
};
const revision = { ...draft, payload: { content: "revised", version: 1 } };
const result = {
  ...before,
  isolation: true,
  complete: true,
  acknowledged: 5,
  writes: [
    submission,
    { kind: "grade", submissionId: "work", grade },
    draft,
    draft,
    revision,
  ],
};
const after = {
  ...before,
  mailAttempts: 0,
  work: [
    {
      id: "work",
      assignmentId: "a",
      studentId: "s",
      status: "graded",
      payload: submission.payload,
      previous: [],
    },
    {
      id: "draft",
      assignmentId: "b",
      studentId: "s",
      status: "draft",
      payload: revision.payload,
      previous: [draft.payload],
    },
  ],
  grades: [{ submissionId: "work", ...grade }],
};

test("accept a no-op draft and a later revision, submission and grade", () => {
  assert.equal(reconcile(before, after, result).acknowledged, 5);
});
for (const status of ["submitted", "late"]) {
  test("retain an identical draft when " + status + " and later graded", () => {
    const final = { ...submission, status };
    const state = structuredClone(after);
    state.work[0].previous = [submission.payload];
    const receipts = {
      ...result,
      acknowledged: 6,
      writes: [
        { ...submission, status: "draft" },
        final,
        ...result.writes.slice(1),
      ],
    };
    assert.equal(reconcile(before, state, receipts).grades, 1);
    assert.throws(() => reconcile(before, after, receipts));
  });
}
for (const [name, change] of Object.entries({
  "missing work": (s) => s.work.pop(),
  "extra work": (s) => s.work.push(s.work[0]),
  "wrong learner": (s) => (s.work[0].studentId = "other"),
  "dropped revision": (s) => (s.work[1].previous = []),
  "changed historical grade": (s) => (s.history = "different"),
  "wrong assignment": (s) => (s.work[0].assignmentId = "c"),
  "wrong score": (s) => (s.grades[0].final = "69.00"),
  "missing grade": (s) => (s.grades = []),
  "attempted mail": (s) => (s.mailAttempts = 1),
  "database change": (s) => (s.target = "elsewhere"),
})) {
  test("reject " + name, () => {
    const state = structuredClone(after);
    change(state);
    assert.throws(() => reconcile(before, state, result));
  });
}
test("require matching complete evidence and isolation", () => {
  for (const invalid of [
    { run: "other" },
    { mode: "other" },
    { complete: false },
    { isolation: false },
    { acknowledged: 4 },
  ])
    assert.throws(() => reconcile(before, after, { ...result, ...invalid }));
});
