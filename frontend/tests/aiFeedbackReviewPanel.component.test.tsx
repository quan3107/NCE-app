/**
 * Location: tests/aiFeedbackReviewPanel.component.test.tsx
 * Purpose: Exercise completed writing-draft teacher workflows without a provider.
 * Why: Reviewable and provisional drafts must remain editable and teacher-controlled.
 */
import assert from 'node:assert/strict';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, test, vi } from 'vitest';

import { TeacherGradeFormPage } from '../src/features/assignments/components/TeacherGradeFormPage';
import { AiFeedbackReviewPanel } from '../src/features/assignments/components/AiFeedbackReviewPanel';
import type { WritingFeedbackReviewResponse } from '../src/features/ai-feedback/types';
import { createIeltsAssignmentConfig } from '../src/lib/ielts';
import type { Assignment } from '../src/types/domain';

const draftState = vi.hoisted(() => ({
  current: null as WritingFeedbackReviewResponse | null,
}));
const regenerate = vi.hoisted(() => vi.fn());
const approve = vi.hoisted(() => vi.fn());
const finalize = vi.hoisted(() => vi.fn());
const reject = vi.hoisted(() => vi.fn());
const request = vi.hoisted(() => vi.fn());

vi.mock('@features/ai-feedback/api', () => ({
  useWritingFeedbackStatusQuery: () => ({
    data: draftState.current,
    error: null,
  }),
  useWritingFeedbackHistoryQuery: () => ({
    data: draftState.current ? [draftState.current] : [],
    error: null,
  }),
  useRequestWritingFeedbackMutation: () => ({ mutateAsync: request, isPending: false }),
  useRegenerateWritingFeedbackMutation: () => ({
    mutateAsync: regenerate,
    isPending: false,
  }),
  useApproveWritingFeedbackMutation: () => ({ mutateAsync: approve, isPending: false }),
  useFinalizeWritingFeedbackMutation: () => ({
    mutateAsync: finalize,
    isPending: false,
  }),
  useRejectWritingFeedbackMutation: () => ({ mutateAsync: reject, isPending: false }),
}));

