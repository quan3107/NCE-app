/**
 * Location: features/assignments/components/teacherGrade.logic.ts
 * Purpose: Keep grading rubric extraction and score helpers outside the page component.
 * Why: Makes the teacher grading route smaller while keeping scoring behavior testable.
 */

import type { Grade } from '@domain';

export type GradeCriterion = {
  key: string;
  label: string;
  max: number;
  step?: number;
  payloadCriterion?: string;
  savedRowIndex?: number;
};

const IELTS_WRITING_GRADE_CRITERIA: GradeCriterion[] = [
  {
    key: 'task1TaskAchievement',
    label: 'Task 1 - Task Achievement',
    payloadCriterion: 'Task 1 - Task Achievement',
    max: 9,
    step: 0.5,
  },
  {
    key: 'task1CoherenceAndCohesion',
    label: 'Task 1 - Coherence and Cohesion',
    payloadCriterion: 'Task 1 - Coherence and Cohesion',
    max: 9,
    step: 0.5,
  },
  {
    key: 'task1LexicalResource',
    label: 'Task 1 - Lexical Resource',
    payloadCriterion: 'Task 1 - Lexical Resource',
    max: 9,
    step: 0.5,
  },
  {
    key: 'task1GrammaticalRangeAndAccuracy',
    label: 'Task 1 - Grammatical Range and Accuracy',
    payloadCriterion: 'Task 1 - Grammatical Range and Accuracy',
    max: 9,
    step: 0.5,
  },
  {
    key: 'task2TaskResponse',
    label: 'Task 2 - Task Response',
    payloadCriterion: 'Task 2 - Task Response',
    max: 9,
    step: 0.5,
  },
  {
    key: 'task2CoherenceAndCohesion',
    label: 'Task 2 - Coherence and Cohesion',
    payloadCriterion: 'Task 2 - Coherence and Cohesion',
    max: 9,
    step: 0.5,
  },
  {
    key: 'task2LexicalResource',
    label: 'Task 2 - Lexical Resource',
    payloadCriterion: 'Task 2 - Lexical Resource',
    max: 9,
    step: 0.5,
  },
  {
    key: 'task2GrammaticalRangeAndAccuracy',
    label: 'Task 2 - Grammatical Range and Accuracy',
    payloadCriterion: 'Task 2 - Grammatical Range and Accuracy',
    max: 9,
    step: 0.5,
  },
];

const IELTS_WRITING_TASK_1_GRADE_CRITERIA: GradeCriterion[] = [
  {
    key: 'taskAchievement',
    label: 'Task Achievement',
    max: 9,
    step: 0.5,
  },
  {
    key: 'coherenceAndCohesion',
    label: 'Coherence and Cohesion',
    max: 9,
    step: 0.5,
  },
  {
    key: 'lexicalResource',
    label: 'Lexical Resource',
    max: 9,
    step: 0.5,
  },
  {
    key: 'grammaticalRangeAndAccuracy',
    label: 'Grammatical Range and Accuracy',
    max: 9,
    step: 0.5,
  },
];

const IELTS_WRITING_TASK_2_GRADE_CRITERIA: GradeCriterion[] = [
  {
    key: 'taskResponse',
    label: 'Task Response',
    max: 9,
    step: 0.5,
  },
  {
    key: 'coherenceAndCohesion',
    label: 'Coherence and Cohesion',
    max: 9,
    step: 0.5,
  },
  {
    key: 'lexicalResource',
    label: 'Lexical Resource',
    max: 9,
    step: 0.5,
  },
  {
    key: 'grammaticalRangeAndAccuracy',
    label: 'Grammatical Range and Accuracy',
    max: 9,
    step: 0.5,
  },
];

const IELTS_SPEAKING_GRADE_CRITERIA: GradeCriterion[] = [
  {
    key: 'fluencyAndCoherence',
    label: 'Fluency and Coherence',
    max: 9,
    step: 0.5,
  },
  {
    key: 'lexicalResource',
    label: 'Lexical Resource',
    max: 9,
    step: 0.5,
  },
  {
    key: 'grammaticalRangeAndAccuracy',
    label: 'Grammatical Range and Accuracy',
    max: 9,
    step: 0.5,
  },
  {
    key: 'pronunciation',
    label: 'Pronunciation',
    max: 9,
    step: 0.5,
  },
];

