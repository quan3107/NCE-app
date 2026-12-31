/** Teacher grading regressions: preserve earned scores and the reviewed version. */
import {
  cleanup,
  render,
  screen,
  fireEvent,
  waitFor,
} from '@testing-library/react';
import { afterEach, test, expect, vi } from 'vitest';
import { TeacherGradeFormPage } from '../src/features/assignments/components/TeacherGradeFormPage';
const state = vi.hoisted(() => ({
  existingGrade: null as null | {
    id: string;
    submissionId: string;
    rawScore: number | null;
    rubricBreakdown?: { criteria: string; points: number }[];
    finalScore: number;
    adjustments: number;
    feedback: string;
  },
  save: vi.fn(),
  assignment: {
    id: 'a',
    courseId: 'c',
    title: 'Text',
    type: 'text',
    assignmentConfig: null as null | { rubricId: string } | { task1: { prompt: string } },
    maxScore: 100,
  },
  submission: {
    id: 's',
    assignmentId: 'a',
    studentName: 'Student',
    status: 'late',
    submittedAt: new Date('2026-01-01T00:00:00Z'),
    version: 1,
  },
}));
vi.mock('@features/assignments/api', () => ({
  useAssignmentResources: () => ({
    assignments: [state.assignment],
    submissions: [state.submission],
  }),
  markSubmissionAsGraded: vi.fn(),
}));
vi.mock('@features/assignments/staff-api', () => ({
  useStaffSubmission: () => ({ submission: state.submission, assignment: state.assignment }),
}));
vi.mock('@features/grades/api', () => ({
  useGradesQuery: () => ({
    data: state.existingGrade ? [state.existingGrade] : [],
    isLoading: false,
  }),
  useUpsertGradeMutation: () => ({ mutateAsync: state.save }),
}));
vi.mock('@features/ai-feedback/api', () => ({
  useApproveWritingFeedbackMutation: () => ({}),
  useFinalizeWritingFeedbackMutation: () => ({}),
}));
vi.mock('@features/rubrics/api', () => ({
  useCourseRubricsQuery: () => ({
    data: [{ id: 'tasks', criteria: [
      { criterion: 'Task 1 - Evidence', levels: [{ points: 10 }] },
      { criterion: 'Task 2 - Evidence', levels: [{ points: 10 }] },
    ] }, { id: 'r', criteria: [
      { criterion: 'Evidence', levels: [{ points: 10 }] },
      { criterion: 'Organization', levels: [{ points: 10 }] },
    ] }],
  }),
}));
vi.mock('@store/authStore', () => ({
  useAuthStore: () => ({ currentUser: { id: 'teacher', role: 'teacher' } }),
}));
vi.mock('@lib/router', () => ({ useRouter: () => ({ navigate: vi.fn() }) }));
vi.mock('../src/features/assignments/components/AiFeedbackReviewPanel', () => ({
  AiFeedbackReviewPanel: () => null,
}));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  state.existingGrade = null;
  state.assignment.type = 'text';
  state.assignment.maxScore = 100;
  state.assignment.assignmentConfig = null;
  state.submission = { ...state.submission, version: 1 };
});
test('late work retains its earned score when the teacher posts a grade', async () => {
  render(<TeacherGradeFormPage submissionId="s" />);
  enter('Raw Score', '80');
  post();
  await waitFor(() => expect(state.save).toHaveBeenCalled());
  expect(state.save.mock.calls[0][0].payload.finalScore).toBe(80);
});

test('a refetch cannot advance the version attached to existing feedback', async () => {
  const view = render(<TeacherGradeFormPage submissionId="s" />);
  enter('Raw Score', '80');
  state.submission = { ...state.submission, version: 2 };
  view.rerender(<TeacherGradeFormPage submissionId="s" />);
  post();
  await waitFor(() =>
    expect(state.save).toHaveBeenLastCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({
          expectedSubmissionVersion: 1,
          finalScore: 80,
        }),
      }),
    ),
  );
});

test('editing an existing grade preserves its historical adjustment without relabeling it', async () => {
  state.existingGrade = {
    id: 'grade',
    submissionId: 's',
    rawScore: 80,
    finalScore: 75,
    adjustments: -5,
    feedback: 'Historical feedback',
  };
  render(<TeacherGradeFormPage submissionId="s" />);
  enter('Raw Score', '81');
  post();
  await waitFor(() => expect(state.save).toHaveBeenCalled());
  expect(state.save.mock.calls[0][0].payload).toMatchObject({
    rawScore: 81,
    finalScore: 76,
  });
  expect(state.save.mock.calls[0][0].payload.adjustments).toBeUndefined();
});