vi.mock('sonner@2.0.3', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

const assignment = {
  id: 'assignment-1',
  title: 'Writing practice',
  description: '',
  type: 'writing',
  courseId: 'course-1',
  courseName: 'Writing',
  dueAt: new Date('2026-08-16T00:00:00.000Z'),
  status: 'published',
  latePolicy: 'none',
  maxScore: 9,
  assignmentConfig: {
    ...createIeltsAssignmentConfig('writing'),
    aiPolicy: {
      writingFeedbackMode: 'teacher_reviewed',
      objectiveExplanations: 'off',
      providerTier: 'premium',
    },
  },
} satisfies Assignment;

const grade = {
  id: 'grade', submissionId: 'submission-1', rawScore: 7, finalScore: 7, adjustments: 0, rubricBreakdown: [],
  feedback: 'Original', updatedAt: '2026-01-01T00:00:00.000Z',
};
const submission = { id: 'submission-1', assignmentId: assignment.id, studentName: 'Learner', version: 1 };
const save = vi.fn();
let hasGrade = true;
vi.mock('@features/assignments/api', () => ({ markSubmissionAsGraded: vi.fn() }));
vi.mock('@features/assignments/staff-api', () => ({ useStaffSubmission: () => ({ assignment, submission }) }));
vi.mock('@features/grades/api', () => ({
  useGradesQuery: () => ({ data: hasGrade ? [{ ...grade }] : [] }),
  useUpsertGradeMutation: () => ({ mutateAsync: save }),
}));
vi.mock('@features/rubrics/api', () => ({ useCourseRubricsQuery: () => ({ data: [] }) }));
vi.mock('@store/authStore', () => ({ useAuthStore: () => ({ currentUser: { id: 'teacher', role: 'teacher' } }) }));
vi.mock('@lib/router', () => ({ useRouter: () => ({ navigate: vi.fn() }) }));

const completedDraft = {
  id: 'draft-1',
  status: 'accepted',
  visibilityMode: 'teacher_reviewed',
  feedback: { feedbackMd: 'Deterministic completed draft.' },
} satisfies WritingFeedbackReviewResponse;

beforeEach(() => {
  hasGrade = true;
  submission.id = 'submission-1';
  submission.version = 1;
  grade.feedback = 'Original';
  grade.updatedAt = '2026-01-01T00:00:00.000Z';
  save.mockReset();
  draftState.current = completedDraft;
  [regenerate, approve, finalize, reject, request].forEach((mock) => {
    mock.mockReset();
    mock.mockResolvedValue({});
  });
});

afterEach(() => cleanup());

test('completed reviewable drafts support edit, use, reject, regenerate, and approve', async () => {
  const onFeedbackChange = vi.fn();
  const onGradeSaved = vi.fn();
  approve.mockResolvedValueOnce({ gradeUpdatedAt: '2026-01-02T00:00:00.000Z' });
  render(
    <AiFeedbackReviewPanel
      assignment={assignment}
      feedback=""
      hasExistingGrade
      onFeedbackChange={onFeedbackChange}
      expectedGradeUpdatedAt="2026-01-01T00:00:00.000Z"
      onGradeSaved={onGradeSaved}
      submissionId="submission-1"
    />,
  );

  const editor = await screen.findByLabelText('Teacher-edited AI feedback');
  await waitFor(() =>
    assert.equal((editor as HTMLTextAreaElement).value, 'Deterministic completed draft.'),
  );
  fireEvent.change(editor, { target: { value: 'Teacher edited draft.' } });
  fireEvent.click(screen.getByRole('button', { name: /use in feedback field/i }));
  assert.deepEqual(onFeedbackChange.mock.calls.at(-1)?.[0], 'Teacher edited draft.');

  fireEvent.change(screen.getByLabelText('Rejection reason'), {
    target: { value: 'Needs a narrower claim.' },
  });
  fireEvent.click(screen.getByRole('button', { name: /^reject$/i }));
  await waitFor(() => assert.equal(reject.mock.calls.length, 1));
  assert.deepEqual(reject.mock.calls[0]?.[0], {
    draftId: 'draft-1',
    payload: { reason: 'Needs a narrower claim.' },
  });

  fireEvent.click(screen.getByRole('button', { name: /regenerate/i }));
  await waitFor(() => assert.equal(regenerate.mock.calls.length, 1));

  fireEvent.click(screen.getByRole('button', { name: /^approve$/i }));
  await waitFor(() => assert.equal(approve.mock.calls.length, 1));
  assert.deepEqual(approve.mock.calls[0]?.[0], {
    draftId: 'draft-1',
    payload: { feedbackMd: 'Teacher edited draft.', expectedGradeUpdatedAt: '2026-01-01T00:00:00.000Z' },
  });
  assert.deepEqual(onGradeSaved.mock.calls[0], ['2026-01-02T00:00:00.000Z', 'Teacher edited draft.']);
});

test('empty teacher edits disable approval and never submit a decision', async () => {
  render(
    <AiFeedbackReviewPanel
      assignment={assignment}
      feedback=""
      hasExistingGrade
      onFeedbackChange={vi.fn()}
      submissionId="submission-1"
    />,
  );

  const editor = await screen.findByLabelText('Teacher-edited AI feedback');
  await waitFor(() =>
    assert.equal((editor as HTMLTextAreaElement).value, 'Deterministic completed draft.'),
  );
  fireEvent.change(editor, { target: { value: '' } });

  const approveButton = screen.getByRole('button', { name: /^approve$/i });
  assert.equal((approveButton as HTMLButtonElement).disabled, true);
  fireEvent.click(approveButton);
  assert.equal(approve.mock.calls.length, 0);
});

test('completed instant-provisional drafts can be finalized with teacher edits', async () => {
  draftState.current = {
    ...completedDraft,
    visibilityMode: 'instant_student_visible',
  };
  const onFeedbackChange = vi.fn();
  const onGradeSaved = vi.fn();
  finalize.mockResolvedValueOnce({ gradeUpdatedAt: '2026-01-02T00:00:00.000Z' });
  render(
    <AiFeedbackReviewPanel
      onGradeSaved={onGradeSaved}
      assignment={{
        ...assignment,
        assignmentConfig: {
          ...assignment.assignmentConfig,
          aiPolicy: {
            writingFeedbackMode: 'instant_student_visible',
            objectiveExplanations: 'off',
            providerTier: 'premium',
          },
        },
      }}
      feedback=""
      hasExistingGrade
      onFeedbackChange={onFeedbackChange}
      submissionId="submission-1"
    />,
  );

  const editor = await screen.findByLabelText('Teacher-edited AI feedback');
  fireEvent.change(editor, { target: { value: 'Teacher final replacement.' } });
  fireEvent.click(screen.getByRole('button', { name: /^finalize$/i }));

  await waitFor(() => assert.equal(finalize.mock.calls.length, 1));
  assert.deepEqual(finalize.mock.calls[0]?.[0], {
    draftId: 'draft-1',
    payload: { feedbackMd: 'Teacher final replacement.' },
  });
  assert.deepEqual(onFeedbackChange.mock.calls.at(-1)?.[0], 'Teacher final replacement.');
  assert.deepEqual(onGradeSaved.mock.calls[0], ['2026-01-02T00:00:00.000Z', 'Teacher final replacement.']);
});

const teacherFeedback = () => screen.getByLabelText('Teacher feedback') as HTMLTextAreaElement;
const draftEditor = () => screen.getByLabelText('Teacher-edited AI feedback') as HTMLTextAreaElement;
const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
const edit = (field: HTMLTextAreaElement, value: string) => fireEvent.change(field, { target: { value } });

test('an empty writing draft starts blank and stays independent until explicitly copied', () => {
  draftState.current = { ...completedDraft, feedback: {} };
  render(<TeacherGradeFormPage submissionId={submission.id} />);
  assert.equal(teacherFeedback().value, 'Original');
  assert.equal(draftEditor().value, '');
  assert.equal(button('Approve').disabled, true);

  edit(teacherFeedback(), 'New teacher comment');
  assert.equal(draftEditor().value, '');
  edit(draftEditor(), 'Private revision');
  assert.equal(teacherFeedback().value, 'New teacher comment');
  edit(teacherFeedback(), 'Another comment');
  assert.equal(draftEditor().value, 'Private revision');
  fireEvent.click(button('Use in feedback field'));
  assert.equal(teacherFeedback().value, 'Private revision');

  edit(draftEditor(), '');
  edit(teacherFeedback(), 'Keep this comment');
  assert.equal(draftEditor().value, '');
  assert.equal(button('Approve').disabled, true);
  fireEvent.click(button('Use in feedback field'));
  assert.equal(teacherFeedback().value, 'Keep this comment');
  for (const mutation of [request, regenerate, approve, finalize, reject, save]) {
    assert.equal(mutation.mock.calls.length, 0);
  }
});

test('a new draft starts from its own saved, generated or empty text', () => {
  draftState.current = { ...completedDraft, feedback: {}, visibilityMode: 'instant_student_visible' };
  const view = render(<TeacherGradeFormPage submissionId={submission.id} />);
  edit(draftEditor(), 'Old draft');
  edit(teacherFeedback(), 'Separate teacher text');

  draftState.current = { ...draftState.current, id: 'empty' };
  view.rerender(<TeacherGradeFormPage submissionId={submission.id} />);
  assert.equal(draftEditor().value, '');
  assert.equal(button('Finalize').disabled, true);
  draftState.current = { ...completedDraft, id: 'generated' };
  view.rerender(<TeacherGradeFormPage submissionId={submission.id} />);
  assert.equal(draftEditor().value, completedDraft.feedback.feedbackMd);
  draftState.current = { ...completedDraft, id: 'saved', teacherEditedFeedback: { feedbackMd: 'Saved revision' } };
  view.rerender(<TeacherGradeFormPage submissionId={submission.id} />);
  assert.equal(draftEditor().value, 'Saved revision');
  assert.equal(teacherFeedback().value, 'Separate teacher text');
  assert.equal(request.mock.calls.length + regenerate.mock.calls.length, 0);
});

test.each(['Approve', 'Finalize'])('%s posts Teacher feedback and retries only the failed decision', async (action) => {
  hasGrade = false;
  const decision = action === 'Approve' ? approve : finalize;
  const retry = action === 'Approve' ? 'Retry approval' : 'Retry finalization';
  draftState.current = { ...completedDraft, visibilityMode: 'instant_student_visible' };
  save.mockImplementationOnce(async () => {
    hasGrade = true;
    return grade;
  });
  decision.mockRejectedValueOnce(new Error('Temporary failure'));
  render(<TeacherGradeFormPage submissionId={submission.id} />);
  edit(draftEditor(), 'Draft A');
  fireEvent.click(button(action + ' after posting grade'));
  assert.equal(teacherFeedback().value, 'Draft A');
  edit(teacherFeedback(), ' Teacher B ');
  edit(draftEditor(), 'Draft C');
  assert.equal(teacherFeedback().value, ' Teacher B ');
  fireEvent.click(button('Post Grade'));
  await waitFor(() => assert.equal(decision.mock.calls.length, 1));
  assert.equal(save.mock.calls[0][0].payload.feedbackMd, 'Teacher B');
  assert.deepEqual(decision.mock.calls[0][0], {
    draftId: 'draft-1', payload: { feedbackMd: 'Teacher B', expectedGradeUpdatedAt: grade.updatedAt },
  });
  assert.equal(button('Update Grade').disabled, true);
  edit(teacherFeedback(), ' ');
  assert.equal(button(retry).disabled, true);
  edit(teacherFeedback(), 'Teacher D');
  edit(draftEditor(), 'Draft E');
  fireEvent.click(button(retry));
  await waitFor(() => assert.equal(decision.mock.calls.length, 2));
  assert.deepEqual(decision.mock.calls[1][0], {
    draftId: 'draft-1', payload: { feedbackMd: 'Teacher D', expectedGradeUpdatedAt: grade.updatedAt },
  });
  await waitFor(() => assert.equal(button('Update Grade').disabled, false));
  assert.equal(teacherFeedback().value, 'Teacher D');
  assert.equal(save.mock.calls.length, 1);
});

test.each([false, true])('retry normalizes only the submitted feedback before later review (edited %s)', async (edited) => {
  hasGrade = false;
  save.mockImplementationOnce(async () => { hasGrade = true; return grade; });
  let finish!: (result: { gradeUpdatedAt: string }) => void;
  approve.mockRejectedValueOnce(new Error('Offline'))
    .mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
  const view = render(<TeacherGradeFormPage submissionId={submission.id} />);
  fireEvent.click(button('Approve after posting grade'));
  fireEvent.click(button('Post Grade'));
  await waitFor(() => assert.equal(approve.mock.calls.length, 1));
  edit(teacherFeedback(), ' Revised ');
  fireEvent.click(button('Retry approval'));
  if (edited) edit(teacherFeedback(), 'New local note');
  finish({ gradeUpdatedAt: '2026-01-02T00:00:00.000Z' });
  await waitFor(() => assert.equal(button('Update Grade').disabled, false));
  grade.updatedAt = '2026-01-03T00:00:00.000Z';
  grade.feedback = 'Later teacher comment';
  view.rerender(<TeacherGradeFormPage submissionId={submission.id} />);
  fireEvent.click(button('Review current grade'));
  assert.equal(teacherFeedback().value, edited ? 'New local note' : 'Later teacher comment');
  assert.equal(save.mock.calls.length, 1);
});

test('queuing respects existing Teacher feedback and only explicit copying replaces it', async () => {
  hasGrade = false;
  save.mockResolvedValueOnce(grade);
  render(<TeacherGradeFormPage submissionId={submission.id} />);
  edit(teacherFeedback(), 'My feedback');
  edit(draftEditor(), 'Alternative');
  fireEvent.click(button('Approve after posting grade'));
  assert.equal(teacherFeedback().value, 'My feedback');
  edit(teacherFeedback(), '  ');
  fireEvent.click(button('Post Grade'));
  assert.equal(save.mock.calls.length, 0);
  assert.equal(approve.mock.calls.length, 0);
  fireEvent.click(button('Use in feedback field'));
  assert.equal(teacherFeedback().value, 'Alternative');
  edit(draftEditor(), '');
  fireEvent.click(button('Post Grade'));
  await waitFor(() => assert.equal(approve.mock.calls.length, 1));
  assert.equal(save.mock.calls[0][0].payload.feedbackMd, 'Alternative');
  assert.equal(approve.mock.calls[0][0].payload.feedbackMd, 'Alternative');
});

test.each(['submission', 'replacement', 'draft'])('discard private edits on a different %s', (change) => {
  const view = render(<TeacherGradeFormPage submissionId={submission.id} />);
  edit(draftEditor(), 'Only for this work');
  if (change === 'submission') submission.id = 'submission-2';
  if (change === 'replacement') submission.version++;
  if (change === 'draft') draftState.current = { ...completedDraft, id: 'draft-2' };
  view.rerender(<TeacherGradeFormPage submissionId={submission.id} />);
  if (change === 'replacement') fireEvent.click(button('Review replacement submission'));
  assert.equal(draftEditor().value, 'Deterministic completed draft.');
  assert.equal(approve.mock.calls.length + finalize.mock.calls.length, 0);
});

test('a failed queued approval preserves feedback typed while the grade saves', async () => {
  hasGrade = false;
  let finish!: (grade: { id: string; updatedAt: string }) => void;
  save.mockReset().mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
  approve.mockRejectedValueOnce(new Error('Approval unavailable'));
  render(<TeacherGradeFormPage submissionId={submission.id} />);
  const field = screen.getByLabelText('Teacher feedback') as HTMLTextAreaElement;
  fireEvent.click(screen.getByRole('button', { name: 'Approve after posting grade' }));
  fireEvent.click(screen.getByRole('button', { name: 'Post Grade' }));
  await waitFor(() => assert.equal(save.mock.calls.length, 1));
  fireEvent.change(field, { target: { value: 'Keep this edit' } });
  hasGrade = true;
  finish(grade);
  await waitFor(() => assert.equal(approve.mock.calls.length, 1));
  assert.equal(field.value, 'Keep this edit');
});

test.each([false, true])('after approval, conflict review preserves only local feedback edits (edited %s)', async (edited) => {
  grade.feedback = 'Original';
  grade.updatedAt = '2026-01-01T00:00:00.000Z';
  const revision = '2026-01-02T00:00:00.000Z';
  approve.mockResolvedValueOnce({ gradeUpdatedAt: revision });
  save.mockReset().mockRejectedValueOnce(Object.assign(new Error('Grade changed'), { status: 409 }));
  const view = render(<TeacherGradeFormPage submissionId={submission.id} />);
  const field = screen.getByPlaceholderText('Provide detailed feedback to the student...') as HTMLTextAreaElement;
  fireEvent.click(screen.getByRole('button', { name: /^approve$/i }));
  await waitFor(() => assert.equal(field.value, 'Deterministic completed draft.'));
  if (edited) fireEvent.change(field, { target: { value: 'Original' } });
  fireEvent.click(screen.getByRole('button', { name: 'Update Grade' }));
  await waitFor(() => assert.equal(save.mock.calls[0]?.[0].payload.expectedGradeUpdatedAt, revision));
  grade.feedback = 'Newer feedback';
  grade.updatedAt = '2026-01-03T00:00:00.000Z';
  view.rerender(<TeacherGradeFormPage submissionId={submission.id} />);
  fireEvent.click(screen.getByRole('button', { name: 'Review current grade' }));
  assert.equal(field.value, edited ? 'Original' : 'Newer feedback');
});
