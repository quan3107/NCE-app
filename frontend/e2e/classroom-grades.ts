// frontend/e2e/classroom-grades.ts compares a teacher post with official
// student reads before the disposable generic assignment is removed.
import path from 'node:path';
import { checkLinkedRepair, checkLoweredLimit } from './classroom-grade-limit';
import { expect, type Page } from '@playwright/test';

export async function restrictGradingContext(page: Page) {
  await page.context().route('**/*', (route) => {
    const request = route.request();
    const { origin } = new URL(request.url());
    if (origin === 'http://127.0.0.1:3010' || origin === 'http://127.0.0.1:4000') {
      return route.continue();
    }
    if (origin === 'https://fonts.googleapis.com' && request.resourceType() === 'stylesheet') {
      return route.fulfill({ contentType: 'text/css', body: '' });
    }
    return route.abort();
  });
}

export async function checkGrade(
  learner: Page,
  teacher: Page,
  apiBase: string,
  submissionId: string,
  assignment: { id: string; title: string },
  studentToken: string,
  peerToken: string,
  grader: { user: { id: string; fullName: string }; accessToken: string },
  boundsSubmissionId: string,
) {
  const graderId = grader.user.id;
  const gradeURL = `${apiBase}/submissions/${submissionId}/grade`;
  const feedback = 'Your opening sentence establishes the main point clearly.';
  const student = { headers: { authorization: `Bearer ${studentToken}` } };
  const card = learner.locator('[data-slot="card"]').filter({
    has: learner.getByRole('heading', { name: assignment.title, exact: true }),
  });
  expect((await learner.request.get(gradeURL, student)).status()).toBe(404);
  const before = learner.waitForResponse((response) =>
    response.url() === apiBase + '/submissions/grades' && response.request().method() === 'POST' &&
    response.request().postDataJSON().submissionIds.includes(submissionId),
  );
  await learner.goto('/student/grades');
  const batch = await before;
  expect(batch.status()).toBe(200);
  expect((await batch.json()).items).not.toContainEqual(expect.objectContaining({ submissionId }));
  await expect(learner.getByText(/Graded by |No Grades Yet/).first()).toBeVisible();
  await expect(card).toHaveCount(0);
  const score = teacher.getByLabel('Raw Score', { exact: true });
  const post = teacher.getByRole('button', { name: 'Post Grade' });
  let writes = 0;
  teacher.on('request', (request) => {
    if (request.url() === gradeURL && request.method() === 'PUT') writes++;
  });
  // Hold the first read, then simulate a failing load before the real read.
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  await teacher.route(gradeURL, async (route) => {
    await held;
    await route.fulfill({ status: 503, json: { message: 'Grade unavailable' } });
  });
  try {
    await teacher.goto(`/teacher/grade/${submissionId}`);
    await expect(teacher.getByText('Loading grade...')).toBeVisible();
    await expect(post).toHaveCount(0);
  } finally {
    release();
  }
  await expect(teacher.getByText('Unable to load the grade.')).toBeVisible({ timeout: 20000 });
  await expect(post).toHaveCount(0);
  await teacher.unroute(gradeURL);
  await teacher.reload();
  await expect(teacher.getByRole('heading', { name: 'Grade Submission' })).toBeVisible();
  const comment = teacher.getByPlaceholder('Provide detailed feedback to the student...');
  await comment.fill(feedback);
  await score.fill('-1');
  await post.click();
  await expect(teacher.getByText('Raw score must be a valid non-negative number.')).toBeVisible();
  expect(writes).toBe(0);
  await expect(comment).toHaveValue(feedback);
  await score.fill('60');
  // Reject just the first valid write. The retry must keep both fields
  // intact and make exactly one real write without revisiting the page.
  await teacher.route(gradeURL, async (route) => {
    if (route.request().method() !== 'PUT') return route.continue();
    await route.fulfill({ status: 503, json: { message: 'Temporary save failure' } });
  });
  await post.click();
  await expect(teacher.getByText('Temporary save failure')).toBeVisible();
  await expect(post).toBeEnabled();
  await expect(score).toHaveValue('60');
  await expect(comment).toHaveValue(feedback);
  expect(writes).toBe(1);
  expect((await learner.request.get(gradeURL, student)).status()).toBe(404);
  await teacher.unroute(gradeURL);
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
  const peerBatch = await learner.request.post(apiBase + '/submissions/grades', {
    headers: { authorization: 'Bearer ' + peerToken },
    data: { submissionIds: [submissionId] }, maxRedirects: 0,
  });
  expect(peerBatch.status()).toBe(200);
  expect(await peerBatch.json()).toEqual({ items: [] });
  const time = await learner.evaluate((iso) => {
    const date = new Date(iso);
    const day = date.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
    return day + ' at ' + date.toTimeString().slice(0, 5);
  }, saved.gradedAt);
  await learner.goto('/student/grades');
  for (const open of ['initial', 'reload']) {
    if (open === 'reload') await learner.reload();
    await expect(card.getByText('60/75', { exact: true })).toBeVisible();
    await expect(card.getByText('80%', { exact: true })).toBeVisible();
    await expect(card.getByText(feedback, { exact: true })).toBeVisible();
    await expect(card.getByText('Teacher Feedback', { exact: true })).toBeVisible();
    await expect(card.getByText('Graded by ' + grader.user.fullName, { exact: true })).toBeVisible();
    await expect(card.getByText(time, { exact: true })).toBeVisible();
  }
  if (process.env.PLAYWRIGHT_EVIDENCE_DIR) {
    await card.screenshot({ path: path.join(process.env.PLAYWRIGHT_EVIDENCE_DIR, 'STU-14-grade.png') });
  }
  expect(writes).toBe(2);
  // Simulate a historical row that current validation would reject. Repair
  // its precision without publishing the row total as the official grade.
  await teacher.route(gradeURL, (route) => route.request().method() === 'GET'
    ? route.fulfill({ json: {
      ...saved, rubricBreakdown: [{ criterion: 'Evidence', points: '8.123' }],
    } })
    : route.continue());
  await teacher.goto('/teacher/grade/' + submissionId);
  const evidence = teacher.getByLabel('Evidence', { exact: true });
  await expect(evidence).toHaveValue('8.123');
  await evidence.fill('8.12');
  await expect(teacher.getByText('60/75', { exact: true })).toBeVisible();
  if (process.env.PLAYWRIGHT_EVIDENCE_DIR) {
    await teacher.screenshot({ path: path.join(process.env.PLAYWRIGHT_EVIDENCE_DIR, 'grade-repair.png'), fullPage: true });
  }
  const repair = teacher.waitForResponse((result) =>
    result.url() === gradeURL && result.request().method() === 'PUT');
  await teacher.getByRole('button', { name: 'Update Grade' }).click();
  const repaired = await repair;
  expect(repaired.status()).toBe(200);
  expect(repaired.request().postDataJSON()).not.toHaveProperty('rawScore');
  expect(repaired.request().postDataJSON()).not.toHaveProperty('finalScore');
  await teacher.unroute(gradeURL);
  await expect(teacher).toHaveURL(/\/teacher\/submissions$/);
  const afterRepair = await learner.request.get(gradeURL, student);
  expect(afterRepair.status()).toBe(200);
  expect(await afterRepair.json()).toMatchObject({
    rawScore: saved.rawScore, finalScore: saved.finalScore, feedback,
    rubricBreakdown: [{ criterion: 'Evidence', points: 8.12 }],
  });
  await checkLoweredLimit(teacher, apiBase, submissionId);
  await checkBounds(teacher, apiBase, boundsSubmissionId, studentToken, grader.accessToken);
}

