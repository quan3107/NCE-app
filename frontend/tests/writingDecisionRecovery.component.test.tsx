/** Writing decision recovery exercises the grade form with real query invalidation and synthetic transport. */
import React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { apiClient, ApiError } from '@lib/apiClient';
import { queryClient } from '@lib/queryClient';
import { createIeltsAssignmentConfig } from '@lib/ielts';
import { TeacherGradeFormPage } from '@features/assignments/components/TeacherGradeFormPage';

vi.mock('@lib/apiClient', async (load) => ({
  ...await load<typeof import('@lib/apiClient')>(), apiClient: vi.fn(),
}));
vi.mock('@lib/auth', () => ({ useAuth: () => ({ currentUser: { id: 'teacher', role: 'teacher' } }) }));
vi.mock('@store/authStore', () => ({ useAuthStore: () => ({ currentUser: { id: 'teacher', role: 'teacher' } }) }));
vi.mock('@lib/router', () => ({ useRouter: () => ({ navigate: vi.fn() }) }));
vi.mock('@features/assignments/api', () => ({ markSubmissionAsGraded: vi.fn() }));
vi.mock('@features/rubrics/api', () => ({ useCourseRubricsQuery: () => ({ data: [] }) }));

const submission = { id: 'work', assignmentId: 'essay', version: 1, studentName: 'Learner' };
const assignment = {
  id: 'essay', type: 'writing', maxScore: 9, courseId: 'course', title: 'Essay',
  assignmentConfig: {
    ...createIeltsAssignmentConfig('writing'),
    aiPolicy: { writingFeedbackMode: 'instant_student_visible', objectiveExplanations: 'off', providerTier: 'premium' },
  },
};
const grade = {
  id: 'grade', submissionId: 'work', band: 7, rawScore: 7, finalScore: 7,
  feedback: 'Reviewed feedback', updatedAt: '2026-12-31T01:00:00.000Z',
};
const draft = {
  id: 'draft', status: 'accepted', visibilityMode: 'instant_student_visible',
  feedback: { feedbackMd: 'Reviewed feedback' },
};
const writing = '/api/v1/submissions/work/ai-feedback/writing';
const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
function openForm() {
  render(<QueryClientProvider client={queryClient}><TeacherGradeFormPage submissionId="work" /></QueryClientProvider>);
}

afterEach(() => {
  cleanup();
  queryClient.clear();
  vi.mocked(apiClient).mockReset();
});

test.each([
  ['Approve', 'approved', 'Retry approval'],
  ['Finalize', 'finalized', 'Retry finalization'],
])('lost %s response reconciles the recorded decision without reposting the grade', async (action, status, retry) => {
  let posts = 0;
  let decisions = 0;
  const reads: string[] = [];
  vi.mocked(apiClient).mockImplementation(async (path, options) => {
    if (path.endsWith('/detail')) return { assignment, submission } as never;
    if (path.endsWith('/grade')) {
      if (options?.method === 'PUT') posts++;
      if (!posts) throw new ApiError('No grade', 404);
      return (decisions ? { ...grade, updatedAt: '2026-12-31T02:00:00.000Z' } : grade) as never;
    }
    if (path === writing + '/drafts/draft/' + action.toLowerCase()) {
      decisions++;
      if (decisions === 1) throw new ApiError('Response lost after commit', 0);
      throw new ApiError('Already decided', 409);
    }
    const current = decisions ? { ...draft, status, decision: status } : draft;
    if (decisions > 1) reads.push(path);
    if (path === writing) return current as never;
    if (path === writing + '/drafts') return { drafts: [current] } as never;
    throw Error('Unexpected request ' + path);
  });
  openForm();
  fireEvent.click(await screen.findByRole('button', { name: action + ' after posting grade' }));
  fireEvent.click(button('Post Grade'));
  await waitFor(() => expect(button(retry).disabled).toBe(false));
  fireEvent.click(button(retry));
  await waitFor(() => expect(reads).toEqual(expect.arrayContaining([writing, writing + '/drafts'])));
  await waitFor(() => expect(screen.queryByRole('button', { name: retry })).toBeNull());
  fireEvent.click(await screen.findByRole('button', { name: 'Review current grade' }));
  await waitFor(() => expect(button('Update Grade').disabled).toBe(false));
  expect(posts).toBe(1);
  expect(decisions).toBe(2);
});

