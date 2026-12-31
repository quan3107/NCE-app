/** Teacher grading regressions: preserve earned scores and the reviewed version. */
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { afterEach, test, expect, vi } from 'vitest';
import type { Assignment, Submission } from '@domain';
import { rubricScoreLabel } from '../src/features/grades/components/StudentGradePresentation';
import { TeacherGradeFormPage } from '../src/features/assignments/components/TeacherGradeFormPage';
const state = vi.hoisted(() => ({
  existingGrade: null as null | {
    id: string; submissionId: string; rawScore: number | null; finalScore: number; updatedAt?: string;
    scoreDisplay?: { kind: string; label?: string };
    rubricBreakdown?: { criteria: string; points: number }[];
    adjustments: number; adjustmentRows?: { reason: string; delta: number }[];
    feedback: string;
  },
  save: vi.fn(),
  loadingRubric: false,
  assignment: {
    id: 'a', courseId: 'c', title: 'Text', type: 'text',
    assignmentConfig: null as null | { rubricId: string } | { task1?: { prompt: string }; task2?: { prompt: string } },
    maxScore: 100,
  },
  submission: {
    id: 's', assignmentId: 'a', studentName: 'Student', status: 'late',
    submittedAt: new Date('2026-01-01T00:00:00Z'), version: 1,
  },
}));
vi.mock('@features/assignments/api', () => ({ markSubmissionAsGraded: vi.fn() }));
vi.mock('@features/assignments/staff-api', () => ({
  useStaffSubmission: () => ({ submission: state.submission, assignment: state.assignment }),
}));
vi.mock('@features/grades/api', () => ({
  useGradesQuery: () => ({ data: state.existingGrade ? [state.existingGrade] : [], isLoading: false }),
  useUpsertGradeMutation: () => ({ mutateAsync: state.save }),
}));
vi.mock('@features/ai-feedback/api', () => ({
  useApproveWritingFeedbackMutation: () => ({}),
  useFinalizeWritingFeedbackMutation: () => ({}),
}));
vi.mock('@features/rubrics/api', () => ({
  useCourseRubricsQuery: () => ({
    isFetching: state.loadingRubric,
    isFetchedAfterMount: !state.loadingRubric,
    data: [{ id: 'tasks', criteria: [
      { criterion: 'Task 1 - Clarity and Style', levels: [{ points: 10 }] },
      { criterion: 'Task 2 - Clarity and Style', levels: [{ points: 10 }] },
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
  state.loadingRubric = false;
  state.assignment.type = 'text';
  state.assignment.maxScore = 100;
  state.assignment.assignmentConfig = null;
  state.submission = { ...state.submission, version: 1 };
});
test('late work retains its earned score when the teacher posts a grade', async () => {
  render(<TeacherGradeFormPage submissionId="s" />);
  enter('Raw Score', '80');
  post();
  await waitFor(() => expect(state.save.mock.calls[0]?.[0].payload.finalScore).toBe(80));
});

test.each([false, true])('a replacement requires review and keeps feedback (graded %s)', async (graded) => {
  if (graded) state.existingGrade = {
    id: 'g', submissionId: 's', rawScore: 70, finalScore: 70, adjustments: 0, feedback: 'Previous',
  };
  const view = render(<TeacherGradeFormPage submissionId="s" />);
  enter('Raw Score', '80');
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Keep' } });
  state.existingGrade = null;
  state.submission = { ...state.submission, version: 2 };
  view.rerender(<TeacherGradeFormPage submissionId="s" />);
  post();
  expect(state.save).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Review replacement submission' }));
  expect((screen.getByLabelText('Raw Score') as HTMLInputElement).value).toBe('');
  enter('Raw Score', '65');
  post();
  await waitFor(() => expect(state.save).toHaveBeenCalledOnce());
  expect(state.save.mock.calls[0][0].payload).toMatchObject({ expectedSubmissionVersion: 2, finalScore: 65, feedbackMd: 'Keep' });
});

test.each([-5, 0])('correcting points preserves offsetting adjustments (net %i)', async (net) => {
  state.assignment.maxScore = 75;
  state.existingGrade = {
    id: 'grade', submissionId: 's', rawScore: 70, finalScore: 70 + net,
    adjustments: net, feedback: 'Historical feedback',
    adjustmentRows: [{ reason: 'Bonus', delta: 80 }, { reason: 'Deduction', delta: net - 80 }],
  };
  render(<TeacherGradeFormPage submissionId="s" />);
  enter('Raw Score', '75');
  expect(screen.queryByLabelText(/Correct adjustment/)).toBeNull();
  post();
  await waitFor(() => expect(state.save).toHaveBeenCalledOnce());
  expect(state.save.mock.calls[0][0].payload).toMatchObject({ rawScore: 75, finalScore: 75 + net });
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
  expect(state.save.mock.calls[0][0].payload).toMatchObject({ rawScore: 75, finalScore: 75, feedbackMd: 'Retain this' });
});

test.each([40, 8.123, '8.123', '', '1e-400', '75.000000000000001'])('repairs saved points (%s) even when a different rubric loads', async (points) => {
  const { toGrade } = await vi.importActual<typeof import('../src/features/grades/api')>('../src/features/grades/api');
  if (typeof points === 'number') state.assignment.assignmentConfig = { rubricId: points === 40 ? 'missing' : 'r' };
  state.assignment.maxScore = 75;
  const saved = toGrade({
    id: 'grade', submissionId: 's', rawScore: 70, finalScore: 70, feedback: 'Original', updatedAt: '2026-01-01T00:00:00.000Z',
    rubricBreakdown: [{ criterion: 'First', points: '40' }, { criterion: 'Second', points }],
  }, state.submission as Submission, new Map([['a', state.assignment as Assignment]]));
  state.existingGrade = saved;
  const view = render(<TeacherGradeFormPage submissionId="s" />);
  const visible = points === 40 || Number(points) === 8.123 ? String(points) : '';
  expect((screen.getByLabelText('Second') as HTMLInputElement).value).toBe(visible);
  expect(rubricScoreLabel(saved.rubricBreakdown[1])).toBe(visible ? visible + ' points' : 'Score unavailable');
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Keep this' } });
  post();
  expect(state.save).not.toHaveBeenCalled();
  expect(screen.getByRole('alert').textContent).toContain('75');
  enter('Second', '35.01');
  post();
  expect(state.save).not.toHaveBeenCalled();
  if (points === '') enter('Raw Score', '61');
  enter('Second', '35');
  if (points === 40) {
    state.assignment = { ...state.assignment, maxScore: 100, assignmentConfig: { rubricId: 'r' } };
    view.rerender(<TeacherGradeFormPage submissionId="s" />);
    fireEvent.click(screen.getByRole('button', { name: 'Review current rubric' }));
  }
  expect(screen.getByText(points === '' ? '61/75' : points === 40 ? '70/100' : '70/75')).toBeTruthy();
  post();
  await waitFor(() => expect(state.save).toHaveBeenCalledOnce());
  expect(state.save.mock.calls[0][0].payload).toEqual({
    ...(points === '' && { rawScore: 61, finalScore: 61 }),
    expectedSubmissionVersion: 1, feedbackMd: 'Keep this', expectedGradeUpdatedAt: '2026-01-01T00:00:00.000Z',
    rubricBreakdown: [{ criterion: 'First', points: 40 }, { criterion: 'Second', points: 35 }],
  });
});

test('previews the stored unavailable grade until a rubric score changes', async () => {
  state.assignment.assignmentConfig = { rubricId: 'r' };
  state.assignment.maxScore = 20;
  state.existingGrade = {
    id: 'grade', submissionId: 's', rawScore: null, finalScore: 0, adjustments: 0,
    scoreDisplay: { kind: 'unavailable', label: 'Score unavailable' }, feedback: 'Original',
    rubricBreakdown: [{ criteria: 'Evidence', points: 8 }, { criteria: 'Organization', points: 7 }],
  };
  render(<TeacherGradeFormPage submissionId="s" />);
  expect(screen.getAllByText('—')).toHaveLength(2);
  expect(screen.getByText('N/A')).toBeTruthy();
  post();
  await waitFor(() => expect(state.save).toHaveBeenCalledOnce());
  expect(state.save.mock.calls[0][0].payload).toEqual({
    expectedSubmissionVersion: 1, feedbackMd: 'Original',
  });
  enter('Evidence', '9');
  expect(screen.getByText('16/20')).toBeTruthy();
});

test('does not copy conventional scores across similarly named tasks', () => {
  state.assignment.assignmentConfig = { rubricId: 'tasks' };
  state.existingGrade = {
    id: 'grade', submissionId: 's', rawScore: 5, finalScore: 5, adjustments: 0,
    feedback: 'Original', rubricBreakdown: [{ criteria: 'Task 1 - Clarity & Style', points: 5 }],
  };
  render(<TeacherGradeFormPage submissionId="s" />);
  expect((screen.getByLabelText('Task 1 - Clarity and Style') as HTMLInputElement).value).toBe('5');
  expect((screen.getByLabelText('Task 2 - Clarity and Style') as HTMLInputElement).value).toBe('');
  enter('Task 1 - Clarity and Style', '6');
  post();
  expect(screen.getByRole('alert').textContent).toContain('Task 2 - Clarity and Style');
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

test('hydrates both tasks from legacy writing Task Response', () => {
  state.assignment.type = 'writing';
  state.assignment.maxScore = 9;
  state.existingGrade = {
    id: 'grade', submissionId: 's', rawScore: 7, finalScore: 7, adjustments: 0,
    feedback: 'Original',
    rubricBreakdown: ['Task Response', 'Coherence and Cohesion', 'Lexical Resource', 'Grammatical Range and Accuracy']
      .map((criteria) => ({ criteria, points: 7 })),
  };
  render(<TeacherGradeFormPage submissionId="s" />);
  for (const label of ['Task 1 - Task Achievement', 'Task 2 - Task Response']) {
    expect((screen.getByLabelText(label) as HTMLInputElement).value).toBe('7');
  }
  expect(screen.getByText('Band 7')).toBeTruthy();
});

test('does not copy a saved Task 2 band into a missing Task 1 row', () => {
  state.assignment.type = 'writing';
  state.assignment.maxScore = 9;
  state.existingGrade = {
    id: 'grade', submissionId: 's', rawScore: 7, finalScore: 7, adjustments: 0,
    feedback: 'Original', rubricBreakdown: [{ criteria: 'Task 2 - Task Response', points: 7 }],
  };
  render(<TeacherGradeFormPage submissionId="s" />);
  expect((screen.getByLabelText('Task 1 - Task Achievement') as HTMLInputElement).value).toBe('');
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
  expect(state.save.mock.calls[0][0].payload).toEqual({ expectedSubmissionVersion: 1, feedbackMd: 'Updated' });
});

test('allows feedback on incomplete speaking grades and requires all criteria to rescore', async () => {
  state.assignment.type = 'speaking';
  state.assignment.maxScore = 9;
  state.existingGrade = {
    id: 'grade', submissionId: 's', rawScore: 7.5, finalScore: 7.5, adjustments: 0,
    feedback: 'Original', rubricBreakdown: [{ criteria: 'Lexical Resource', points: 6 }],
  };
  render(<TeacherGradeFormPage submissionId="s" />);
  expect(screen.getByText('Band 7.5')).toBeTruthy();
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Updated' } });
  post();
  await waitFor(() => expect(state.save).toHaveBeenCalledOnce());
  expect(state.save.mock.calls[0][0].payload).toEqual({ expectedSubmissionVersion: 1, feedbackMd: 'Updated' });
  enter('Lexical Resource', '7');
  post();
  expect(screen.getByRole('alert').textContent).toContain('IELTS');
  expect(state.save).toHaveBeenCalledOnce();
});

test.each([0, 75])('corrects historical adjustments at the %i point boundary', async (rawScore) => {
  const other = rawScore ? 0 : -5;
  state.assignment.maxScore = 75;
  state.existingGrade = {
    id: 'grade', submissionId: 's', rawScore: 60, finalScore: 60,
    adjustments: 0.004 + other, feedback: 'Original',
    adjustmentRows: [{ reason: 'Bonus', delta: 0.004 }, { reason: 'Other', delta: other }],
  };
  render(<TeacherGradeFormPage submissionId="s" />);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Keep this' } });
  expect(screen.queryByLabelText('Correct adjustment (Other)')).toBeNull();
  enter('Raw Score', String(rawScore));
  post();
  expect(screen.getByRole('alert').textContent).toMatch(/two decimal places/);
  expect(state.save).not.toHaveBeenCalled();
  for (const value of ['', '0.001', '0.01', '1e-400']) {
    enter('Correct adjustment (Bonus)', value);
    post();
    expect(state.save).not.toHaveBeenCalled();
  }
  const delta = rawScore ? -0.01 : 0;
  enter('Correct adjustment (Bonus)', String(delta));
  if (!rawScore) {
    post();
    expect(state.save).not.toHaveBeenCalled();
    enter('Correct adjustment (Other)', '0');
  }
  post();
  await waitFor(() => expect(state.save).toHaveBeenCalledOnce());
  expect(state.save.mock.calls[0][0].payload).toMatchObject({
    rawScore, finalScore: rawScore + delta, feedbackMd: 'Keep this',
    adjustments: [{ reason: 'Bonus', delta }, { reason: 'Other', delta: 0 }],
  });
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

test.each(['reading', 'listening'])('feedback leaves %s answer counts and bands unchanged', async (type) => {
  state.assignment.type = type;
  state.assignment.maxScore = 9;
  state.existingGrade = {
    id: 'grade', submissionId: 's', rawScore: 34, finalScore: 7.5, adjustments: 0, feedback: 'Original',
  };
  render(<TeacherGradeFormPage submissionId="s" />);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Edited' } });
  post();
  await waitFor(() => expect(state.save).toHaveBeenCalledOnce());
  expect(state.save.mock.calls[0][0].payload).toEqual({ expectedSubmissionVersion: 1, feedbackMd: 'Edited' });
});

test.each([1, 2])('hydrates only the remaining writing task %i', (task) => {
  state.assignment.type = 'writing';
  state.assignment.maxScore = 9;
  state.assignment.assignmentConfig = task === 1 ? { task1: { prompt: 'Compare' } } : { task2: { prompt: 'Discuss' } };
  state.existingGrade = {
    id: 'grade', submissionId: 's', rawScore: 7, finalScore: 7, adjustments: 0, feedback: 'Original',
    rubricBreakdown: [2, 1].flatMap((number) => [
      number === 1 ? 'Task Achievement' : 'Task Response',
      'Lexical Resource', 'Coherence & Cohesion', 'Grammatical Range & Accuracy',
    ].map((criterion) => ({ criteria: 'Task ' + number + ' - ' + criterion, points: 5 + number }))),
  };
  render(<TeacherGradeFormPage submissionId="s" />);
  const inputs = screen.getAllByRole('spinbutton') as HTMLInputElement[];
  expect(inputs.map((input) => input.value)).toEqual(Array(4).fill(String(5 + task)));
});

test('waits for a linked rubric and allows correction of an impossible deduction', async () => {
  state.assignment.assignmentConfig = { rubricId: 'r' };
  state.assignment.maxScore = 75;
  state.loadingRubric = true;
  state.existingGrade = {
    id: 'grade', submissionId: 's', rawScore: 30, finalScore: 5, feedback: 'Original',
    adjustments: -25, adjustmentRows: [{ reason: 'Late', delta: -25 }],
    rubricBreakdown: [{ criteria: 'Evidence', points: 9 }, { criteria: 'Organization', points: 10 }],
  };
  const view = render(<TeacherGradeFormPage submissionId="s" />);
  expect(screen.queryByRole('textbox')).toBeNull();
  expect(screen.queryByRole('spinbutton')).toBeNull();
  state.loadingRubric = false;
  view.rerender(<TeacherGradeFormPage submissionId="s" />);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Retain' } });
  enter('Evidence', '10');
  post();
  expect(state.save).not.toHaveBeenCalled();
  enter('Correct adjustment (Late)', '-5');
  state.assignment.assignmentConfig = { rubricId: 'tasks' };
  view.rerender(<TeacherGradeFormPage submissionId="s" />);
  expect((screen.getByLabelText('Evidence') as HTMLInputElement).value).toBe('10');
  post();
  expect(state.save).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Review current rubric' }));
  enter('Task 1 - Clarity and Style', '10');
  enter('Task 2 - Clarity and Style', '10');
  post();
  await waitFor(() => expect(state.save).toHaveBeenCalledOnce());
  expect(state.save.mock.calls[0][0].payload).toMatchObject({
    rawScore: 20, finalScore: 15, feedbackMd: 'Retain', adjustments: [{ reason: 'Late', delta: -5 }],
    rubricBreakdown: [{ criterion: 'Task 1 - Clarity and Style' }, { criterion: 'Task 2 - Clarity and Style' }],
  });
});

test('retains feedback, raw points and stored rows during an adjustment-only edit after a rubric retry', async () => {
  state.assignment.assignmentConfig = { rubricId: 'missing' };
  state.assignment.maxScore = 75;
  state.existingGrade = {
    id: 'grade', submissionId: 's', rawScore: 30, finalScore: 5, feedback: 'Original',
    updatedAt: '2026-01-01T00:00:00.000Z',
    adjustments: -25, adjustmentRows: [{ reason: 'Late', delta: -25 }],
    rubricBreakdown: [{ criteria: 'Evidence', points: 9 }, { criteria: 'Organization', points: 10 }],
  };
  const view = render(<TeacherGradeFormPage submissionId="s" />);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Retain' } });
  state.assignment.assignmentConfig = { rubricId: 'r' };
  view.rerender(<TeacherGradeFormPage submissionId="s" />);
  enter('Correct adjustment (Late)', '-5');
  expect(screen.getByText('25/75')).toBeTruthy();
  const updatedAt = '2026-01-02T00:00:00.000Z';
  state.existingGrade = { ...state.existingGrade, updatedAt, rawScore: 31, adjustmentRows: [{ reason: 'Bonus', delta: -25 }] };
  view.rerender(<TeacherGradeFormPage submissionId="s" />);
  post();
  expect(state.save).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Review current grade' }));
  expect((screen.getByLabelText('Correct adjustment (Bonus)') as HTMLInputElement).value).toBe('-25');
  enter('Correct adjustment (Bonus)', '-5');
  post();
  await waitFor(() => expect(state.save).toHaveBeenCalledOnce());
  expect(state.save.mock.calls[0][0].payload).toEqual({
    expectedSubmissionVersion: 1, expectedGradeUpdatedAt: updatedAt, finalScore: 26, feedbackMd: 'Retain',
    adjustments: [{ reason: 'Bonus', delta: -5 }],
  });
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
