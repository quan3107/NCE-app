// DEP-16 negative controls for host verification using synthetic receipts.
import test from "node:test";
import assert from "node:assert/strict";
import { matchWrites, reconcile } from "./integrity.mjs";

const before = {
  run: "one",
  mode: "burst",
  active: ["s"],
  teachers: { a: "t", b: "t" },
  enrolled: { a: ["s"], b: ["s"] },
  files: [],
  target: "db",
  due: { a: "2026-10-01T00:00:00Z" },
  roster: "fixture",
  history: "unchanged",
};
const submission = {
  kind: "submission",
  id: "work",
  assignmentId: "a",
  studentId: "s",
  status: "submitted",
  submittedAt: "2026-09-30T00:00:00Z",
  payload: { content: "essay", version: 1 },
};
const grade = {
  id: "g",
  graderId: "t",
  gradedAt: "2026-10-01T12:00:00Z",
  raw: "70.00",
  final: "70.00",
  feedback: "Good",
};
const draft = {
  ...submission,
  id: "draft",
  assignmentId: "b",
  status: "draft",
  submittedAt: null,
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
      submittedAt: submission.submittedAt,
      payload: submission.payload,
      previous: [],
    },
    {
      id: "draft",
      assignmentId: "b",
      studentId: "s",
      status: "draft",
      submittedAt: null,
      payload: revision.payload,
      previous: [draft.payload],
    },
  ],
  grades: [{ submissionId: "work", ...grade }],
};

test("accept a no-op draft and a later revision, submission and grade", () => {
  assert.equal(matchWrites(before, after, result).acknowledged, 5);
});
for (const status of ["submitted", "late"]) {
  test("retain an identical draft when " + status + " and later graded", () => {
    const final = {
      ...submission,
      status,
      submittedAt:
        status === "late" ? "2026-10-01T00:00:01Z" : submission.submittedAt,
    };
    const state = structuredClone(after);
    state.work[0].submittedAt = final.submittedAt;
    state.work[0].previous = [submission.payload];
    const receipts = {
      ...result,
      acknowledged: 6,
      writes: [
        { ...submission, status: "draft", submittedAt: null },
        final,
        ...result.writes.slice(1),
      ],
    };
    assert.equal(matchWrites(before, state, receipts).grades, 1);
    assert.throws(() => matchWrites(before, after, receipts));
  });
}
for (const [name, change] of Object.entries({
  "wrong timestamp": (s) => (s.work[0].submittedAt = "2026-10-01T00:00:01Z"),
  "missing work": (s) => s.work.pop(),
  "extra work": (s) => s.work.push(s.work[0]),
  "wrong learner": (s) => (s.work[0].studentId = "other"),
  "dropped revision": (s) => (s.work[1].previous = []),
  "grade timestamp": (s) => (s.grades[0].gradedAt = "2026-10-02T00:00:00Z"),
  "wrong assignment": (s) => (s.work[0].assignmentId = "c"),
  "wrong score": (s) => (s.grades[0].final = "69.00"),
  "missing grade": (s) => (s.grades = []),
})) {
  test("reject " + name, () => {
    const state = structuredClone(after);
    change(state);
    assert.throws(() => matchWrites(before, state, result));
  });
}
test("require starter drafts in both paced runs", () => {
  for (const mode of ["compare", "soak"])
    assert.throws(
      () =>
        reconcile(
          { ...before, mode },
          { ...after, work: [], grades: [] },
          { ...result, mode, acknowledged: 0, writes: [] },
        ),
      /Missing paced/,
    );
});
test("check host permissions even if receipts and data agree", () => {
  for (const change of [
    { active: [] },
    { teachers: { a: "other" } },
    { enrolled: { a: [] } },
  ])
    assert.throws(() => matchWrites({ ...before, ...change }, after, result));
});
test("reject a grade predating its submission", () => {
  const early = structuredClone(result);
  const state = structuredClone(after);
  early.writes[1].grade.gradedAt = state.grades[0].gradedAt =
    "2026-09-29T12:00:00Z";
  assert.throws(() => matchWrites(before, state, early), /Unexpected grade/);
});
test("reject empty bursts and unexpected changes on read-only runs", () => {
  const state = { ...after, work: [], grades: [] };
  const empty = { ...result, acknowledged: 0, writes: [] };
  assert.throws(
    () => reconcile(before, state, empty),
    /Incomplete deadline burst/,
  );
  const verify = (change) =>
    reconcile(
      { ...before, mode: "session" },
      { ...state, ...change },
      { ...empty, mode: "session" },
    );
  assert.equal(verify({}).run, "one");
  assert.throws(
    () =>
      reconcile({ ...before, mode: "shared" }, state, {
        ...empty,
        mode: "shared",
        files: [{}],
      }),
    /Unexpected files/,
  );
  for (const change of [
    { history: "changed" },
    { mailAttempts: 1 },
    { target: "elsewhere" },
    { files: [{}] },
  ])
    assert.throws(() => verify(change));
});
test("require matching complete evidence and isolation", () => {
  for (const invalid of [
    { run: "other" },
    { mode: "other" },
    { complete: false },
    { isolation: false },
    { acknowledged: 4 },
  ])
    assert.throws(() =>
      reconcile(
        { ...before, mode: "session" },
        { ...after, work: [], grades: [] },
        { ...result, mode: "session", writes: [], acknowledged: 0, ...invalid },
      ),
    );
});