// A distinct disposable submission keeps the valid result available for comparison.
async function checkBounds(teacher: Page, apiBase: string, id: string, student: string, grader: string) {
  const url = apiBase + '/submissions/' + id + '/grade';
  const read = () => teacher.request.get(url, { headers: { authorization: 'Bearer ' + student } });
  const reject = async (scores: { rawScore?: number; finalScore?: number }) => {
    const response = await teacher.request.put(url, {
      headers: { authorization: 'Bearer ' + grader },
      data: { expectedSubmissionVersion: 1, feedbackMd: 'Must not be saved', ...scores },
    });
    expect(response.status()).toBe(400);
  };
  expect((await read()).status()).toBe(404);
  await teacher.goto('/teacher/grade/' + id);
  const score = teacher.getByLabel('Raw Score', { exact: true });
  const comment = teacher.getByPlaceholder('Provide detailed feedback to the student...');
  const post = teacher.getByRole('button', { name: 'Post Grade' });
  const error = teacher.locator('#grade-score-error');
  const feedback = 'Keep this during correction.';
  await expect(score).toHaveAttribute('max', '75');
  const isWrite = (request: { url(): string; method(): string }) =>
    request.url() === url && request.method() === 'PUT';
  let writes = 0;
  teacher.on('request', (request) => {
    if (isWrite(request)) writes++;
  });
  await comment.fill(feedback);
  for (const value of ['e', '', '76', '1e-400', '75.000000000000001', '0.001']) {
    await score.fill('8');
    await expect(error).toHaveCount(0);
    if (value === 'e') {
      await score.selectText();
      await score.press('e');
    } else {
      await score.fill(value);
    }
    await post.click();
    await expect(error).toBeVisible();
    await expect(score).toHaveAttribute('aria-invalid', 'true');
    await expect(teacher.getByText(/^\d+(\.\d+)?\/75$/)).toHaveCount(0);
    await expect(comment).toHaveValue(feedback);
    expect((await read()).status()).toBe(404);
    expect(writes).toBe(0);
  }
  if (process.env.PLAYWRIGHT_EVIDENCE_DIR) {
    await teacher.screenshot({ path: path.join(process.env.PLAYWRIGHT_EVIDENCE_DIR, 'grade-error.png'), fullPage: true });
  }
  // These requests bypass the UI. A client-side block alone cannot protect publication.
  for (const scores of [{ rawScore: 76 }, { finalScore: 76 }, { rawScore: 0.001 }]) {
    await reject(scores);
    expect((await read()).status()).toBe(404);
  }
  // Send literal JSON so the test client cannot pre-round the values.
  for (const member of ['"rawScore":1e-400', '"finalScore":75.000000000000001',
    '"rawScore":75,"finalScore":75,"adjustments":[' +
      '{"reason":"Credit","delta":70368744177664.02},{"reason":"Reversal","delta":-70368744177664.01}]',
    '"rubricBreakdown":[{"criterion":"Evidence","points":1e-400}]']) {
    const response = await teacher.request.put(url, {
      headers: { authorization: 'Bearer ' + grader, 'content-type': 'application/json' },
      data: '{"expectedSubmissionVersion":1,' + member + '}',
    });
    expect(response.status()).toBe(400);
    expect((await read()).status()).toBe(404);
  }
  // The nested grade router may accept a second trailing slash.
  const alternate = await teacher.request.put(url + '//', {
    headers: { authorization: 'Bearer ' + grader, 'content-type': 'application/json' },
    data: '{"expectedSubmissionVersion":1,"rawScore":75.000000000000001}',
  });
  expect([400, 404]).toContain(alternate.status());
  expect((await read()).status()).toBe(404);
  await score.fill('7.5e1');
  const saved = teacher.waitForResponse((response) => isWrite(response.request()));
  await post.click();
  expect((await saved).status()).toBe(200);
  expect(writes).toBe(1);
  const published = await read();
  expect(published.status()).toBe(200);
  const grade = await published.json();
  expect(grade.feedback).toBe(feedback);
  expect(Number(grade.rawScore)).toBe(75);
  expect(Number(grade.finalScore)).toBe(75);
  await reject({ rawScore: 75, finalScore: 75.01 });
  const retained = await read();
  expect(retained.status()).toBe(200);
  expect(await retained.json()).toEqual(grade);
  expect(writes).toBe(1);

  // Only the historical read is synthetic. Current writes cannot create
  // this adjustment. Check the correction preview without changing the grade.
  await teacher.route(url, (route) => route.request().method() === 'GET'
    ? route.fulfill({ json: { ...grade, adjustments: [{ reason: 'Bonus', delta: 0.004 }] } })
    : route.continue());
  await teacher.goto('/teacher/grade/' + id);
  const adjustment = teacher.getByLabel('Correct adjustment (Bonus)');
  await expect(adjustment).toHaveValue('0.004');
  await score.fill('74');
  await teacher.getByRole('button', { name: 'Update Grade' }).click();
  await expect(error).toContainText('Correct the adjustment');
  expect(writes).toBe(1);
  await adjustment.fill('-0.01');
  await expect(teacher.getByText('73.99/75', { exact: true })).toBeVisible();
  await expect(comment).toHaveValue(feedback);
  if (process.env.PLAYWRIGHT_EVIDENCE_DIR) {
    await teacher.screenshot({ path: path.join(process.env.PLAYWRIGHT_EVIDENCE_DIR, 'grade-adjustment.png'), fullPage: true });
  }
  await teacher.unroute(url);

  // A supplied final score cannot hide a net adjustment above the limit.
  const overflow = await teacher.request.put(url, {
    headers: { authorization: 'Bearer ' + grader },
    data: {
      expectedSubmissionVersion: 1, expectedGradeUpdatedAt: grade.updatedAt,
      rawScore: 75, finalScore: 75, adjustments: [{ reason: 'Bonus', delta: 0.01 }],
    },
  });
  expect(overflow.status()).toBe(400);

  // Two writers use the same grade and submission revisions. One changes
  // raw points, the other only the adjustment. Exactly one can publish.
  expect(grade.updatedAt).toEqual(expect.any(String));
  const offsets = [80, -80, 5e13, 5e13, -5e13, -5e13].map((delta) => ({ reason: 'Offset', delta }));
  const edit = (delta: number, rawScore?: number) => teacher.request.put(url, {
    headers: { authorization: 'Bearer ' + grader },
    data: {
      expectedSubmissionVersion: 1, expectedGradeUpdatedAt: grade.updatedAt,
      rawScore, finalScore: (rawScore ?? 75) + delta, adjustments: [{ reason: 'Bonus', delta }, ...offsets],
    },
  });
  const edits = await Promise.all([edit(10, 65), edit(-5)]);
  expect(edits.map((response) => response.status()).sort()).toEqual([200, 409]);
  const current = await (await read()).json();
  expect(current.updatedAt).not.toBe(grade.updatedAt);
  expect(Number(current.rawScore) + current.adjustments[0].delta).toBe(Number(current.finalScore));
  expect(current.adjustments.slice(1)).toEqual(offsets);
  expect(current.feedback).toBe(feedback);
  // Whichever writer won, moving raw points to the wrong boundary must
  // account for its retained bonus or deduction on a partial request.
  await reject({ rawScore: current.adjustments[0].delta > 0 ? 75 : 0 });
  expect(await (await read()).json()).toEqual(current);

  // The open form still has the earlier revision. A real rejected correction
  // should fetch the winning grade without losing feedback or silently retrying.
  const draft = 'Unsaved correction feedback';
  await comment.fill(draft);
  const update = teacher.getByRole('button', { name: 'Update Grade' });
  const conflict = teacher.waitForResponse((response) => isWrite(response.request()));
  // Both reads fail once during conflict recovery. Retry in the same form.
  const detail = apiBase + '/submissions/' + id + '/detail';
  const unavailable = { status: 503, json: { message: 'Refresh unavailable' } };
  await teacher.route(detail, (route) => route.fulfill(unavailable), { times: 1 });
  await teacher.route(url, (route) => route.request().method() === 'GET'
    ? route.fulfill(unavailable) : route.continue());
  await update.click();
  expect((await conflict).status()).toBe(409);
  await expect(teacher.getByText('Unable to load the submission.')).toBeVisible();
  await expect(update).toHaveCount(0);
  await teacher.getByRole('button', { name: 'Retry submission' }).click();
  await expect(teacher.getByText('Unable to load the grade.')).toBeVisible();
  await teacher.unroute(url);
  const refreshed = teacher.waitForResponse((response) =>
    response.url() === url && response.request().method() === 'GET');
  await teacher.getByRole('button', { name: 'Retry grade' }).click();
  expect((await (await refreshed).json()).updatedAt).toBe(current.updatedAt);
  const review = teacher.getByRole('button', { name: 'Review current grade' });
  await expect(review).toBeVisible();
  await review.scrollIntoViewIfNeeded();
  await expect(update).toBeDisabled();
  await expect(comment).toHaveValue(draft);
  if (process.env.PLAYWRIGHT_EVIDENCE_DIR) {
    await teacher.screenshot({ path: path.join(process.env.PLAYWRIGHT_EVIDENCE_DIR, 'grade-conflict.png'), fullPage: true });
  }
  await review.click();
  await expect(update).toBeEnabled();
  await expect(score).toHaveValue(String(Number(current.rawScore)));
  await expect(comment).toHaveValue(draft);
  expect(writes).toBe(2);
  expect(await (await read()).json()).toEqual(current);
}

