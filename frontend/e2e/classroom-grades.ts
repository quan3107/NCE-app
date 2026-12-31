// frontend/e2e/classroom-grades.ts compares a teacher post with official
// student reads before the disposable generic assignment is removed.
import path from 'node:path';
import { expect, type Page } from '@playwright/test';

export async function checkGrade(
  learner: Page,
  teacher: Page,
  apiBase: string,
  submissionId: string,
  assignment: { id: string; title: string },
  studentToken: string,
  peerToken: string,
  graderId: string,
) {
  const gradeURL = `${apiBase}/submissions/${submissionId}/grade`;
  const feedback = 'Your opening sentence establishes the main point clearly.';
  const student = { headers: { authorization: `Bearer ${studentToken}` } };
  await teacher.goto(`/teacher/grade/${submissionId}`);
  await expect(teacher.getByRole('heading', { name: 'Grade Submission' })).toBeVisible();
  const score = teacher.getByLabel('Raw Score', { exact: true });
  const post = teacher.getByRole('button', { name: 'Post Grade' });
  let writes = 0;
  teacher.on('request', (request) => {
    if (request.url() === gradeURL && request.method() === 'PUT') writes++;
  });
  await score.fill('-1');
  await post.click();
  await expect(teacher.getByText('Raw score must be a valid non-negative number.')).toBeVisible();
  expect(writes).toBe(0);
  await score.fill('60');
  await teacher.getByPlaceholder('Provide detailed feedback to the student...').fill(feedback);
  const posted = teacher.waitForResponse((response) =>
    response.url() === gradeURL && response.request().method() === 'PUT',
  );
  await post.click();
  const response = await posted;
  expect(response.status()).toBe(200);
  const saved = await response.json();
  expect(saved).toMatchObject({ submissionId, graderId, feedback, gradedAt: expect.any(String) });
  expect(Number(saved.finalScore)).toBe(60);
  await expect(teacher).toHaveURL(/\/teacher\/submissions$/);
  const official = await learner.request.get(gradeURL, student);
  expect(official.status()).toBe(200);
  expect(await official.json()).toMatchObject({
    id: saved.id, submissionId, graderId, feedback, gradedAt: saved.gradedAt,
    finalScore: saved.finalScore, feedbackLabel: 'teacher feedback',
  });
  const submissions = await learner.request.get(`${apiBase}/assignments/${assignment.id}/submissions`, student);
  expect(submissions.status()).toBe(200);
  expect(await submissions.json()).toMatchObject([{ id: submissionId, status: 'graded' }]);
  const denied = await learner.request.get(gradeURL, {
    headers: { authorization: `Bearer ${peerToken}` }, maxRedirects: 0,
  });
  expect(denied.status()).toBe(404);
  expect((await denied.text()).includes(feedback)).toBe(false);
  await learner.goto('/student/grades');
  const card = learner.locator('[data-slot="card"]').filter({
    has: learner.getByRole('heading', { name: assignment.title, exact: true }),
  });
  for (const open of ['initial', 'reload']) {
    if (open === 'reload') await learner.reload();
    await expect(card.getByText('60/75', { exact: true })).toBeVisible();
    await expect(card.getByText('80%', { exact: true })).toBeVisible();
    await expect(card.getByText(feedback, { exact: true })).toBeVisible();
    await expect(card.getByText(/Graded by/)).toBeVisible();
  }
  if (process.env.PLAYWRIGHT_EVIDENCE_DIR) {
    await card.screenshot({ path: path.join(process.env.PLAYWRIGHT_EVIDENCE_DIR, 'STU-14-grade.png') });
  }
  expect(writes).toBe(1);
}
