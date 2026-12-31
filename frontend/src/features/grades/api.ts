/**
 * Location: features/grades/api.ts
 * Purpose: Provide grade data hooks backed by React Query and the live API.
 * Why: Consolidates grade access paths ahead of richer grade UX.
 */

import { useMemo } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';

import { ApiError, apiClient, type ApiClientOptions } from '@lib/apiClient';
import { useAuth } from '@lib/auth';
import type { Assignment, Grade, Submission } from '@domain';
import { queryClient } from '@lib/queryClient';
import { isIeltsAssignmentType } from '@lib/ielts';
import { STAFF_SUBMISSIONS_KEY } from '../assignments/staff-api';
import { adjustmentTotal, parsePointInput } from '../assignments/components/teacherGrade.points';

const GRADES_KEY = 'grades:list';

type ApiNumericValue = number | string;

type ApiGrade = {
  id: string;
  submissionId: string;
  graderId?: string | null;
  rubricBreakdown?: Array<{
    criterion: string;
    points: ApiNumericValue;
  }> | null;
  rawScore?: ApiNumericValue | null;
  adjustments?: Array<{ reason: string; delta: number }> | null;
  finalScore?: ApiNumericValue | null;
  band?: ApiNumericValue | null;
  feedback?: string | null;
  provisionalOnly?: boolean;
  feedbackLabel?: Grade['feedbackLabel'];
  studentAiFeedback?: Grade['studentAiFeedback'];
  gradedAt?: string | null;
  updatedAt?: string;
  graderName?: string | null;
};

export type ObjectiveExplanationStatus =
  | 'queued'
  | 'running'
  | 'completed'
  | 'review_required'
  | 'rejected'
  | 'failed';

export type ObjectiveExplanationResponse = {
  id: string;
  status: ObjectiveExplanationStatus;
  cached: boolean;
  pollingLocation?: string;
  explanation?: Record<string, unknown>;
  failureCode?: string;
  failureMessage?: string;
};

export type ObjectiveExplanationLookup = {
  submissionId: string;
  questionId: string;
};

export type RestoredObjectiveExplanation = ObjectiveExplanationLookup & {
  response: ObjectiveExplanationResponse;
};

const objectiveExplanationStatuses = new Set<ObjectiveExplanationStatus>([
  'queued',
  'running',
  'completed',
  'review_required',
  'rejected',
  'failed',
]);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const IELTS_BAND_MAX = 9;

const isIeltsBandAssignment = (assignment: Assignment | undefined): boolean =>
  assignment ? isIeltsAssignmentType(assignment.type) : false;

const isIeltsObjectiveAssignment = (
  assignment: Assignment | undefined,
): boolean =>
  assignment?.type === 'reading' || assignment?.type === 'listening';

const toFiniteNumber = (
  value: ApiNumericValue | null | undefined,
): number | undefined => {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : undefined;
  }

  if (typeof value === 'string' && value.trim() !== '') {
    const numericValue = Number(value);

    return Number.isFinite(numericValue) ? numericValue : undefined;
  }

  return undefined;
};

const toHalfBand = (value: number): number =>
  Math.round(Math.min(IELTS_BAND_MAX, Math.max(0, value)) * 2) / 2;

const resolveGradeBand = (
  grade: ApiGrade,
  assignment: Assignment | undefined,
): number | undefined => {
  if (!isIeltsBandAssignment(assignment)) {
    return toFiniteNumber(grade.band);
  }

  const persistedBand = toFiniteNumber(grade.band);
  const finalScore = toFiniteNumber(grade.finalScore);
  const candidate = isIeltsObjectiveAssignment(assignment)
    ? (persistedBand ?? finalScore)
    : (persistedBand ?? finalScore ?? toFiniteNumber(grade.rawScore));

  return typeof candidate === 'number' ? toHalfBand(candidate) : undefined;
};

const isActiveObjectiveExplanation = (
  explanation: ObjectiveExplanationResponse,
) => explanation.status === 'queued' || explanation.status === 'running';

