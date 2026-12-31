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
vi.mock('@features/assignments/staff-api', () => ({
  STAFF_SUBMISSIONS_KEY: 'staff:submissions',
  useStaffSubmission: () => ({ assignment, submission }),
}));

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