export async function checkEmptyGrades(learner: Page) {
  await learner.goto('/student/grades');
  await expect(learner.getByRole('heading', { name: 'No Grades Yet' })).toBeVisible();
  await expect(learner.getByText(/Graded by /)).toHaveCount(0);
  await learner.getByRole('button', { name: 'View Assignments' }).click();
  await expect(learner).toHaveURL(/\/student\/assignments$/);
}

// Keep edge cases independent of the posted score and bounds probes.
export async function checkExamples(
  page: Page, teacher: Page, base: string, courseId: string, owner: string, grader: string,
  create: (kind: string, maxScore: number) => Promise<{ id: string; title: string }>,
) {
  const batchURL = base + '/submissions/grades';
  const card = (name: string) => page.locator('[data-slot="card"]').filter({
    has: page.getByRole('heading', { name, exact: true }),
  });
  const examples = [
    { kind: 'Rubric', points: 15, expected: '15/20', percentage: '75%' },
    { kind: 'Maximum', points: 10000, expected: '10000/10000', percentage: '100%' },
    { kind: 'Fractional', points: 1234.56, expected: '1234.56/10000', percentage: '12%' },
    { kind: 'Zero', points: 0, expected: '0/20', percentage: '0%' },
    { kind: 'Unavailable', points: undefined, expected: 'Score unavailable', percentage: null },
  ];
  const checks = [];
  const rubric = [{ criterion: 'Evidence', points: 8 }, { criterion: 'Organization', points: 7 }];
  // The generic authoring schema no longer permits rubricId. Verify the
  // historical link and awarded levels against the course before posting.
  const course = base + '/courses/' + courseId;
  const staff = { headers: { authorization: 'Bearer ' + grader } };
  const assignments = await page.request.get(course + '/assignments', staff);
  expect(assignments.status()).toBe(200);
  const linked = (await assignments.json()).filter((item: { title: string }) =>
    item.title === 'Classroom rubric example');
  expect(linked).toHaveLength(1);
  const { rubricId, maxScore } = linked[0].assignmentConfig;
  expect(maxScore).toBe(20);
  expect(rubricId).toEqual(expect.any(String));
  const rubrics = await page.request.get(course + '/rubrics', staff);
  expect(rubrics.status()).toBe(200);
  expect(await rubrics.json()).toContainEqual(expect.objectContaining({
    id: rubricId, courseId, criteria: rubric.map(({ criterion, points }) =>
      expect.objectContaining({ criterion, levels: [{ label: 'Good', points }, { label: 'Full', points: 10 }] })),
  }));
  for (const example of examples) {
    const limit = example.kind === 'Maximum' || example.kind === 'Fractional' ? 10000 : 20;
    const assignment = example.kind === 'Rubric' ? linked[0] : await create(example.kind, limit);
    const submitted = await page.request.post(base + '/assignments/' + assignment.id + '/submissions', {
      headers: { authorization: 'Bearer ' + owner },
      data: { status: 'submitted', payload: { content: 'Example paragraph for feedback.' } },
    });
    expect(submitted.ok()).toBe(true);
    const submission = await submitted.json();
    const url = base + '/submissions/' + submission.id + '/grade';
    const written = await page.request.put(url, {
      headers: { authorization: 'Bearer ' + grader },
      data: {
        expectedSubmissionVersion: 1, rawScore: example.points, finalScore: example.points,
        rubricBreakdown: example.kind === 'Rubric' ? rubric : undefined,
        feedbackMd: '## Revision\n- Explain <strong>why</strong> in the next draft.',
      },
    });
    expect(written.status()).toBe(200);
    const official = await page.request.get(url, { headers: { authorization: 'Bearer ' + owner } });
    expect(official.status()).toBe(200);
    const result = await official.json();
    expect(result.submissionId).toBe(submission.id);
    if (example.points === undefined) {
      expect(result.rawScore).toBeNull();
      expect(result.finalScore).toBeNull();
    } else {
      expect(Number(result.rawScore)).toBe(example.points);
      expect(Number(result.finalScore)).toBe(example.points);
    }
    if (example.kind === 'Rubric') expect(result.rubricBreakdown).toEqual(rubric);
    if (example.kind === 'Unavailable' || example.kind === 'Rubric') {
      await teacher.goto('/teacher/grade/' + submission.id);
      const update = teacher.getByRole('button', { name: 'Update Grade' });
      await expect(update).toBeEnabled();
      const field = teacher.getByLabel(example.kind === 'Rubric' ? 'Evidence' : 'Raw Score', { exact: true });
      let writes = 0;
      teacher.on('request', (request) => {
        if (request.url() === url && request.method() === 'PUT') writes++;
      });
      if (example.kind === 'Unavailable') {
        // The browser exposes '' for both the saved blank and the
        // incomplete number, so a change listener alone can miss this.
        await expect(field).toHaveValue('');
        await field.press('e');
        expect(await field.evaluate((input: HTMLInputElement) => input.validity.badInput)).toBe(true);
      } else {
        await field.fill('10.000000000000001');
      }
      await update.click();
      await expect(teacher.locator('#grade-score-error')).toBeVisible();
      const retained = await page.request.get(url, { headers: { authorization: 'Bearer ' + owner } });
      expect(retained.status()).toBe(200);
      expect(await retained.json()).toEqual(result);
      expect(writes).toBe(0);
      if (example.kind === 'Rubric') await checkLinkedRepair(teacher, base, submission.id);
    }
    checks.push({ ...example, title: assignment.title });
  }
  // Block only this browser's list read, then retry against the live local API.
  await page.route(batchURL, (route) => route.fulfill({ status: 503, json: { message: 'Try later' } }));
  await page.reload();
  await expect(page.getByText('Unable to load grades.')).toBeVisible({ timeout: 20000 });
  await page.unroute(batchURL);
  const retried = page.waitForResponse((r) => r.url() === batchURL && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Try again' }).click();
  const grades = await retried;
  expect(grades.status()).toBe(200);
  const { items } = await grades.json();
  expect(items).toContainEqual(expect.objectContaining({
    feedback: expect.stringContaining('Excellent progression and precise vocabulary.'),
    finalScore: expect.stringMatching(/^7\.50?$/),
  }));
  for (const view of ['retry', 'reload']) {
    if (view === 'reload') await page.reload();
    const essay = card('Academic Essay: Technology and Society');
    await expect(essay.getByText('7.5', { exact: true })).toBeVisible();
    await expect(essay.getByText('IELTS band', { exact: true })).toBeVisible();
    await expect(essay.getByText(/Excellent progression and precise vocabulary/)).toBeVisible();
    for (const check of checks) {
      const result = card(check.title);
      await expect(result.getByText(check.expected, { exact: true })).toBeVisible();
      if (check.percentage) {
        await expect(result.getByText(check.percentage, { exact: true })).toBeVisible();
      } else {
        await expect(result.getByText(/\d+%/)).toHaveCount(0);
      }
      await expect(result.getByText('Explain <strong>why</strong> in the next draft.')).toBeVisible();
      await expect(result.locator('strong').filter({ hasText: 'why' })).toHaveCount(0);
      if (check.kind === 'Rubric') {
        for (const item of [{ criterion: 'Evidence', points: 10 }, rubric[1]]) {
          const row = result.getByText(item.criterion, { exact: true }).locator('..');
          await expect(row.getByText(item.points + ' points')).toBeVisible();
        }
      }
    }
  }
}
