// Classroom grading rehearsal. Simulate stale reads, then use the real locked
// assignment limit to reject the edit and refresh the form without reloading.
import { expect, type Page } from '@playwright/test';

export async function checkLoweredLimit(teacher: Page, apiBase: string, id: string) {
  const detail = apiBase + '/submissions/' + id + '/detail';
  const grade = apiBase + '/submissions/' + id + '/grade';
  await teacher.route(detail, async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    data.assignment.assignmentConfig = { maxScore: 100 };
    await route.fulfill({ response, json: data });
  }, { times: 1 });
  await teacher.route(grade, async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    data.rubricBreakdown = [{ criterion: 'Evidence', points: 80 }];
    await route.fulfill({ response, json: data });
  }, { times: 1 });

  await teacher.goto('/teacher/grade/' + id);
  const raw = teacher.getByLabel('Raw Score', { exact: true });
  const feedback = teacher.getByLabel('Teacher feedback', { exact: true });
  await expect(raw).toHaveAttribute('max', '100');
  await raw.fill('80');
  await feedback.fill('Retain through a limit change.');
  const rejected = teacher.waitForResponse((response) =>
    response.url() === grade && response.request().method() === 'PUT');
  await teacher.getByRole('button', { name: 'Update Grade' }).click();
  expect((await rejected).status()).toBe(400);

  await teacher.getByRole('button', { name: 'Review current rubric' }).click();
  const evidence = teacher.getByLabel('Evidence', { exact: true });
  await expect(evidence).toHaveValue('80');
  await expect(raw).toHaveAttribute('max', '75');
  await expect(raw).toHaveValue('80');
  await evidence.fill('8.12');
  await raw.fill('70');
  await expect(teacher.getByText('70/75', { exact: true })).toBeVisible();
  await expect(feedback).toHaveValue('Retain through a limit change.');
}