test.each([false, true])('does not invent missing scores during a feedback edit (rubric %s)', async (rubric) => {
  if (rubric) state.assignment.assignmentConfig = { rubricId: 'r' };
  state.existingGrade = {
    id: 'grade', submissionId: 's', rawScore: null, finalScore: 60,
    adjustments: 0, feedback: 'Original', rubricBreakdown: [],
  };
  render(<TeacherGradeFormPage submissionId="s" />);
  expect((screen.getByLabelText(rubric ? 'Evidence' : 'Raw Score') as HTMLInputElement).value).toBe('');
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Revised' } });
  post();
  await waitFor(() => expect(state.save).toHaveBeenCalledOnce());
  expect(state.save.mock.calls[0][0].payload).toEqual({
    expectedSubmissionVersion: 1, feedbackMd: 'Revised',
  });
});

test.each(['rawScore', 'finalScore'])('checks retained %s before a feedback update', async (field) => {
  state.assignment.maxScore = 75;
  state.existingGrade = {
    id: 'grade', submissionId: 's', rawScore: 60, finalScore: 60,
    [field]: 80, adjustments: 0, feedback: 'Original', rubricBreakdown: [],
  };
  render(<TeacherGradeFormPage submissionId="s" />);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Retain this' } });
  post();
  expect(state.save).not.toHaveBeenCalled();
  expect(screen.getByRole('alert').textContent).toContain('75');
  enter('Raw Score', '75');
  post();
  await waitFor(() => expect(state.save).toHaveBeenCalledOnce());
  expect(state.save.mock.calls[0][0].payload).toMatchObject({
    rawScore: 75, finalScore: 75, feedbackMd: 'Retain this',
  });
});

test.each([false, true])('corrects stale rubric totals without a loaded rubric (linked %s)', async (linked) => {
  if (linked) state.assignment.assignmentConfig = { rubricId: 'missing' };
  state.assignment.maxScore = 75;
  state.existingGrade = {
    id: 'grade', submissionId: 's', rawScore: 70, finalScore: 70,
    adjustments: 0, feedback: 'Original',
    rubricBreakdown: [{ criteria: 'First', points: 40 }, { criteria: 'Second', points: 40 }],
  };
  render(<TeacherGradeFormPage submissionId="s" />);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Keep this' } });
  post();
  expect(state.save).not.toHaveBeenCalled();
  expect(screen.getByRole('alert').textContent).toContain('75');
  enter('Second', '35');
  post();
  await waitFor(() => expect(state.save).toHaveBeenCalledOnce());
  expect(state.save.mock.calls[0][0].payload).toMatchObject({
    rawScore: 75, finalScore: 75, feedbackMd: 'Keep this',
    rubricBreakdown: [{ criterion: 'First', points: 40 }, { criterion: 'Second', points: 35 }],
  });
});

test('does not copy conventional scores across similarly named tasks', () => {
  state.assignment.assignmentConfig = { rubricId: 'tasks' };
  state.existingGrade = {
    id: 'grade', submissionId: 's', rawScore: 5, finalScore: 5, adjustments: 0,
    feedback: 'Original', rubricBreakdown: [{ criteria: 'Task 1 - Evidence', points: 5 }],
  };
  render(<TeacherGradeFormPage submissionId="s" />);
  expect((screen.getByLabelText('Task 2 - Evidence') as HTMLInputElement).value).toBe('');
  enter('Task 1 - Evidence', '6');
  post();
  expect(screen.getByRole('alert').textContent).toContain('Task 2 - Evidence');
  expect(state.save).not.toHaveBeenCalled();
});

test('requires the missing rubric entry when changing an existing score', () => {
  state.assignment.assignmentConfig = { rubricId: 'r' };
  state.existingGrade = {
    id: 'grade', submissionId: 's', rawScore: 0, finalScore: 0, adjustments: 0,
    feedback: 'Original', rubricBreakdown: [{ criteria: 'Evidence', points: 0 }],
  };
  render(<TeacherGradeFormPage submissionId="s" />);
  expect((screen.getByLabelText('Evidence') as HTMLInputElement).value).toBe('0');
  enter('Evidence', '1');
  post();
  expect(screen.getByRole('alert').textContent).toContain('Organization');
  expect(state.save).not.toHaveBeenCalled();
});

function post() {
  fireEvent.click(screen.getByRole('button', { name: /^(Post|Update) Grade$/ }));
}