const asRecord = (value: unknown): Record<string, unknown> | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
};

export const getAssignmentRubricIds = (
  assignmentConfig: Record<string, unknown> | null | undefined,
): string[] => {
  const config = asRecord(assignmentConfig);
  if (!config) {
    return [];
  }

  const rubricIds = new Set<string>();
  const task1 = asRecord(config.task1);
  const task2 = asRecord(config.task2);

  if (typeof task1?.rubricId === 'string' && task1.rubricId.length > 0) {
    rubricIds.add(task1.rubricId);
  }
  if (typeof task2?.rubricId === 'string' && task2.rubricId.length > 0) {
    rubricIds.add(task2.rubricId);
  }
  if (typeof config.rubricId === 'string' && config.rubricId.length > 0) {
    rubricIds.add(config.rubricId);
  }

  return Array.from(rubricIds);
};

export const toGradeCriteria = (
  criteria: Array<{ criterion: string; levels: Array<{ points: number }> }>,
): GradeCriterion[] => {
  return criteria.map((criterion, index) => ({
    key: `${index}`,
    label: criterion.criterion,
    max:
      criterion.levels.length > 0
        ? Math.max(...criterion.levels.map((level) => level.points))
        : 100,
  }));
};

export const getIeltsManualGradeCriteria = (
  assignmentType: string | null | undefined,
  assignmentConfig?: Record<string, unknown> | null,
): GradeCriterion[] => {
  if (assignmentType === 'writing') {
    return getIeltsWritingGradeCriteria(assignmentConfig);
  }
  if (assignmentType === 'speaking') {
    return IELTS_SPEAKING_GRADE_CRITERIA;
  }
  return [];
};

export const isValidIeltsBandScore = (score: number): boolean => {
  if (!Number.isFinite(score) || score < 0 || score > 9) {
    return false;
  }
  return Math.abs(score * 2 - Math.round(score * 2)) < 0.00001;
};

export const calculateIeltsBandFromScores = (
  gradeCriteria: GradeCriterion[],
  scores: Record<string, number>,
): number => {
  if (gradeCriteria.length === 0) {
    return 0;
  }
  if (isTaskScopedWritingCriteria(gradeCriteria)) {
    const task1Average = averageCriterionScores(
      gradeCriteria.filter(criterion =>
        (criterion.payloadCriterion ?? criterion.label).startsWith('Task 1 - '),
      ),
      scores,
    );
    const task2Average = averageCriterionScores(
      gradeCriteria.filter(criterion =>
        (criterion.payloadCriterion ?? criterion.label).startsWith('Task 2 - '),
      ),
      scores,
    );
    return roundIeltsBand((task1Average + task2Average * 2) / 3);
  }
  return roundIeltsBand(averageCriterionScores(gradeCriteria, scores));
};

// Check decimal text before conversion can round away digits or underflow to zero.
export function parsePointInput(text: string): number {
  if (!/^-?(?:\d+|\d*\.\d{1,2})$/.test(text)) return Number.NaN;
  return Number(text);
}

const precise = (value: number) => Number.isFinite(value) && value === Number(value.toFixed(2));

// Validate before adding hundredths so a historical adjustment cannot
// silently round an out-of-range score back to the maximum.
export function addPoints(left: number, right: number) {
  if (!precise(left) || !precise(right)) return Number.NaN;
  return (Math.round(left * 100) + Math.round(right * 100)) / 100;
}

// Keep historical reasons and valid deltas intact. Never silently round
// a saved value or create an adjustment for an unadjusted submission.
export function adjustmentCorrection(
  grade: Grade | null,
  maximum: number,
  edits: Record<number, string>,
  draftRaw: number,
  raw: number,
) {
  const rows = grade?.adjustmentRows ?? [];
  const corrected = rows.map(({ reason, delta }, index) => ({
    reason,
    delta: edits[index] === undefined ? delta : parsePointInput(edits[index]),
  }));
  const total = rows.length
    ? corrected.reduce((sum, row) => addPoints(sum, row.delta), 0)
    : grade?.adjustments ?? 0;
  const outsideRange = [draftRaw, raw].some((score) => {
    const adjusted = addPoints(score, total);
    return score >= 0 && score <= maximum && (adjusted < 0 || adjusted > maximum);
  });
  const impossibleTotal = outsideRange || Math.abs(total) > maximum;
  const fields = rows.flatMap(({ reason, delta }, index) => {
    if (!impossibleTotal && edits[index] === undefined && precise(delta) && Math.abs(delta) <= maximum) return [];
    return [{ index, reason, value: edits[index] ?? String(delta) }];
  });
  const invalid = corrected.some(({ delta }) => !precise(delta) || Math.abs(delta) > maximum);
  return {
    fields, total, invalid,
    replacement: Object.keys(edits).length ? corrected : undefined,
  };
}