const isObjectiveExplanationResponse = (
  value: unknown,
): value is ObjectiveExplanationResponse => {
  if (!isRecord(value)) {
    return false;
  }

  const explanation = value.explanation;

  return (
    typeof value.id === 'string' &&
    typeof value.status === 'string' &&
    objectiveExplanationStatuses.has(
      value.status as ObjectiveExplanationStatus,
    ) &&
    typeof value.cached === 'boolean' &&
    (value.pollingLocation === undefined ||
      typeof value.pollingLocation === 'string') &&
    (explanation === undefined || isRecord(explanation)) &&
    (value.failureCode === undefined ||
      typeof value.failureCode === 'string') &&
    (value.failureMessage === undefined ||
      typeof value.failureMessage === 'string')
  );
};

const getTerminalObjectiveExplanationFromConflict = (
  error: unknown,
): ObjectiveExplanationResponse | null => {
  if (
    error instanceof ApiError &&
    error.status === 409 &&
    isObjectiveExplanationResponse(error.details) &&
    !isActiveObjectiveExplanation(error.details)
  ) {
    return error.details;
  }

  return null;
};

type ObjectiveExplanationPollOptions = {
  intervalMs?: number;
  maxAttempts?: number;
  wait?: (intervalMs: number) => Promise<void>;
  fetcher?: (
    submissionId: string,
    questionId: string,
  ) => Promise<ObjectiveExplanationResponse>;
};

export class ObjectiveExplanationPollingTimeoutError extends Error {
  response: ObjectiveExplanationResponse;

  constructor(response: ObjectiveExplanationResponse) {
    super('Objective explanation is still running.');
    this.name = 'ObjectiveExplanationPollingTimeoutError';
    this.response = response;
  }
}

type UpsertGradeRequest = {
  expectedSubmissionVersion: number;
  expectedGradeUpdatedAt?: string;
  rubricBreakdown?: Array<{ criterion: string; points: number }>;
  rawScore?: number;
  adjustments?: Array<{ reason: string; delta: number }>;
  finalScore?: number;
  band?: number;
  feedbackMd?: string;
};

export const toGrade = (
  grade: ApiGrade,
  submission: Submission,
  assignmentMap: Map<string, Assignment>,
): Grade => {
  const assignment = assignmentMap.get(submission.assignmentId);
  const isIeltsBand = isIeltsBandAssignment(assignment);
  const resolvedBand = resolveGradeBand(grade, assignment);
  const maxScore = isIeltsBand ? IELTS_BAND_MAX : (assignment?.maxScore ?? 100);
  const rawScoreValue = toFiniteNumber(grade.rawScore);
  const rawScore = rawScoreValue ?? null;
  const finalScoreValue = toFiniteNumber(grade.finalScore);
  const finalScore =
    finalScoreValue ??
    (isIeltsBand ? (resolvedBand ?? 0) : (rawScoreValue ?? 0));
  const rubricBreakdown = (grade.rubricBreakdown ?? []).map((item) => {
    // Keep visible excess precision for review just like numeric rows.
    // Only recheck the original text when conversion could disguise an
    // invalid mark as valid hundredths (for example, 1e-400 becoming 0).
    let points = toFiniteNumber(item.points) ?? Number.NaN;
    if (!isIeltsBand && typeof item.points === 'string' && points === Number(points.toFixed(2))) {
      points = parsePointInput(item.points.trim());
    }

    return {
      criteria: item.criterion,
      points,
      // Conventional grade payloads carry earned points, not criterion maxima.
      maxPoints: isIeltsBand ? IELTS_BAND_MAX : 0,
      scale: isIeltsBand ? ('ielts_band' as const) : ('points' as const),
    };
  });
  // Sum ordinary deltas in hundredths, but keep any historical higher
  // precision visible to validation instead of rounding it away.
  const deltas = (grade.adjustments ?? []).map((item) => item.delta ?? 0);
  const net = adjustmentTotal(deltas);
  const adjustments = Number.isFinite(net)
    ? net
    : deltas.reduce((sum, delta) => sum + delta, 0);
  const scoreDisplay: Grade['scoreDisplay'] = isIeltsBand
    ? resolvedBand === undefined
      ? { kind: 'unavailable', label: 'Score unavailable' }
      : {
          kind: 'ielts_band',
          value: resolvedBand,
          max: IELTS_BAND_MAX,
        }
    : finalScoreValue === undefined && rawScoreValue === undefined
      ? { kind: 'unavailable', label: 'Score unavailable' }
      : { kind: 'points', value: finalScore, max: maxScore };

  return {
    id: grade.id,
    submissionId: grade.submissionId,
    assignmentId: submission.assignmentId,
    studentId: submission.studentId,
    rubricBreakdown,
    rawScore,
    adjustments,
    adjustmentRows: grade.adjustments ?? [],
    finalScore,
    band: resolvedBand,
    maxScore,
    scoreDisplay,
    feedback: grade.feedback ?? '',
    provisionalOnly: grade.provisionalOnly,
    feedbackLabel: grade.feedbackLabel ?? 'teacher feedback',
    studentAiFeedback: grade.studentAiFeedback,
    gradedAt: grade.gradedAt ? new Date(grade.gradedAt) : undefined,
    updatedAt: grade.updatedAt,
    gradedBy: grade.graderName ?? grade.graderId ?? undefined,
  };
};

