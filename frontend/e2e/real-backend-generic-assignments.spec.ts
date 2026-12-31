/**
 * Location: e2e/real-backend-generic-assignments.spec.ts
 * Purpose: Exercise generic assignment, submission, upload, and download stories.
 * Why: ASG-13 and STU-03 through STU-06 require real browser and authoritative API evidence.
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { checkEmptyGrades, checkExamples, checkGrade, restrictGradingContext } from './classroom-grades';

import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { checkDownload, retrySecondUpload } from './classroom-files';

type AuthResponse = {
  accessToken: string;
  user: { fullName: string; id: string; email: string; role: 'teacher' | 'student' };
};

type AssignmentResponse = {
  id: string;
  courseId: string;
  title: string;
  type: 'text' | 'link' | 'file';
  dueAt: string | null;
  publishedAt: string | null;
  assignmentConfig: { version: 1; maxScore: number };
};

type SubmissionResponse = {
  id: string;
  assignmentId: string;
  payload: Record<string, unknown>;
  status: 'submitted' | 'late';
};

const apiBaseURL = (process.env.PLAYWRIGHT_API_BASE_URL ?? 'http://127.0.0.1:4000/api/v1').replace(/\/$/, '');
const evidenceDir = process.env.PLAYWRIGHT_EVIDENCE_DIR ?? '/tmp/nce-generic-e2e-20260828';
const password = process.env.PLAYWRIGHT_TEST_PASSWORD;
if (!password) {
  throw new Error('PLAYWRIGHT_TEST_PASSWORD is required.');
}
const teacherEmail = process.env.PLAYWRIGHT_TEACHER_EMAIL ?? 'sarah.tutor@ielts.local';
const studentEmail = process.env.PLAYWRIGHT_STUDENT_EMAIL ?? 'amelia.chan@ielts.local';
const otherStudentEmail = 'noah.patel@ielts.local';
const courseTitle = 'IELTS Academic Writing Bootcamp';
// The local transport fixture does not prove live R2 behavior.
const localStorageFixture = process.env.PLAYWRIGHT_STORAGE_FIXTURE === 'true';
const storageEnabled = localStorageFixture || process.env.PLAYWRIGHT_R2_ENABLED === 'true';
if (localStorageFixture && (
  apiBaseURL !== 'http://127.0.0.1:4000/api/v1' ||
  process.env.PLAYWRIGHT_R2_ENABLED === 'true' ||
  process.env.PLAYWRIGHT_BACKEND_COMMAND !== 'node --experimental-test-module-mocks tests/fixtures/classroom-storage.mjs' ||
  !process.env.CI
)) throw new Error('Use only the isolated loopback storage command without server reuse.');
const roleLandingPath: Record<AuthResponse['user']['role'], string> = {
  teacher: '/teacher/dashboard',
  student: '/student/dashboard',
};

async function loginThroughBrowser(page: Page, email: string): Promise<AuthResponse> {
  const loginResponse = page.waitForResponse(
    (response) => response.request().method() === 'POST' && response.url() === `${apiBaseURL}/auth/login`,
  );
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign In' }).click();
  const response = await loginResponse;
  expect(response.ok()).toBeTruthy();
  const auth = (await response.json()) as AuthResponse;
  await expect(page).toHaveURL(new RegExp(`${roleLandingPath[auth.user.role]}$`));
  await expect(
    page.locator('header button').filter({ has: page.locator('[data-slot="avatar"]') }),
  ).toBeVisible();
  return auth;
}

async function loginThroughApi(request: APIRequestContext, email: string): Promise<AuthResponse> {
  const response = await request.post(`${apiBaseURL}/auth/login`, {
    data: { email, password },
  });
  expect(response.ok(), `API login failed for ${email}`).toBeTruthy();
  return (await response.json()) as AuthResponse;
}

async function logoutThroughBrowser(page: Page): Promise<void> {
  await page
    .locator('header button')
    .filter({ has: page.locator('[data-slot="avatar"]') })
    .click();
  await page.getByRole('menuitem', { name: 'Logout' }).click();
  await expect(page).toHaveURL(/\/login$/);
}

async function selectCourse(page: Page): Promise<void> {
  await page.getByLabel('Course').click();
  await page.getByRole('option', { name: courseTitle }).click();
}

async function createGenericAssignment(
  page: Page,
  input: {
    type: AssignmentResponse['type'];
    title: string;
    maxScore: number;
    publish: boolean;
    dueAt?: string | null;
  },
): Promise<AssignmentResponse> {
  const typeLabels = {
    text: 'Text Response',
    link: 'Link Response',
    file: 'File Upload',
  } as const;
  await page.goto('/teacher/assignments/create');
  await page.getByRole('button', { name: new RegExp(typeLabels[input.type], 'i') }).click();
  await page.getByLabel('Title').fill(input.title);
  await selectCourse(page);
  await page.getByLabel('Description').fill(`Instructions for ${input.title}`);
  if (input.dueAt !== null) {
    await page.getByLabel('Due Date').fill(input.dueAt ?? '2030-08-30T12:00');
  }
  await page.getByLabel('Maximum Score').fill(String(input.maxScore));

  const createResponse = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' && /\/courses\/[^/]+\/assignments$/.test(new URL(response.url()).pathname),
  );
  await page
    .getByRole('button', {
      name: input.publish ? 'Create & Publish' : 'Save Draft',
    })
    .click();
  const response = await createResponse;
  expect(response.status()).toBe(201);
  const assignment = (await response.json()) as AssignmentResponse;
  expect(assignment).toMatchObject({
    title: input.title,
    type: input.type,
    assignmentConfig: { version: 1, maxScore: input.maxScore },
  });
  expect(Boolean(assignment.publishedAt)).toBe(input.publish);
  await expect(page).toHaveURL(/\/teacher\/assignments$/);
  return assignment;
}

async function openStudentAssignment(page: Page, title: string): Promise<void> {
  await page.goto('/student/assignments');
  await page.getByRole('heading', { name: title }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
}

test('generic assignments enforce real submission and storage contracts', async ({ browser, page, request }) => {
  test.setTimeout(120_000);
  const runGrades = process.env.PLAYWRIGHT_CLASSROOM_GRADES === 'true';
  if (runGrades) await restrictGradingContext(page);
  if (!runGrades) test.info().annotations.push({
    type: 'grading omitted', description: 'Requires PLAYWRIGHT_CLASSROOM_GRADES=true on disposable CI.',
  });
  await mkdir(evidenceDir, { recursive: true });
  const createdAssignments: AssignmentResponse[] = [];

  try {
    await loginThroughBrowser(page, teacherEmail);

    // ASG-13: invalid forms remain local, then draft and published states persist.
    await page.goto('/teacher/assignments/create');
    await page.getByRole('button', { name: /text response/i }).click();
    await page.getByRole('button', { name: 'Create & Publish' }).click();
    await expect(page.getByText('Assignment title is required.')).toBeVisible();
    await page.getByLabel('Title').fill('Invalid generic assignment');
    await page.getByRole('button', { name: 'Create & Publish' }).click();
    await expect(page.getByText('Please select a course.')).toBeVisible();
    await selectCourse(page);
    await page.getByRole('button', { name: 'Create & Publish' }).click();
    await expect(page.getByText('Due date is required before publishing.')).toBeVisible();
    await page.getByLabel('Due Date').fill('2030-08-30T12:00');
    for (const [value, message] of [
      ['0', 'Maximum score must be greater than 0 and no more than 10,000.'],
      ['75.125', 'Maximum score must have at most two decimal places.'],
      ['75.000000000000001', 'Maximum score must have at most two decimal places.'],
    ]) {
      await page.getByLabel('Maximum Score').fill(value);
      await page.getByRole('button', { name: 'Create & Publish' }).click();
      await expect(page.getByText(message)).toBeVisible();
    }

    const suffix = Date.now();
    const textAssignment = await createGenericAssignment(page, {
      type: 'text', title: `E2E Generic Text ${suffix}`, maxScore: 75, publish: false, dueAt: null,
    });
    createdAssignments.push(textAssignment);
    expect(textAssignment.dueAt).toBeNull();

    const studentApiAuth = await loginThroughApi(request, studentEmail);
    const hiddenDraftResponse = await request.get(`${apiBaseURL}/courses/${textAssignment.courseId}/assignments`, {
      headers: { authorization: `Bearer ${studentApiAuth.accessToken}` },
    });
    expect(hiddenDraftResponse.ok()).toBeTruthy();
    expect(
      ((await hiddenDraftResponse.json()) as AssignmentResponse[]).some(
        (assignment) => assignment.id === textAssignment.id,
      ),
    ).toBe(false);

    await page.goto(`/teacher/assignments/${textAssignment.id}/edit`);
    await expect(page.getByLabel('Due Date')).toHaveValue('');
    await page.getByRole('button', { name: 'Publish Now' }).click();
    await expect(page.getByText('Due date is required before publishing.')).toBeVisible();

    const stillHiddenResponse = await request.get(
      `${apiBaseURL}/courses/${textAssignment.courseId}/assignments`,
      { headers: { authorization: `Bearer ${studentApiAuth.accessToken}` } },
    );
    expect(stillHiddenResponse.ok()).toBeTruthy();
    expect(
      ((await stillHiddenResponse.json()) as AssignmentResponse[]).some(
        (assignment) => assignment.id === textAssignment.id,
      ),
    ).toBe(false);

    const futureDeadline = '2030-08-31T12:00';
    await page.getByLabel('Due Date').fill(futureDeadline);
    const publishResponse = page.waitForResponse(
      (response) =>
        response.request().method() === 'PATCH' && response.url().endsWith(`/assignments/${textAssignment.id}`),
    );
    await page.getByRole('button', { name: 'Publish Now' }).click();
    const publishedResponse = await publishResponse;
    expect(publishedResponse.ok()).toBeTruthy();
    const publishedAssignment = (await publishedResponse.json()) as AssignmentResponse;
    expect(publishedAssignment.publishedAt).not.toBeNull();
    expect(publishedAssignment.dueAt).not.toBeNull();
    expect(new Date(publishedAssignment.dueAt as string).getTime()).toBeGreaterThan(Date.now());

    await expect(page).toHaveURL(/\/teacher\/assignments$/);
    await page.goto(`/teacher/assignments/${textAssignment.id}/edit`);
    await expect(page.getByLabel('Due Date')).toHaveValue(futureDeadline);
    await page.reload();
    await expect(page.getByLabel('Due Date')).toHaveValue(futureDeadline);

    const visibleResponse = await request.get(`${apiBaseURL}/courses/${textAssignment.courseId}/assignments`, {
      headers: { authorization: `Bearer ${studentApiAuth.accessToken}` },
    });
    const visibleAssignment = ((await visibleResponse.json()) as AssignmentResponse[]).find(
      (assignment) => assignment.id === textAssignment.id,
    );
    expect(visibleAssignment?.dueAt).toBe(publishedAssignment.dueAt);

    const linkAssignment = await createGenericAssignment(page, {
      type: 'link',
      title: `E2E Generic Link ${suffix}`,
      maxScore: runGrades ? 75 : 40,
      publish: true,
    });
    const fileAssignment = await createGenericAssignment(page, {
      type: 'file',
      title: `E2E Generic File ${suffix}`,
      maxScore: 100,
      publish: true,
    });
    createdAssignments.push(linkAssignment, fileAssignment);
    const fileAssignmentCard = page.getByText(fileAssignment.title);
    await expect(fileAssignmentCard).toBeVisible();
    await expect(page.getByText(linkAssignment.title)).toBeVisible();
    await fileAssignmentCard.scrollIntoViewIfNeeded();
    await page.screenshot({
      path: path.join(evidenceDir, 'ASG-13-published-generic.png'),
    });

    await logoutThroughBrowser(page);
    const studentAuth = await loginThroughBrowser(page, studentEmail);

    // STU-03: blank text is rejected and one authoritative response survives reload.
    await openStudentAssignment(page, textAssignment.title);
    await page.getByRole('button', { name: 'Submit Assignment' }).click();
    await page.getByRole('button', { name: 'Submit', exact: true }).click();
    await expect(page.getByText('Please add your submission before sending.')).toBeVisible();
    const textContent = 'A substantive E2E text response.';
    await page.getByLabel('Your Response').fill(textContent);
    const textSubmissionResponse = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        response.url().endsWith(`/assignments/${textAssignment.id}/submissions`),
    );
    await page.getByRole('button', { name: 'Submit', exact: true }).click();
    const textSubmission = (await (await textSubmissionResponse).json()) as SubmissionResponse;
    expect(textSubmission.payload).toMatchObject({
      content: textContent,
      version: 1,
    });
    await page.reload();
    await expect(page.getByText(textContent)).toBeVisible();
    await expect(page.getByText(/Version 1/)).toBeVisible();
    await page.screenshot({
      path: path.join(evidenceDir, 'STU-03-text-submission.png'),
    });

    // STU-04: malformed links fail server validation; safe http links persist and render inertly.
    await openStudentAssignment(page, linkAssignment.title);
    await page.getByRole('button', { name: 'Submit Assignment' }).click();
    await page.getByRole('button', { name: 'Submit', exact: true }).click();
    await expect(page.getByText('Please add your submission before sending.')).toBeVisible();
    await page.getByLabel('Submission Link').fill('javascript:alert(1)');
    const invalidLinkResponse = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        response.url().endsWith(`/assignments/${linkAssignment.id}/submissions`),
    );
    await page.getByRole('button', { name: 'Submit', exact: true }).click();
    expect((await invalidLinkResponse).status()).toBe(400);
    const validLink = 'https://example.com/e2e-work';
    await page.getByLabel('Submission Link').fill(validLink);
    const linkSubmissionResponse = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        response.url().endsWith(`/assignments/${linkAssignment.id}/submissions`),
    );
    await page.getByRole('button', { name: 'Submit', exact: true }).click();
    const linkSubmission = (await (await linkSubmissionResponse).json()) as SubmissionResponse;
    expect(linkSubmission.payload).toMatchObject({
      link: validLink,
      version: 1,
    });
    await page.reload();
    const renderedLink = page.getByRole('link', { name: validLink });
    await expect(renderedLink).toHaveAttribute('href', validLink);
    await expect(renderedLink).toHaveAttribute('rel', 'noopener noreferrer');
    await page.screenshot({
      path: path.join(evidenceDir, 'STU-04-link-submission.png'),
    });

    // Grade only the disposable local demo assignment. Use separate sessions.
    if (runGrades) {
      const teacher = await browser.newPage();
      try {
        await restrictGradingContext(teacher);
        const grader = await loginThroughBrowser(teacher, teacherEmail);
        const peer = await loginThroughApi(request, 'noah.patel@ielts.local');
        await checkGrade(page, teacher, apiBaseURL, textSubmission.id, textAssignment,
          studentAuth.accessToken, peer.accessToken, grader, linkSubmission.id);
        await checkExamples(page, teacher, apiBaseURL, textAssignment.courseId, studentAuth.accessToken, grader.accessToken, async (kind, maxScore) => {
          const example = await createGenericAssignment(teacher, {
            type: 'text', title: `E2E Generic ${kind} ${suffix}`, maxScore, publish: true,
          });
          createdAssignments.push(example);
          return example;
        });
        await logoutThroughBrowser(teacher);
        await loginThroughBrowser(teacher, 'sofia.mendes@ielts.local');
        await checkEmptyGrades(teacher);
        await logoutThroughBrowser(teacher);
      } finally {
        await teacher.close();
      }
      return; // Never enter storage or select a file in grading mode.
    }

    // STU-05: the real sign/complete APIs back a browser upload; canonical metadata is submitted.
    await openStudentAssignment(page, fileAssignment.title);
    await page.getByRole('button', { name: 'Submit Assignment' }).click();
    await page.getByRole('button', { name: 'Submit', exact: true }).click();
    await expect(page.getByText('Please upload at least one file before submitting.')).toBeVisible();
    const signResponse = page.waitForResponse(
      response => response.request().method() === 'POST' && response.url() === `${apiBaseURL}/files/sign`,
      { timeout: 15_000 },
    );
    const pdf = Buffer.from('%PDF-1.4\nE2E assignment evidence\n');
    await page.locator('input[type="file"]').setInputFiles({
      name: 'e2e-essay.pdf',
      mimeType: 'application/pdf',
      buffer: pdf,
    });
    const signing = await signResponse;
    const submissionURL = `${apiBaseURL}/assignments/${fileAssignment.id}/submissions`;
    const headers = { authorization: `Bearer ${studentAuth.accessToken}` };
    if (!storageEnabled) {
      expect(signing.status()).toBe(503);
      await expect(page.getByText('File storage is not configured. Contact the administrator.')).toBeVisible();
      await page.getByRole('button', { name: 'Remove e2e-essay.pdf' }).click();
      await page.getByRole('button', { name: 'Submit', exact: true }).click();
      await expect(page.getByText('Please upload at least one file before submitting.')).toBeVisible();
      // The API must also reject a reference that never completed an upload.
      const rejected = await request.post(submissionURL, {
        headers,
        data: { status: 'submitted', payload: { files: [{ id: crypto.randomUUID() }] } },
      });
      expect(rejected.status()).toBe(400);
      expect(await rejected.json()).toMatchObject({
        message: 'Only completed files owned by the student can be submitted.',
      });
      const afterFailure = await request.get(submissionURL, { headers });
      expect(afterFailure.status()).toBe(200);
      expect(await afterFailure.json()).toEqual([]);
      test.info().annotations.push({ type: 'storage coverage', description:
        'Verified unavailable-storage recovery only. Run the separate transport and approved R2 checks.' });
      return;
    }
    expect(signing.status()).toBe(200);
    await expect(page.getByText('e2e-essay.pdf')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Remove e2e-essay.pdf' })).toBeEnabled();
    if (localStorageFixture) await retrySecondUpload(page);
    const fileSubmissionResponse = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        response.url().endsWith(`/assignments/${fileAssignment.id}/submissions`),
    );
    await page.getByRole('button', { name: 'Submit', exact: true }).click();
    const fileSubmission = (await (await fileSubmissionResponse).json()) as SubmissionResponse;
    const canonicalFiles = fileSubmission.payload.files as Array<Record<string, unknown>>;
    expect(canonicalFiles).toHaveLength(1);
    expect(canonicalFiles[0]).toMatchObject({
      name: 'e2e-essay.pdf',
      mime: 'application/pdf',
    });
    expect(canonicalFiles[0].objectKey).toMatch(
      new RegExp(`^uploads/${studentAuth.user.id}/[0-9a-f-]+/e2e-essay\\.pdf$`),
    );
    await page.reload();
    await expect(page.getByText('e2e-essay.pdf')).toBeVisible();
    const saved = await request.get(submissionURL, { headers });
    expect(saved.status()).toBe(200);
    expect(await saved.json()).toMatchObject([{
      id: fileSubmission.id,
      assignmentId: fileAssignment.id,
      studentId: studentAuth.user.id,
      payload: { files: canonicalFiles },
    }]);
    await page.screenshot({
      path: path.join(evidenceDir, 'STU-05-file-submission.png'),
    });

    // STU-06: owner and course teacher receive fresh signed locations; another student is denied.
    const fileId = String(canonicalFiles[0].id);
    await page.evaluate(() => {
      window.open = () => null;
    });
    await page.getByRole('button', { name: 'Download e2e-essay.pdf' }).click();
    await expect(page.getByRole('status')).toHaveText('Allow popups to open file downloads.');
    await page.reload();
    await expect(page.getByText('e2e-essay.pdf')).toBeVisible();

    const key = String(canonicalFiles[0].objectKey);
    await checkDownload(page, fileId, key, pdf);
    await checkDownload(page, fileId, key, pdf);

    const otherStudentAuth = await loginThroughApi(request, otherStudentEmail);
    expect(otherStudentAuth.user.role).toBe('student');
    expect(otherStudentAuth.user.id).not.toBe(studentAuth.user.id);
    const peerAssignments = await request.get(
      `${apiBaseURL}/courses/${fileAssignment.courseId}/assignments`,
      { headers: { authorization: `Bearer ${otherStudentAuth.accessToken}` } },
    );
    expect(peerAssignments.status()).toBe(200);
    expect(await peerAssignments.json()).toContainEqual(expect.objectContaining({ id: fileAssignment.id }));
    for (const route of ['download', 'content']) {
      const denied = await request.get(`${apiBaseURL}/files/${fileId}/${route}`, {
        headers: { authorization: `Bearer ${otherStudentAuth.accessToken}` },
        maxRedirects: 0,
      });
      expect(denied.status()).toBe(403);
    }

    const traversalSign = await request.post(`${apiBaseURL}/files/sign`, {
      headers: { authorization: `Bearer ${studentAuth.accessToken}` },
      data: {
        fileName: '../../unsafe name.pdf',
        mime: 'application/pdf',
        size: 128,
        checksum: '0'.repeat(64),
      },
    });
    expect(traversalSign.ok()).toBeTruthy();
    const sanitizedIntent = await traversalSign.json();
    expect(sanitizedIntent.objectKey).not.toContain('..');
    expect(sanitizedIntent.objectKey).toMatch(/\/unsafe_name\.pdf$/);

    await logoutThroughBrowser(page);
    await loginThroughBrowser(page, teacherEmail);
    await page.goto(`/teacher/grade/${fileSubmission.id}`);
    await expect(page.getByText('e2e-essay.pdf')).toBeVisible();
    await checkDownload(page, fileId, key, pdf);
    await page.screenshot({
      path: path.join(evidenceDir, 'STU-06-teacher-download.png'),
    });
  } finally {
    if (createdAssignments.length > 0) {
      // Browser logout revokes prior access tokens, so cleanup always authenticates afresh.
      const cleanupAuth = await loginThroughApi(request, teacherEmail);
      for (const assignment of createdAssignments.reverse()) {
        const cleanupResponse = await request.delete(
          `${apiBaseURL}/courses/${assignment.courseId}/assignments/${assignment.id}`,
          {
            headers: { authorization: `Bearer ${cleanupAuth.accessToken}` },
          },
        );
        expect(cleanupResponse.ok(), `Failed to clean up ${assignment.title}`).toBeTruthy();
      }
    }
  }
});