export function pointError(
  raw: number,
  final: number,
  maximum: number,
  criteria: GradeCriterion[],
  scores: Record<string, number>,
) {
  for (const criterion of criteria) {
    const points = scores[criterion.key];
    if (!precise(points) || points < 0 || points > criterion.max) {
      return `Enter 0 to ${criterion.max} points for ${criterion.label} using at most two decimal places.`;
    }
  }
  if (!precise(raw) || !precise(final)) return 'Use at most two decimal places for scores.';
  if (!Number.isFinite(maximum) || maximum <= 0 || maximum > 10_000) {
    return 'Check the assignment maximum before posting.';
  }
  if (raw < 0 || raw > maximum || final < 0 || final > maximum) {
    return `Raw and final scores must be between 0 and ${maximum}.`;
  }
  return null;
}

// The server validates retained rows even on a feedback-only edit.
// Expose invalid unlinked rows for correction, preserving order and labels.
export function invalidSavedCriteria(grade: Grade | null, maximum: number): GradeCriterion[] {
  const rows = grade?.rubricBreakdown ?? [];
  const total = rows.reduce((sum, row) => addPoints(sum, row.points), 0);
  if (precise(total) && total <= maximum && rows.every((row) => row.points >= 0)) return [];
  return rows.map((row, index) => ({
    key: 'saved-' + index,
    label: row.criteria,
    max: maximum,
    savedRowIndex: index,
  }));
}

export const calculateRawScore = (
  rubricDrivenMode: boolean,
  gradeCriteria: GradeCriterion[],
  scores: Record<string, number>,
  rawScoreInput: number,
  mode: 'sum' | 'ieltsBand' = 'sum',
) =>
  rubricDrivenMode
    ? mode === 'ieltsBand'
      ? calculateIeltsBandFromScores(gradeCriteria, scores)
      : gradeCriteria.reduce((sum, criterion) => addPoints(sum, scores[criterion.key]), 0)
    : rawScoreInput;

// Carry a mark only if the label identifies a single source and target.
export function uniqueRubricValues<T>(
  rows: { label: string; value: T }[],
  criteria: GradeCriterion[],
) {
  const labels = criteria.map((row) => normalizeLegacyGradeCriterion(row.label));
  const values = new Map<string, T | undefined>();
  for (const row of rows) {
    const name = normalizeLegacyGradeCriterion(row.label);
    if (labels.indexOf(name) !== labels.lastIndexOf(name)) continue;
    values.set(name, values.has(name) ? undefined : row.value);
  }
  return (label: string) => values.get(normalizeLegacyGradeCriterion(label));
}

export type ExistingGradeFormState = {
  scores: Record<string, number>;
  rawScoreInput: number | null;
  feedback: string;
};