const fetchGrades = async (
  submissions: Submission[],
): Promise<ApiGrade[]> => {
  if (submissions.length === 0) {
    return [];
  }

  // Keep individual grading reads unchanged; list views use bounded batches.
  if (submissions.length > 1) {
    const result: ApiGrade[] = [];
    for (let offset = 0; offset < submissions.length; offset += 100) {
      const page = await apiClient<{ items: ApiGrade[] }>('/submissions/grades', {
        auth: 'required', method: 'POST',
        body: { submissionIds: submissions.slice(offset, offset + 100).map(submission => submission.id) },
      });
      result.push(...page.items);
    }
    return result;
  }

  const results = await Promise.all(
    submissions.map(async (submission) => {
      try {
        const grade = await apiClient<ApiGrade>(
          `/api/v1/submissions/${submission.id}/grade`,
          { auth: 'required' },
        );
        return grade;
      } catch (error) {
        // Missing grades are expected for ungraded submissions; skip them instead of failing the query.
        if (error instanceof ApiError && error.status === 404) {
          return null;
        }
        throw error;
      }
    }),
  );

  return results.filter((value): value is ApiGrade => value !== null);
};

const upsertGrade = async (
  submissionId: string,
  payload: UpsertGradeRequest,
): Promise<ApiGrade> => {
  return apiClient<ApiGrade, UpsertGradeRequest>(
    `/api/v1/submissions/${submissionId}/grade`,
    {
      auth: 'required',
      method: 'PUT',
      body: payload,
    },
  );
};

const objectiveExplanationEndpoint = (
  submissionId: string,
  questionId: string,
) =>
  `/api/v1/submissions/${encodeURIComponent(submissionId)}/questions/${encodeURIComponent(questionId)}/ai-explanation`;

const readObjectiveExplanation = async (
  endpoint: string,
  options: ApiClientOptions = { auth: 'required' },
): Promise<ObjectiveExplanationResponse> => {
  try {
    return await apiClient<ObjectiveExplanationResponse>(endpoint, options);
  } catch (error) {
    const terminalResponse = getTerminalObjectiveExplanationFromConflict(error);

    if (terminalResponse) {
      return terminalResponse;
    }

    throw error;
  }
};

export const requestObjectiveExplanation = (
  submissionId: string,
  questionId: string,
): Promise<ObjectiveExplanationResponse> =>
  readObjectiveExplanation(
    objectiveExplanationEndpoint(submissionId, questionId),
    {
      auth: 'required',
      method: 'POST',
    },
  );

export const fetchObjectiveExplanation = (
  submissionId: string,
  questionId: string,
): Promise<ObjectiveExplanationResponse> =>
  readObjectiveExplanation(
    objectiveExplanationEndpoint(submissionId, questionId),
  );

