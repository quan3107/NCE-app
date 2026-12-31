/** Teacher grade logic tests preserve criterion identity across rubric changes. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adjustmentCents, adjustmentTotal } from '../src/features/assignments/components/teacherGrade.points';

import {
  calculateIeltsBandFromScores,
  getExistingGradeFormState,
  getIeltsManualGradeCriteria,
  isValidIeltsBandScore,
  uniqueRubricValues,
  repairCriteria,
  parsePointInput,
} from '../src/features/assignments/components/teacherGrade.logic';

test('transfers only unambiguous rubric marks including explicit zero', () => {
  const row = { label: 'Evidence', value: '6' };
  const criterion = { label: 'Evidence', key: 'a', max: 10 };
  const repeated = [criterion, { ...criterion, key: 'b' }];
  assert.equal(uniqueRubricValues([row], repeated)('Evidence'), undefined);
  assert.equal(uniqueRubricValues([row, row], [criterion])('Evidence'), undefined);
  assert.equal(uniqueRubricValues([{ ...row, value: '0' }], [criterion])('Evidence'), '0');
});

test('repairs keep saved labels and use linked limits only for matching rows', () => {
  const saved = [
    { key: 'saved-0', savedRowIndex: 0, label: 'Evidence', max: 75 },
    { key: 'saved-1', savedRowIndex: 1, label: 'Earlier criterion', max: 75 },
  ];
  const linked = [{ key: '0', label: 'Evidence', max: 10 }];
  assert.deepEqual(repairCriteria(saved, linked), [{ ...saved[0], max: 10 }, saved[1]]);
});

test('exact criteria win before normalized matches are considered', () => {
  const labels = ['Clarity & Style', 'Clarity and Style'];
  const rows = labels.map((label, index) => ({ label, value: index + 3 }));
  const current = labels.map((label) => ({ label, key: label, max: 10 }));
  const values = uniqueRubricValues(rows, current);
  assert.deepEqual(labels.map(values), [3, 4]);
  assert.equal(uniqueRubricValues(rows.slice(0, 1), current)(labels[1]), undefined);
});

test('offsetting adjustments retain cents independently of row order', () => {
  const amount = 50_000_000_000_000;
  assert.equal(adjustmentTotal([amount, amount, 0.01, -amount, -amount]), 0.01);
  assert.equal(adjustmentTotal([amount, -amount, 0.01, amount, -amount]), 0.01);
});

test('adjustments retain exact cents until adjacent hundredths become indistinguishable', () => {
  assert.equal(adjustmentCents(35184372088832.02), 3518437208883202);
  assert.equal(adjustmentCents(-35184372088832.01), -3518437208883201);
  assert.ok(Number.isNaN(adjustmentCents(Number('70368744177664.02'))));
  assert.ok(Number.isNaN(adjustmentCents(Number('-70368744177664.01'))));
});

test('accepts only complete decimal exponents representable in hundredths', () => {
  assert.equal(parsePointInput('7.5e1'), 75);
  assert.equal(parsePointInput('1e+4'), 10000);
  assert.equal(parsePointInput('100E-4'), 0.01);
  for (const value of ['1e', '1e-', '1e-3', '1e-400', '75000000000000001e-15']) {
    assert.ok(Number.isNaN(parsePointInput(value)));
  }
});

test('full IELTS writing assignments use task-scoped grading criteria', () => {
  const criteria = getIeltsManualGradeCriteria('writing', {
    task1: { prompt: 'Summarise the chart.' },
    task2: { prompt: 'Discuss both views.' },
  });

  assert.deepEqual(
    criteria.map(item => item.label),
    [
      'Task 1 - Task Achievement',
      'Task 1 - Coherence and Cohesion',
      'Task 1 - Lexical Resource',
      'Task 1 - Grammatical Range and Accuracy',
      'Task 2 - Task Response',
      'Task 2 - Coherence and Cohesion',
      'Task 2 - Lexical Resource',
      'Task 2 - Grammatical Range and Accuracy',
    ],
  );
  assert.equal(criteria.every(item => item.max === 9 && item.step === 0.5), true);
  assert.deepEqual(
    criteria.map(item => item.payloadCriterion),
    [
      'Task 1 - Task Achievement',
      'Task 1 - Coherence and Cohesion',
      'Task 1 - Lexical Resource',
      'Task 1 - Grammatical Range and Accuracy',
      'Task 2 - Task Response',
      'Task 2 - Coherence and Cohesion',
      'Task 2 - Lexical Resource',
      'Task 2 - Grammatical Range and Accuracy',
    ],
  );
});

test('Task 1-only IELTS writing assignments use Task Achievement criteria', () => {
  const criteria = getIeltsManualGradeCriteria('writing', {
    task1: { prompt: 'Summarise the chart.' },
  });

  assert.deepEqual(
    criteria.map(item => item.label),
    [
      'Task Achievement',
      'Coherence and Cohesion',
      'Lexical Resource',
      'Grammatical Range and Accuracy',
    ],
  );
});

test('Task 2-only IELTS writing assignments use Task Response criteria', () => {
  const criteria = getIeltsManualGradeCriteria('writing', {
    task2: { prompt: 'Discuss both views.' },
  });

  assert.deepEqual(
    criteria.map(item => item.label),
    [
      'Task Response',
      'Coherence and Cohesion',
      'Lexical Resource',
      'Grammatical Range and Accuracy',
    ],
  );
});

test('speaking assignments use official IELTS speaking grading criteria', () => {
  const criteria = getIeltsManualGradeCriteria('speaking');

  assert.deepEqual(
    criteria.map(item => item.label),
    [
      'Fluency and Coherence',
      'Lexical Resource',
      'Grammatical Range and Accuracy',
      'Pronunciation',
    ],
  );
});

test('IELTS criterion scores average to the nearest half band', () => {
  const criteria = getIeltsManualGradeCriteria('speaking');
  const scores = {
    fluencyAndCoherence: 6.5,
    lexicalResource: 7,
    grammaticalRangeAndAccuracy: 7.5,
    pronunciation: 7,
  };

  assert.equal(calculateIeltsBandFromScores(criteria, scores), 7);
});

test('IELTS writing band weights Task 2 twice as much as Task 1', () => {
  const criteria = getIeltsManualGradeCriteria('writing', {
    task1: { prompt: 'Summarise the chart.' },
    task2: { prompt: 'Discuss both views.' },
  });
  const scores = {
    task1TaskAchievement: 5,
    task1CoherenceAndCohesion: 5,
    task1LexicalResource: 5,
    task1GrammaticalRangeAndAccuracy: 5,
    task2TaskResponse: 8,
    task2CoherenceAndCohesion: 8,
    task2LexicalResource: 8,
    task2GrammaticalRangeAndAccuracy: 8,
  };

  assert.equal(calculateIeltsBandFromScores(criteria, scores), 7);
});

test('IELTS band controls only accept half-step band values', () => {
  assert.equal(isValidIeltsBandScore(6.5), true);
  assert.equal(isValidIeltsBandScore(6.25), false);
  assert.equal(isValidIeltsBandScore(9.5), false);
});

test('existing IELTS writing grades hydrate rubric scores and feedback', () => {
  const criteria = getIeltsManualGradeCriteria('writing', {
    task1: { prompt: 'Summarise the chart.' },
    task2: { prompt: 'Discuss both views.' },
  });

  const state = getExistingGradeFormState(
    {
      id: 'grade-writing',
      submissionId: 'submission-writing',
      assignmentId: 'assignment-writing',
      studentId: 'student-1',
      rubricBreakdown: [
        { criteria: 'Task 1 - Task Achievement', points: 6.5, maxPoints: 9, scale: 'ielts_band' },
        { criteria: 'Task 1 - Coherence and Cohesion', points: 7, maxPoints: 9, scale: 'ielts_band' },
        { criteria: 'Task 1- Lexical Resource', points: 7, maxPoints: 9, scale: 'ielts_band' },
        {
          criteria: 'Task 1 - Grammatical Range and Accuracy',
          points: 6.5,
          maxPoints: 9,
          scale: 'ielts_band',
        },
        { criteria: 'Task 2 - Task Response', points: 7.5, maxPoints: 9, scale: 'ielts_band' },
        { criteria: 'Task 2 - Coherence and Cohesion', points: 7, maxPoints: 9, scale: 'ielts_band' },
        { criteria: 'Task 2 -Lexical Resource', points: 7.5, maxPoints: 9, scale: 'ielts_band' },
        {
          criteria: 'Task 2 - Grammatical Range and Accuracy',
          points: 7,
          maxPoints: 9,
          scale: 'ielts_band',
        },
      ],
      rawScore: 7,
      adjustments: 0,
      finalScore: 7,
      band: 7,
      maxScore: 9,
      scoreDisplay: { kind: 'ielts_band', value: 7, max: 9 },
      feedback: 'Use a clearer overview and add more precise comparisons.',
      feedbackLabel: 'teacher feedback',
    },
    criteria,
    true,
  );

  assert.deepEqual(state.scores, {
    task1TaskAchievement: 6.5,
    task1CoherenceAndCohesion: 7,
    task1LexicalResource: 7,
    task1GrammaticalRangeAndAccuracy: 6.5,
    task2TaskResponse: 7.5,
    task2CoherenceAndCohesion: 7,
    task2LexicalResource: 7.5,
    task2GrammaticalRangeAndAccuracy: 7,
  });
  assert.equal(state.rawScoreInput, 7);
  assert.equal(state.feedback, 'Use a clearer overview and add more precise comparisons.');
});

test('legacy IELTS writing grade criteria hydrate current task-scoped fields', () => {
  const criteria = getIeltsManualGradeCriteria('writing', {
    task1: { prompt: 'Summarise the chart.' },
    task2: { prompt: 'Discuss both views.' },
  });

  const state = getExistingGradeFormState(
    {
      id: 'legacy-writing-grade',
      submissionId: 'submission-writing',
      assignmentId: 'assignment-writing',
      studentId: 'student-1',
      rubricBreakdown: [
        { criteria: 'Task Achievement', points: 7, maxPoints: 9, scale: 'ielts_band' },
        { criteria: 'Coherence & Cohesion', points: 7.5, maxPoints: 9, scale: 'ielts_band' },
        { criteria: 'Lexical Resource', points: 8, maxPoints: 9, scale: 'ielts_band' },
        {
          criteria: 'Grammatical Range & Accuracy',
          points: 6.5,
          maxPoints: 9,
          scale: 'ielts_band',
        },
      ],
      rawScore: 7.5,
      adjustments: 0,
      finalScore: 7.5,
      band: 7.5,
      maxScore: 9,
      scoreDisplay: { kind: 'ielts_band', value: 7.5, max: 9 },
      feedback: 'Legacy rubric feedback.',
      feedbackLabel: 'teacher feedback',
    },
    criteria,
    true,
  );

  assert.deepEqual(state.scores, {
    task1TaskAchievement: 7,
    task1CoherenceAndCohesion: 7.5,
    task1LexicalResource: 8,
    task1GrammaticalRangeAndAccuracy: 6.5,
    task2TaskResponse: 7,
    task2CoherenceAndCohesion: 7.5,
    task2LexicalResource: 8,
    task2GrammaticalRangeAndAccuracy: 6.5,
  });
});

test('legacy full IELTS writing task achievement response criteria hydrate both task fields', () => {
  const criteria = getIeltsManualGradeCriteria('writing', {
    task1: { prompt: 'Summarise the chart.' },
    task2: { prompt: 'Discuss both views.' },
  });

  const state = getExistingGradeFormState(
    {
      id: 'combined-legacy-writing-grade',
      submissionId: 'submission-writing',
      assignmentId: 'assignment-writing',
      studentId: 'student-1',
      rubricBreakdown: [
        {
          criteria: 'Task Achievement / Task Response',
          points: 6.5,
          maxPoints: 9,
          scale: 'ielts_band',
        },
        { criteria: 'Coherence & Cohesion', points: 7, maxPoints: 9, scale: 'ielts_band' },
        { criteria: 'Lexical Resource', points: 7.5, maxPoints: 9, scale: 'ielts_band' },
        {
          criteria: 'Grammatical Range & Accuracy',
          points: 7,
          maxPoints: 9,
          scale: 'ielts_band',
        },
      ],
      rawScore: 7,
      adjustments: 0,
      finalScore: 7,
      band: 7,
      maxScore: 9,
      scoreDisplay: { kind: 'ielts_band', value: 7, max: 9 },
      feedback: 'Combined legacy rubric feedback.',
      feedbackLabel: 'teacher feedback',
    },
    criteria,
    true,
  );

  assert.equal(state.scores.task1TaskAchievement, 6.5);
  assert.equal(state.scores.task2TaskResponse, 6.5);
});