function enter(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

test.each(['0', '0.29', '9999.99', '10000'])('posts explicit %s points', async (value) => {
  state.assignment.maxScore = 10000;
  render(<TeacherGradeFormPage submissionId="s" />);
  enter('Raw Score', value);
  post();
  await waitFor(() => expect(state.save).toHaveBeenCalledOnce());
  expect(state.save.mock.calls[0][0].payload).toMatchObject({
    rawScore: Number(value), finalScore: Number(value),
  });
});

test('blocks invalid scores and keeps feedback through correction', async () => {
  state.assignment.maxScore = 75;
  render(<TeacherGradeFormPage submissionId="s" />);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Keep this' } });
  for (const value of ['', '-1', '76', '0.001', '1e', '1e-400', '75.000000000000001']) {
    enter('Raw Score', value);
    post();
    expect(screen.getByLabelText('Raw Score').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(state.save).not.toHaveBeenCalled();
  }
  enter('Raw Score', '75');
  expect(screen.queryByRole('alert')).toBeNull();
  post();
  await waitFor(() => expect(state.save).toHaveBeenCalledOnce());
  expect(state.save.mock.calls[0][0].payload).toMatchObject({
    rawScore: 75, finalScore: 75, feedbackMd: 'Keep this',
  });
});

test.each(['speaking', 'writing'])('preserves historical %s bands on feedback edits', async (type) => {
  state.assignment.type = type;
  state.assignment.maxScore = 9;
  if (type === 'writing') state.assignment.assignmentConfig = { task1: { prompt: 'Compare' } };
  const labels = type === 'speaking'
    ? ['Fluency and Coherence', 'Pronunciation']
    : ['Task Achievement', 'Coherence and Cohesion'];
  state.existingGrade = {
    id: 'grade', submissionId: 's', rawScore: 7.5, finalScore: 7.5,
    adjustments: 0, feedback: 'Original',
    rubricBreakdown: [...labels, 'Lexical Resource', 'Grammatical Range & Accuracy']
      .map((criteria) => ({ criteria, points: 7.5 })),
  };
  render(<TeacherGradeFormPage submissionId="s" />);
  expect((screen.getByLabelText('Grammatical Range and Accuracy') as HTMLInputElement).value).toBe('7.5');
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Updated' } });
  post();
  await waitFor(() => expect(state.save).toHaveBeenCalledOnce());
  expect(state.save.mock.calls[0][0].payload).toMatchObject({ band: 7.5, feedbackMd: 'Updated' });
});

test('does not round a historical adjustment down to the maximum', () => {
  state.assignment.maxScore = 75;
  state.existingGrade = {
    id: 'grade', submissionId: 's', rawScore: 60, finalScore: 60,
    adjustments: 0.004, feedback: 'Original',
  };
  render(<TeacherGradeFormPage submissionId="s" />);
  enter('Raw Score', '75');
  post();
  expect(screen.getByRole('alert').textContent).toMatch(/two decimal places/);
  expect(state.save).not.toHaveBeenCalled();
});

test.each([-5, 5])('blocks out-of-range adjusted scores (%s)', (adjustments) => {
  state.existingGrade = {
    id: 'grade', submissionId: 's', rawScore: 50, finalScore: 50 + adjustments,
    adjustments, feedback: 'Retain this',
  };
  render(<TeacherGradeFormPage submissionId="s" />);
  enter('Raw Score', adjustments < 0 ? '1' : '99');
  post();
  expect(screen.getByRole('alert').textContent).toMatch(/between 0 and 100/);
  expect(state.save).not.toHaveBeenCalled();
});

test('checks rubric inputs and their sum without floating point drift', async () => {
  state.assignment.assignmentConfig = { rubricId: 'r' };
  state.assignment.maxScore = 15;
  render(<TeacherGradeFormPage submissionId="s" />);
  post();
  expect(state.save).not.toHaveBeenCalled();
  enter('Organization', '1');
  for (const value of ['11', '-1', '0.001', '1e-400', '10.000000000000001', '']) {
    enter('Evidence', value);
    post();
    expect(state.save).not.toHaveBeenCalled();
  }
  enter('Organization', '10');
  enter('Evidence', '6');
  post();
  expect(state.save).not.toHaveBeenCalled();
  enter('Evidence', '0.1');
  enter('Organization', '0.2');
  post();
  await waitFor(() => expect(state.save).toHaveBeenCalledOnce());
  expect(state.save.mock.calls[0][0].payload).toMatchObject({ rawScore: 0.3, finalScore: 0.3 });
});
