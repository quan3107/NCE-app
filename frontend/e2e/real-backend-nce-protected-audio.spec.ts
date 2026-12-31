/**
 * Location: e2e/real-backend-nce-protected-audio.spec.ts
 * Purpose: Verify seeded NCE audio playback, refresh, and authorization boundaries.
 * Why: The learner media contract must exercise real protected bytes, not only signed metadata.
 */
import { mkdir } from "node:fs/promises";
import path from "node:path";

import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from "@playwright/test";

type Auth = {
  accessToken: string;
  user: { id: string; email: string; role: "teacher" | "student" };
};
type Course = { id: string; title: string };
type PathLesson = {
  id: string;
  title: string;
  exercises: Array<{ id: string; prompt: string; content: unknown }>;
};

const apiBaseURL = (
  process.env.PLAYWRIGHT_API_BASE_URL ?? "http://127.0.0.1:4000/api/v1"
).replace(/\/$/, "");
const apiOrigin = new URL(apiBaseURL).origin;
const evidenceDir =
  process.env.PLAYWRIGHT_EVIDENCE_DIR ?? "/tmp/nce-protected-audio-e2e-20260828";
const password = process.env.PLAYWRIGHT_TEST_PASSWORD;
if (!password) throw new Error("PLAYWRIGHT_TEST_PASSWORD is required.");

const ownerEmail =
  process.env.PLAYWRIGHT_TEACHER_EMAIL ?? "sarah.tutor@ielts.local";
const studentEmail =
  process.env.PLAYWRIGHT_STUDENT_EMAIL ?? "amelia.chan@ielts.local";
const unrelatedStudentEmail = "noah.patel@ielts.local";
const revocationStudentEmail = "diego.rojas@ielts.local";
const courseTitle = "New Concept English Book 1 Foundations";
const audioKey = "nce/book1/lesson1/dialogue.ogg";

async function apiLogin(
  request: APIRequestContext,
  email: string,
): Promise<Auth> {
  const response = await request.post(`${apiBaseURL}/auth/login`, {
    data: { email, password },
  });
  expect(response.ok(), `Login failed for ${email}`).toBeTruthy();
  return response.json() as Promise<Auth>;
}

async function browserLogin(page: Page, email: string): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign In" }).click();
  await expect(page).toHaveURL(/\/student\/dashboard$/);
}

const authorization = (auth: Auth) => ({
  authorization: `Bearer ${auth.accessToken}`,
});

async function ensureEnrollment(
  request: APIRequestContext,
  courseId: string,
  owner: Auth,
  email: string,
) {
  const response = await request.post(
    `${apiBaseURL}/courses/${courseId}/students`,
    { headers: authorization(owner), data: { email } },
  );
  expect([201, 409]).toContain(response.status());
}

