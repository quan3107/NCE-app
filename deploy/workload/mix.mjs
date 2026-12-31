// DEP-16 reproduces the current (non-legacy) X-07 action sequence and fixture dates.
import { request, TransientRead } from "./session.mjs";
import { check } from "./integrity.mjs";

export async function submit(vu, assignmentId, status, content, writes) {
  const payload = { version: 1, content };
  const row = await request(
    vu,
    "/assignments/" + assignmentId + "/submissions",
    "POST",
    { status, payload },
    [201],
  );
  check(
    row.id &&
      row.studentId === vu.user.id &&
      row.assignmentId === assignmentId &&
      row.payload.version === 1 &&
      row.payload.content === content.trim() &&
      (status === "draft"
        ? row.status === "draft" && row.submittedAt === null
        : ["submitted", "late"].includes(row.status) && row.submittedAt),
    "Wrong submission acknowledgment",
  );
  writes.push({
    kind: "submission",
    id: row.id,
    studentId: vu.user.id,
    assignmentId,
    status: row.status,
    submittedAt: row.submittedAt,
    payload: { version: 1, content: content.trim() },
  });
  return row;
}
async function drain(vu, path) {
  const items = [];
  let cursor = null,
    pages = 0;
  do {
    const page = await request(
      vu,
      path + (cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""),
    );
    if (!Array.isArray(page.items)) throw new Error("Invalid collection");
    if (path === "/submissions/accessible")
      check(
        page.items.every((row) => row.studentId === vu.user.id),
        "Peer submission exposed",
      );
    items.push(...page.items);
    pages++;
    if (cursor && page.nextCursor === cursor)
      throw new Error("Cursor did not advance");
    cursor = page.nextCursor;
    if (pages > 100) throw new Error("Bound exceeded");
  } while (cursor);
  return { items, pages };
}
// Let all reads drain so a transient failure cannot hide a fatal sibling.
export async function dashboardReads(tasks) {
  const results = await Promise.allSettled(tasks);
  const failed = results.filter((r) => r.status === "rejected");
  if (failed.length)
    throw (
      failed.find((r) => !(r.reason instanceof TransientRead)) ?? failed[0]
    ).reason;
  return results.map((r) => r.value);
}
async function dashboard(vu, fixture) {
  if (vu.user.role === "teacher") {
    const [overview] = await dashboardReads([
      request(vu, "/assignments/overview"),
      ...[
        "/me",
        "/courses",
        "/me/dashboard-config",
        "/config/dashboard-widgets",
        "/notifications",
        "/analytics/teacher",
      ].map((path) => request(vu, path)),
    ]);
    // Fixture navigation chooses a known accessible historical assignment; the dashboard does not fetch its history.
    const courseIds = fixture.courses
      .filter((course) => course.owner === vu.user.id)
      .map((course) => course.id);
    vu.assignments = fixture.assignments.filter((assignment) =>
      courseIds.includes(assignment.courseId),
    );
    return {
      pendingSubmissions: overview.pendingSubmissions,
      recentRows: overview.recentSubmissions.length,
      submissionPages: 0,
    };
  }
  const [a, s] = await dashboardReads([
    drain(vu, "/assignments/accessible"),
    drain(vu, "/submissions/accessible"),
    ...[
      "/me",
      "/courses",
      "/me/dashboard-config",
      "/config/dashboard-widgets",
      "/notifications",
      "/assignments/pending-count",
    ].map((p) => request(vu, p)),
  ]);
  vu.assignments = a.items;
  vu.submissions = s.items;
  return {
    assignmentRows: a.items.length,
    submissionRows: s.items.length,
    assignmentPages: a.pages,
    submissionPages: s.pages,
  };
}

export async function action(vu, step, fixture, writes) {
  const analyticsDay = (day) =>
    new Date(
      Date.parse(`${day}T00:00:00Z`) +
        (fixture.dateShiftDays ?? 0) * 86_400_000,
    )
      .toISOString()
      .slice(0, 10);

  const teacher = vu.user.role === "teacher";
  const seq = step % 6;
  let name, detail;
  // Choose a populated historical assignment, rather than the newest empty future assignment.
  const a = vu.assignments?.find(
    (a) => a.type === "text" && a.title.endsWith(" 1"),
  );
  const s = vu.submissions?.[step % (vu.submissions?.length || 1)];

  if (seq === 0 || !a) {
    name = "dashboard";
    detail = await dashboard(vu, fixture);
  } else if (seq === 1) {
    name = "assignment-detail";
    await request(
      vu,
      teacher
        ? `/assignments/${a.id}/overview`
        : `/courses/${a.courseId}/assignments/${a.id}`,
    );
  } else if (seq === 2) {
    name = "submission-page";
    const response = await request(
      vu,
      teacher
        ? `/submissions/summaries?assignmentId=${a.id}&pending=false&limit=50`
        : `/assignments/${a.id}/submissions?limit=50&offset=0`,
    );
    const page = teacher ? response.items : response;
    if (teacher) vu.submissionCursor = page[24]?.id;
    if (!teacher)
      check(
        page.every(
          (row) => row.studentId === vu.user.id && row.assignmentId === a.id,
        ),
        "Peer submission exposed",
      );
    detail = { rows: page.length };
    if (page.length !== (teacher ? 50 : 1))
      throw new Error("Expected populated historical submission page");
  } else if (seq === 3 && teacher) {
    name = "analytics-filter";
    await request(
      vu,
      `/analytics/teacher?courseId=${a.courseId}&from=${analyticsDay("2026-06-01")}&to=${analyticsDay("2026-09-26")}`,
    );
  } else if (seq === 3) {
    name = "grade-detail";
    const grade = await request(
      vu,
      `/submissions/${s.id}/grade`,
      "GET",
      null,
      s.status === "graded" ? [200] : [404],
    );
    if (s.status === "graded")
      check(
        grade.submissionId === s.id &&
          Number(grade.finalScore) === 65 + (vu.index % 30),
        "Unexpected grade",
      );
    else
      check(
        grade.message === "Grade not found." &&
          grade.details?.identifier === s.id &&
          Object.keys(grade).length === 2 &&
          Object.keys(grade.details).length === 1,
        "Unexpected grade response",
      );
  } else if (seq === 4 && teacher) {
    name = "submission-next-page";
    const { items: page } = await request(
      vu,
      `/submissions/summaries?assignmentId=${a.id}&pending=false&limit=25&cursor=${vu.submissionCursor}`,
    );
    detail = { rows: page.length };
    if (page.length !== 25) throw new Error("Expected 25 rows on scoped page");
  } else if (seq === 4) {
    name = "draft-save";
    const draft = vu.assignments.find(
      (a) => a.type === "text" && a.title.endsWith(" 25"),
    );
    await submit(
      vu,
      draft.id,
      "draft",
      `Performance draft revision ${step}. ${"A considered answer. ".repeat(100)}`,
      writes,
    );
  } else {
    name = "assignment-list";
    if (teacher) await request(vu, "/assignments/summaries?limit=50");
    else await drain(vu, "/assignments/accessible");
  }

  return { name, ...detail };
}

export async function prepareDrafts(actors, writes) {
  for (const vu of actors.slice(0, 48)) {
    const { items } = await request(vu, "/assignments/accessible");
    const draft = items.find(
      (a) => a.type === "text" && a.title.endsWith(" 25"),
    );
    await submit(
      vu,
      draft.id,
      "draft",
      `Performance draft revision 4. ${"A considered answer. ".repeat(100)}`,
      writes,
    );
  }
}