test.each([
  ['Approve', 'grade'],
  ['Approve', 'submission'],
  ['Finalize', 'grade'],
  ['Finalize', 'submission'],
  ['Approve', 'grade', '/detail'],
  ['Finalize', 'grade', '/detail'],
  ['Approve', 'submission', '/drafts'],
  ['Finalize', 'submission', '/drafts'],
])('%s keeps edits after failed %s refresh with %s delayed', async (action, read, delayed) => {
  const decisions: unknown[] = [];
  const otherWrites: string[] = [];
  let finish!: () => void;
  const outstanding = new Promise<void>((resolve) => { finish = resolve; });
  const revised = !delayed && read === 'grade' ? '2026-12-31T02:00:00.000Z' : grade.updatedAt;
  let failed = false;
  vi.mocked(apiClient).mockImplementation(async (path, options) => {
    if (path === writing + '/drafts/draft/' + action.toLowerCase()) {
      decisions.push(options?.body);
      if (decisions.length === 1) throw new ApiError('Grade changed', 409);
      return { gradeUpdatedAt: revised } as never;
    }
    if (options?.method && options.method !== 'GET') otherWrites.push(path);
    if (decisions.length === 1 && delayed && path.endsWith(delayed)) await outstanding;
    if (path === writing) return draft as never;
    if (path === writing + '/drafts') return { drafts: [draft] } as never;
    if (decisions.length && !failed && path.endsWith(read === 'grade' ? '/grade' : '/detail')) {
      failed = true;
      throw new ApiError('Refresh interrupted', 503);
    }
    if (path.endsWith('/detail')) return { assignment, submission } as never;
    if (path.endsWith('/grade')) return { ...grade, updatedAt: decisions.length ? revised : grade.updatedAt } as never;
    throw Error('Unexpected request ' + path);
  });
  openForm();
  const draftField = () => screen.getByLabelText('Teacher-edited AI feedback') as HTMLTextAreaElement;
  const mainField = () => screen.getByLabelText('Teacher feedback') as HTMLTextAreaElement;
  await waitFor(() => expect(button(action).disabled).toBe(false));
  fireEvent.change(mainField(), { target: { value: 'Separate main comment' } });
  fireEvent.change(draftField(), { target: { value: 'Unpublished draft' } });
  fireEvent.click(button(action));
  fireEvent.click(await screen.findByRole('button', { name: 'Retry ' + read }));
  await waitFor(() => expect(draftField().value).toBe('Unpublished draft'));
  expect(mainField().value).toBe('Separate main comment');
  try {
    expect(button('Approve').disabled).toBe(true);
    expect(button('Finalize').disabled).toBe(true);
    if (delayed) expect(button('Review current grade').disabled).toBe(true);
  } finally {
    finish();
  }
  await waitFor(() => expect(button('Review current grade').disabled).toBe(false));
  expect(button('Approve').disabled).toBe(true);
  expect(button('Finalize').disabled).toBe(true);
  fireEvent.click(button('Review current grade'));
  await waitFor(() => expect(button(action).disabled).toBe(false));
  expect(draftField().value).toBe('Unpublished draft');
  expect(mainField().value).toBe('Separate main comment');
  expect(decisions).toHaveLength(1);
  fireEvent.click(button(action));
  await waitFor(() => expect(decisions).toHaveLength(2));
  expect(decisions[1]).toEqual({ feedbackMd: 'Unpublished draft', expectedGradeUpdatedAt: revised });
  expect(otherWrites).toEqual([]);
});

test.each(['queued', 'running'])('keeps edits while the recovered draft is temporarily %s', async (status) => {
  let conflict = false;
  let conflictStatusReads = 0;
  let retry = false;
  let finish!: () => void;
  const delayedStatus = new Promise<void>((resolve) => { finish = resolve; });
  vi.mocked(apiClient).mockImplementation(async (path) => {
    if (path === writing + '/drafts/draft/approve') {
      conflict = true;
      throw new ApiError('Draft changed', 409);
    }
    if (path.endsWith('/detail')) {
      if (conflict && !retry) {
        retry = true;
        throw new ApiError('Detail interrupted', 503);
      }
      return { assignment, submission } as never;
    }
    if (path.endsWith('/grade')) return grade as never;
    if (path === writing + '/drafts') return { drafts: [{ ...draft, status }] } as never;
    if (path === writing) {
      if (conflict && ++conflictStatusReads === 1) return { ...draft, status } as never;
      if (conflict) await delayedStatus;
      return draft as never;
    }
    throw Error('Unexpected request ' + path);
  });
  openForm();
  const editor = () => screen.getByLabelText('Teacher-edited AI feedback') as HTMLTextAreaElement;
  await waitFor(() => expect(button('Approve').disabled).toBe(false));
  fireEvent.change(editor(), { target: { value: 'Private revision' } });
  fireEvent.click(button('Approve'));
  fireEvent.click(await screen.findByRole('button', { name: 'Retry submission' }));
  try {
    await waitFor(() => expect(editor().disabled).toBe(true));
  } finally {
    finish();
  }
  await waitFor(() => expect(editor().disabled).toBe(false));
  expect(editor().value).toBe('Private revision');
  expect(button('Approve').disabled).toBe(true);
});