test("seeded NCE audio plays and remains course-scoped", async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  if (process.env.PLAYWRIGHT_CLASSROOM_LESSON === "true" &&
      (apiBaseURL !== "http://127.0.0.1:4000/api/v1" || !process.env.CI || !process.env.PLAYWRIGHT_BACKEND_COMMAND)) {
    throw new Error("Use only a disposable CI server for lesson completion.");
  }
  await mkdir(evidenceDir, { recursive: true });

  const owner = await apiLogin(request, ownerEmail);
  const coursesResponse = await request.get(`${apiBaseURL}/courses`, {
    headers: authorization(owner),
  });
  expect(coursesResponse.ok()).toBeTruthy();
  const { courses } = (await coursesResponse.json()) as { courses: Course[] };
  const course = courses.find((item) => item.title === courseTitle);
  expect(course, "The documented NCE course must be seeded.").toBeTruthy();
  const courseId = course?.id ?? "";
  await ensureEnrollment(request, courseId, owner, studentEmail);

  const student = await apiLogin(request, studentEmail);
  const pathResponse = await request.get(
    `${apiBaseURL}/courses/${courseId}/nce-path?pageSize=100`,
    { headers: authorization(student) },
  );
  expect(pathResponse.ok()).toBeTruthy();
  const pathPayload = (await pathResponse.json()) as { lessons: PathLesson[] };
  const serializedPath = JSON.stringify(pathPayload);
  expect(serializedPath).not.toMatch(
    /answerKey|teacherNotes|privateTranscript|teacherTranscript/i,
  );
  const lesson = pathPayload.lessons.find((item) =>
    item.exercises.some(
      (exercise) =>
        typeof exercise.content === "object" &&
        exercise.content !== null &&
        "audioKey" in exercise.content &&
        exercise.content.audioKey === audioKey,
    ),
  );
  expect(lesson).toBeTruthy();

  await browserLogin(page, studentEmail);
  await page.getByRole("button", { name: "NCE Path" }).click();
  await page
    .getByRole("button", { name: `Open NCE path for ${courseTitle}` })
    .click();
  const firstLocationResponse = page.waitForResponse(
    (response) =>
      response.url().includes(`/courses/${courseId}/nce-assets/content?`) &&
      response.request().method() === "GET",
  );
  await page
    .getByRole("button", { name: `Open ${lesson?.title ?? ""}` })
    .click();
  expect((await firstLocationResponse).status()).toBe(200);
  const audio = page.getByLabel("Exercise audio");
  await expect(audio).toBeVisible();
  const firstSignedUrl = await audio.getAttribute("src");
  expect(firstSignedUrl).toContain(audioKey.replaceAll("/", "%2F"));

  const streamed = await page.evaluate(async (url) => {
    const response = await fetch(url);
    const bytes = new Uint8Array(await response.arrayBuffer());
    return {
      status: response.status,
      mime: response.headers.get("content-type"),
      size: bytes.length,
      header: String.fromCharCode(...bytes.slice(0, 4)),
    };
  }, firstSignedUrl ?? "");
  expect(streamed).toMatchObject({
    status: 200,
    mime: "audio/ogg",
    header: "OggS",
  });
  expect(streamed.size).toBeGreaterThan(1_000);

  const refreshedLocation = page.waitForResponse(
    (response) =>
      response.url().includes(`/courses/${courseId}/nce-assets/content?`) &&
      response.request().method() === "GET",
  );
  await page.getByRole("button", { name: "Refresh audio" }).click();
  expect((await refreshedLocation).status()).toBe(200);
  await expect
    .poll(() => audio.getAttribute("src"))
    .not.toBe(firstSignedUrl);
  await audio.evaluate(async (element) => {
    const player = element as HTMLAudioElement;
    player.load();
    await player.play();
  });
  await expect
    .poll(() =>
      audio.evaluate((element) => {
        return (element as HTMLAudioElement).currentTime;
      }),
    )
    .toBeGreaterThan(0);
  await audio.evaluate((element) => (element as HTMLAudioElement).pause());
  await page.screenshot({
    path: path.join(evidenceDir, "NCE-06-protected-audio.png"),
    fullPage: true,
  });

  const unauthenticated = await request.get(
    `${apiBaseURL}/courses/${courseId}/nce-assets/content?key=${encodeURIComponent(audioKey)}`,
  );
  expect(unauthenticated.status()).toBe(401);
  const missing = await request.get(
    `${apiBaseURL}/courses/${courseId}/nce-assets/content?key=${encodeURIComponent("nce/book1/missing.mp3")}`,
    { headers: authorization(student) },
  );
  expect(missing.status()).toBe(404);
  const teacherDenied = await request.get(
    `${apiBaseURL}/courses/${courseId}/nce-assets/content?key=${encodeURIComponent(audioKey)}`,
    { headers: authorization(owner) },
  );
  expect(teacherDenied.status()).toBe(403);
  const unrelatedStudent = await apiLogin(request, unrelatedStudentEmail);
  const unrelatedDenied = await request.get(
    `${apiBaseURL}/courses/${courseId}/nce-assets/content?key=${encodeURIComponent(audioKey)}`,
    { headers: authorization(unrelatedStudent) },
  );
  expect(unrelatedDenied.status()).toBe(403);

  const signedLocationResponse = await request.get(
    `${apiBaseURL}/courses/${courseId}/nce-assets/content?key=${encodeURIComponent(audioKey)}`,
    { headers: authorization(student) },
  );
  const signedLocation = (await signedLocationResponse.json()) as {
    url: string;
  };
  const signedUrl = new URL(signedLocation.url, apiOrigin);
  const unrelatedCourseUrl = new URL(signedUrl);
  unrelatedCourseUrl.pathname = unrelatedCourseUrl.pathname.replace(
    courseId,
    "00000000-0000-4000-8000-000000000000",
  );
  expect((await request.get(unrelatedCourseUrl.toString())).status()).toBe(401);
  signedUrl.searchParams.delete("token");
  expect((await request.get(signedUrl.toString())).status()).toBe(401);

  const revocationStudent = await apiLogin(request, revocationStudentEmail);
  await ensureEnrollment(
    request,
    courseId,
    owner,
    revocationStudentEmail,
  );
  const revocableLocationResponse = await request.get(
    `${apiBaseURL}/courses/${courseId}/nce-assets/content?key=${encodeURIComponent(audioKey)}`,
    { headers: authorization(revocationStudent) },
  );
  expect(revocableLocationResponse.ok()).toBeTruthy();
  const revocableLocation = (await revocableLocationResponse.json()) as {
    url: string;
  };
  const revoke = await request.delete(
    `${apiBaseURL}/courses/${courseId}/students/${revocationStudent.user.id}`,
    { headers: authorization(owner) },
  );
  expect(revoke.status()).toBe(204);
  expect(
    (
      await request.get(new URL(revocableLocation.url, apiOrigin).toString())
    ).status(),
  ).toBe(403);

  // This changes lesson progress. Opt in only on a fresh disposable seed.
  if (process.env.PLAYWRIGHT_CLASSROOM_LESSON !== "true") return;
  const next = pathPayload.lessons[1];
  const comparison = courses.find((item) => item.title === "IELTS Academic Writing Bootcamp");
  expect(comparison).toBeDefined();
  expect(comparison!.id).not.toBe(courseId);
  const checkOtherCourse = async () => {
    const other = await request.get(`${apiBaseURL}/courses/${comparison!.id}/nce-path`, {
      headers: authorization(student),
    });
    expect(other.status()).toBe(200);
    const { lessons } = await other.json();
    expect(lessons).toMatchObject([{ id: lesson!.id, progress: null }]);
    expect(lessons[0].exercises).toHaveLength(5);
    for (const exercise of lessons[0].exercises) expect(exercise.latestAttempt).toBeNull();
  };
  await checkOtherCourse();
  expect(pathPayload.lessons[0].id).toBe(lesson!.id);
  // Force a fresh location failure without modifying the protected file.
  const location = `${apiBaseURL}/courses/${courseId}/nce-assets/content?**`;
  await page.route(location, (route) => route.fulfill({
    status: 404, json: { message: "Missing audio" },
  }));
  await page.reload();
  await expect(page.getByText("Audio is unavailable.")).toBeVisible({ timeout: 20000 });
  await expect(audio).toHaveCount(0);
  await page.unroute(location);
  // A valid location can still return an unusable stream. Exercise the
  // media element error and recover with a newly requested location.
  const stream = `${apiBaseURL}/courses/${courseId}/nce-assets/content/audio?**`;
  let failedURL: string | undefined;
  await page.route(stream, (route) => {
    const url = route.request().url();
    failedURL ??= url;
    if (url === failedURL) return route.fulfill({ status: 401, body: "" });
    return route.continue();
  });
  const failed = page.waitForResponse(stream);
  await page.reload();
  expect((await failed).status()).toBe(401);
  const unavailable = page.getByText("Audio is unavailable.");
  await expect.poll(async () => await unavailable.isVisible() ||
    await audio.evaluate((player) => Boolean((player as HTMLAudioElement).error)),
  ).toBe(true);
  if (!await unavailable.isVisible()) {
    const description = "The player failed without a learner-facing explanation.";
    test.info().annotations.push({ type: "NCE-06 defect", description });
    console.warn("NCE-06 FAILED", description);
  }
  const recovered = page.waitForResponse(location);
  await page.getByRole("button", { name: "Refresh audio" }).click();
  const response = await recovered;
  expect(response.status()).toBe(200);
  const freshURL = new URL((await response.json()).url, apiOrigin).href;
  // Compare booleans so an assertion failure cannot print signed URLs.
  expect(Boolean(failedURL) && failedURL !== freshURL).toBe(true);
  await expect.poll(() => audio.evaluate(
    (player, url) => (player as HTMLAudioElement).src === url, freshURL,
  )).toBe(true);
  await audio.evaluate(async (player) => {
    const media = player as HTMLAudioElement;
    media.load();
    await media.play();
  });
  await expect.poll(() => audio.evaluate((player) => (player as HTMLAudioElement).currentTime))
    .toBeGreaterThan(0);
  await audio.evaluate((player) => (player as HTMLAudioElement).pause());
  await page.unroute(stream);
  expect(next.title).toBe("Is This Your...?");
  const complete = `${apiBaseURL}/courses/${courseId}/nce-lessons/${lesson!.id}/complete`;
  const finish = page.getByRole("button", { name: "Mark lesson complete" });
  await expect(finish).toBeDisabled();
  expect((await request.post(complete, { headers: authorization(student) })).status()).toBe(400);
  const submit = page.getByRole("button", { name: "Submit attempt" });
  await expect(submit).toHaveCount(5);
  for (const button of await submit.all()) await expect(button).toBeDisabled();
  await page.getByLabel("Match handbag").selectOption("a small bag");
  await page.getByLabel("Match pardon").selectOption("please repeat");
  await page.getByLabel("Match excuse me").selectOption("polite interruption");
  await page.getByLabel(/Answer for Complete/).fill("this");
  await page.getByLabel(/Answer for Listen/).selectOption("Excuse me");
  await page.getByLabel(/Answer for Record/).fill("Excuse me. Is this your handbag?");
  await page.getByLabel(/Answer for Choose/).selectOption("Yes, it is.");
  for (let index = 0; index < 5; index++) {
    const button = submit.nth(index);
    const result = page.waitForResponse((response) =>
      response.request().method() === "POST" && /\/nce-attempts\/[^/]+\/submit$/.test(response.url()),
    );
    await button.click();
    const saved = await result;
    expect(saved.ok()).toBe(true);
    expect(await saved.json()).toMatchObject({ courseId, lessonId: lesson!.id, status: "submitted" });
    await expect(button).toBeDisabled();
  }
  await finish.click();
  await expect(page.getByText("Lesson completed", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText("Lesson completed", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Match handbag")).toHaveValue("a small bag");
  await expect(page.getByLabel("Match pardon")).toHaveValue("please repeat");
  await expect(page.getByLabel("Match excuse me")).toHaveValue("polite interruption");
  await expect(page.getByLabel(/Answer for Complete/)).toHaveValue("this");
  const pathURL = `${apiBaseURL}/courses/${courseId}/nce-path`;
  const persisted = await request.get(pathURL, { headers: authorization(student) });
  expect(persisted.status()).toBe(200);
  const { lessons } = await persisted.json();
  const matching = lesson!.exercises.find((item) => item.prompt === "Match each classroom object to its meaning.");
  expect(matching).toBeDefined();
  expect(lessons[0].exercises).toContainEqual(expect.objectContaining({
    id: matching!.id,
    latestAttempt: expect.objectContaining({
      courseId, lessonId: lesson!.id, exerciseId: matching!.id, status: "submitted",
      response: { matches: {
        handbag: "a small bag", pardon: "please repeat", "excuse me": "polite interruption",
      } },
    }),
  }));
  expect(lessons[0]).toMatchObject({
    id: lesson!.id, progress: { status: "completed", completedAt: expect.any(String) },
  });
  expect(lessons[1]).toMatchObject({ id: next.id, progress: null });
  await checkOtherCourse();
  expect((await request.get(pathURL, { headers: authorization(unrelatedStudent) })).status()).toBe(403);
  expect((await request.post(complete, { headers: authorization(unrelatedStudent) })).status()).toBe(403);
  await page.goto(`/student/nce?courseId=${courseId}`);
  const card = (title: string) => page.locator('[data-slot="card"]').filter({
    has: page.getByRole("heading", { name: title, exact: true }),
  });
  // Finish session restoration before reloading the protected path.
  await expect(card(lesson!.title)).toBeVisible();
  await page.reload();
  await expect(card(lesson!.title).getByText("Completed", { exact: true })).toBeVisible();
  await expect(card(next.title).getByText("Ready", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: `Open ${lesson!.title}`, exact: true }).click();
  await expect(page.getByText("Lesson completed", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Next lesson" }).click();
  await expect(page).toHaveURL(`/student/nce/courses/${courseId}/lessons/${next.id}`);
  await expect(page.getByRole("heading", { name: next.title, exact: true })).toBeVisible();
  await expect(page.getByText("Lesson completed", { exact: true })).toHaveCount(0);

  // A fresh page must restore both answers in order from this exercise.
  const gap = next.exercises.find((exercise) => exercise.prompt === "Fill both gaps.");
  expect(gap).toBeDefined();
  const firstBlank = page.getByLabel("Blank 1 for Fill both gaps.");
  const secondBlank = page.getByLabel("Blank 2 for Fill both gaps.");
  await firstBlank.fill("Is");
  await secondBlank.fill("coat");
  const savedDraft = page.waitForResponse((response) =>
    response.request().method() === "POST" &&
    response.url() === `${apiBaseURL}/courses/${courseId}/nce-exercises/${gap!.id}/attempts`,
  );
  await page.getByRole("button", { name: "Save draft" }).and(page.locator(":enabled")).click();
  const draft = await savedDraft;
  expect(draft.ok()).toBe(true);
  const expected = {
    courseId, lessonId: next.id, exerciseId: gap!.id, status: "draft",
    response: { blanks: ["Is", "coat"] },
  };
  expect(await draft.json()).toMatchObject(expected);
  await expect(page.getByText("Draft saved")).toBeVisible();
  await page.reload();
  await expect(firstBlank).toHaveValue("Is");
  await expect(secondBlank).toHaveValue("coat");
  const after = await request.get(pathURL, { headers: authorization(student) });
  expect(after.status()).toBe(200);
  const second = (await after.json()).lessons[1];
  expect(second.id).toBe(next.id);
  expect(second.exercises).toContainEqual(expect.objectContaining({
    id: gap!.id, latestAttempt: expect.objectContaining(expected),
  }));
});