const waitFor = (intervalMs: number) =>
  new Promise<void>((resolve) => {
    window.setTimeout(resolve, intervalMs);
  });

export async function pollObjectiveExplanationUntilSettled(
  submissionId: string,
  questionId: string,
  initial: ObjectiveExplanationResponse,
  options: ObjectiveExplanationPollOptions = {},
): Promise<ObjectiveExplanationResponse> {
  const intervalMs = options.intervalMs ?? 5000;
  const maxAttempts = options.maxAttempts ?? 24;
  const wait = options.wait ?? waitFor;
  const fetcher = options.fetcher ?? fetchObjectiveExplanation;
  let current = initial;

  for (
    let attempt = 0;
    attempt < maxAttempts && isActiveObjectiveExplanation(current);
    attempt += 1
  ) {
    await wait(intervalMs);
    current = await fetcher(submissionId, questionId);
  }

  if (isActiveObjectiveExplanation(current)) {
    throw new ObjectiveExplanationPollingTimeoutError(current);
  }

  return current;
}

export async function restoreObjectiveExplanations(
  targets: ObjectiveExplanationLookup[],
): Promise<RestoredObjectiveExplanation[]> {
  const results = await Promise.allSettled(
    targets.map(async ({ submissionId, questionId }) => {
      const initial = await fetchObjectiveExplanation(submissionId, questionId);
      const response = isActiveObjectiveExplanation(initial)
        ? await pollObjectiveExplanationUntilSettled(
            submissionId,
            questionId,
            initial,
          )
        : initial;

      return { submissionId, questionId, response };
    }),
  );

  return results.flatMap((result) =>
    result.status === 'fulfilled' ? [result.value] : [],
  );
}

export function useGradesQuery(
  submissions: Submission[],
  assignments: Assignment[],
) {
  const { currentUser } = useAuth();
  const assignmentMap = useMemo(
    () => new Map(assignments.map((assignment) => [assignment.id, assignment])),
    [assignments],
  );

  const submissionIds = useMemo(
    () => submissions.map((submission) => submission.id),
    [submissions],
  );
  const canViewGrades =
    currentUser.role === 'admin' ||
    currentUser.role === 'teacher' ||
    currentUser.role === 'student';

  return useQuery({
    queryKey: [GRADES_KEY, currentUser.id, currentUser.role, ...submissionIds],
    queryFn: () => fetchGrades(submissions),
    // Submissions can arrive before assignment types and score limits.
    // Cache only server results and map them with the current course data.
    select: (grades) => {
      const byId = new Map(submissions.map((submission) => [submission.id, submission]));
      return grades.flatMap((grade) => {
        const submission = byId.get(grade.submissionId);
        return submission ? [toGrade(grade, submission, assignmentMap)] : [];
      });
    },
    enabled: canViewGrades && submissionIds.length > 0,
  });
}

// Wait for the latest grade before allowing a retry. The form keeps its
// reviewed revision and feedback draft until the teacher reviews the change.
export function refreshGradesOnConflict(error: unknown) {
  if (error instanceof ApiError && error.status === 409) {
    // A replacement can also remove the active grade. Refresh both views
    // before allowing review of the newly submitted work.
    return Promise.all([
      queryClient.invalidateQueries({ queryKey: [GRADES_KEY] }),
      queryClient.invalidateQueries({ queryKey: [STAFF_SUBMISSIONS_KEY, 'detail'] }),
    ]);
  }
}

export function useUpsertGradeMutation() {
  return useMutation({
    mutationFn: ({
      submissionId,
      payload,
    }: {
      submissionId: string;
      payload: UpsertGradeRequest;
    }) => upsertGrade(submissionId, payload),
    onError: (error) => {
      // A lower assignment limit can invalidate previously valid saved rows.
      if (error instanceof ApiError && error.status === 400) {
        return queryClient.invalidateQueries({ queryKey: [STAFF_SUBMISSIONS_KEY, 'detail'] });
      }
      return refreshGradesOnConflict(error);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GRADES_KEY] });
    },
  });
}