export const getExistingGradeFormState = (
  existingGrade: Grade | null,
  gradeCriteria: GradeCriterion[],
  rubricDrivenMode: boolean,
  ieltsGradingMode = existingGrade?.scoreDisplay?.kind === 'ielts_band',
): ExistingGradeFormState => {
  const defaultScores = rubricDrivenMode
    ? Object.fromEntries(gradeCriteria.map((criterion) => [criterion.key, 0]))
    : {};

  if (!existingGrade) {
    return {
      scores: defaultScores,
      rawScoreInput: null,
      feedback: '',
    };
  }

  if (!rubricDrivenMode) {
    return {
      scores: defaultScores,
      rawScoreInput: existingGrade.rawScore,
      feedback: existingGrade.feedback,
    };
  }

  const breakdownByExactCriterion = new Map(
    existingGrade.rubricBreakdown.map((item) => [item.criteria, item.points]),
  );
  const conventionalPoints = uniqueRubricValues(
    existingGrade.rubricBreakdown.map((row) => ({ label: row.criteria, value: row.points })),
    gradeCriteria,
  );
  const breakdownByLegacyCriterion = new Map<string, number>();
  // Single-task writing and speaking have historical aliases too.
  const legacyRows = ieltsGradingMode ? existingGrade.rubricBreakdown : [];
  // When an assignment retains just one task, use only that task's
  // historical scores. The other task may have very different marks.
  const taskPrefix = gradeCriteria === IELTS_WRITING_TASK_1_GRADE_CRITERIA
    ? /^task 1 - / : gradeCriteria === IELTS_WRITING_TASK_2_GRADE_CRITERIA ? /^task 2 - / : null;
  legacyRows.forEach((item) => {
    const name = normalizeLegacyGradeCriterion(item.criteria);
    const unscoped = taskPrefix ? name.replace(taskPrefix, '') : name;
    getLegacyGradeCriterionAliases(unscoped).forEach((alias) => {
      if (!breakdownByLegacyCriterion.has(alias)) {
        breakdownByLegacyCriterion.set(alias, item.points);
      }
    });
  });
  const scores = Object.fromEntries(
    gradeCriteria.flatMap((criterion) => {
      if (criterion.savedRowIndex !== undefined) {
        return [[criterion.key, existingGrade.rubricBreakdown[criterion.savedRowIndex].points]];
      }
      if (!ieltsGradingMode) {
        const points = conventionalPoints(criterion.label);
        return points === undefined ? [] : [[criterion.key, points]];
      }
      const criterionName = criterion.payloadCriterion ?? criterion.label;
      const persistedScore =
        breakdownByExactCriterion.get(criterionName) ??
        breakdownByExactCriterion.get(criterion.label) ??
        breakdownByLegacyCriterion.get(normalizeLegacyGradeCriterion(criterionName)) ??
        breakdownByLegacyCriterion.get(normalizeLegacyGradeCriterion(criterion.label)) ??
        // A four-row writing grade applies to both tasks. A task-scoped
        // grade must never supply a missing score from the other task.
        breakdownByLegacyCriterion.get(normalizeLegacyGradeCriterion(criterionName).replace(/^task [12] - /, ''));
      return persistedScore === undefined ? [] : [[criterion.key, persistedScore]];
    }),
  );

  return {
    scores,
    rawScoreInput: existingGrade.rawScore,
    feedback: existingGrade.feedback,
  };
};

const normalizeLegacyGradeCriterion = (criterion: string): string =>
  criterion
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/\s+/g, ' ')
    .trim();

const getLegacyGradeCriterionAliases = (normalizedCriterion: string): string[] => {
  if (['task achievement', 'task response', 'task achievement / task response'].includes(normalizedCriterion)) {
    return ['task achievement', 'task response'];
  }
  return [normalizedCriterion];
};

const averageCriterionScores = (
  gradeCriteria: GradeCriterion[],
  scores: Record<string, number>,
): number => {
  const total = gradeCriteria.reduce(
    (sum, criterion) => sum + (scores[criterion.key] ?? 0),
    0,
  );
  return total / gradeCriteria.length;
};

const roundIeltsBand = (score: number): number => Math.round(score * 2) / 2;

const getIeltsWritingGradeCriteria = (
  assignmentConfig?: Record<string, unknown> | null,
): GradeCriterion[] => {
  const config = asRecord(assignmentConfig);
  if (!config) {
    return IELTS_WRITING_GRADE_CRITERIA;
  }

  const hasTask1 = asRecord(config.task1) !== null;
  const hasTask2 = asRecord(config.task2) !== null;

  if (hasTask1 && !hasTask2) {
    return IELTS_WRITING_TASK_1_GRADE_CRITERIA;
  }
  if (hasTask2 && !hasTask1) {
    return IELTS_WRITING_TASK_2_GRADE_CRITERIA;
  }

  return IELTS_WRITING_GRADE_CRITERIA;
};

const isTaskScopedWritingCriteria = (gradeCriteria: GradeCriterion[]): boolean => {
  const names = new Set(
    gradeCriteria.map(criterion => criterion.payloadCriterion ?? criterion.label),
  );
  return IELTS_WRITING_GRADE_CRITERIA.every(criterion =>
    names.has(criterion.payloadCriterion ?? criterion.label),
  );
};
