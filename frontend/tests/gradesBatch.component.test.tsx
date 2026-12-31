/** Grade list transport stays bounded while preserving official score/feedback mapping. */
import React from 'react';
import { renderHook, waitFor, cleanup } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Assignment, Submission } from '@domain';
vi.mock('@lib/auth', () => ({ useAuth: () => ({ currentUser: { id: 'student', role: 'student' } }) }));
vi.mock('@lib/apiClient', () => ({ apiClient: vi.fn(), ApiError: class extends Error {} }));
const { apiClient } = await import('@lib/apiClient');
const { useGradesQuery } = await import('../src/features/grades/api');
afterEach(cleanup);
test('48 submissions use one batch and missing grades remain absent with IELTS band mapping intact', async () => {
  const submissions = Array.from({ length: 48 }, (_, i) => ({ id: `s${i}`, assignmentId: 'reading', studentId: 'student', status: 'graded', version: 1 })) as Submission[];
  const assignments = [{ id: 'reading', type: 'reading', maxScore: 9 }] as Assignment[];
  vi.mocked(apiClient).mockResolvedValue({ items: [{ id: 'grade', submissionId: 's0', finalScore: '6.5', band: '6.5', feedback: 'Teacher note', feedbackLabel: 'teacher feedback' }] });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { result } = renderHook(() => useGradesQuery(submissions, assignments), { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> });
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(apiClient).toHaveBeenCalledTimes(1);
  expect(apiClient).toHaveBeenCalledWith('/submissions/grades', expect.objectContaining({ method: 'POST', body: { submissionIds: submissions.map(row => row.id) } }));
  expect(result.current.data).toHaveLength(1);
  expect(result.current.data![0]).toMatchObject({ scoreDisplay: { kind: 'ielts_band', value: 6.5, max: 9 }, feedback: 'Teacher note' });
  client.clear();
});

test('large grade lists retain every result across batches of at most 100 IDs', async () => {
  vi.mocked(apiClient).mockReset();
  const submissions = Array.from({ length: 201 }, (_, index) => ({ id: `s${index}`, assignmentId: 'text', studentId: 'student', status: 'graded', version: 1 })) as Submission[];
  const assignments = [{ id: 'text', type: 'text', maxScore: 100 }] as Assignment[];
  vi.mocked(apiClient).mockImplementation(async (_path, options) => {
    const { submissionIds } = options!.body as { submissionIds: string[] };
    return { items: submissionIds.map(submissionId => ({ id: `grade-${submissionId}`, submissionId, finalScore: 75 })) } as never;
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { result } = renderHook(() => useGradesQuery(submissions, assignments), { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> });
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(apiClient).toHaveBeenCalledTimes(3);
  expect(vi.mocked(apiClient).mock.calls.map(([, options]) => (options!.body as { submissionIds: string[] }).submissionIds.length)).toEqual([100, 100, 1]);
  expect(result.current.data!.map(grade => grade.submissionId)).toEqual(submissions.map(row => row.id));
  expect(result.current.data![0]).toMatchObject({ rawScore: null, finalScore: 75 });
  client.clear();
});

test.each([1, 2])('late assignment scales remap %i submissions without another request', async (count) => {
  const submissions = Array.from({ length: count }, (_, index) => ({
    id: 's' + index, assignmentId: 'a' + index, studentId: 'student', status: 'graded', version: 1,
  })) as Submission[];
  const grades = submissions.map(({ id }, index) => ({
    id: 'grade-' + id, submissionId: id, finalScore: index ? '7.5' : '60',
    adjustments: index ? [] : [{ delta: 0.1 }, { delta: 0.2 }],
  }));
  vi.mocked(apiClient).mockReset().mockResolvedValue(count === 1 ? grades[0] : { items: grades });
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  const { result, rerender } = renderHook(
    (assignments: Assignment[]) => useGradesQuery(submissions, assignments),
    {
      initialProps: [] as Assignment[],
      wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
    },
  );
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  const assignments = [
    { id: 'a0', type: 'text', maxScore: 75 },
    { id: 'a1', type: 'writing', maxScore: 9 },
  ] as Assignment[];
  rerender(assignments);
  expect(result.current.data?.[0].scoreDisplay).toEqual({ kind: 'points', value: 60, max: 75 });
  expect(result.current.data?.[0].adjustments).toBe(0.3);
  if (count === 2) {
    expect(result.current.data?.[1].scoreDisplay).toEqual({ kind: 'ielts_band', value: 7.5, max: 9 });
  }
  rerender([{ ...assignments[0], maxScore: 80 }, assignments[1]]);
  expect(result.current.data?.[0].scoreDisplay).toMatchObject({ max: 80 });
  expect(apiClient).toHaveBeenCalledTimes(1);
  client.clear();
});
