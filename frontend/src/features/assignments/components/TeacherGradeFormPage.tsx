/**
 * Location: features/assignments/components/TeacherGradeFormPage.tsx
 * Purpose: Render the Teacher Grade Form Page component for the Assignments domain.
 * Why: Keeps data lookup and grade submission flow near the route while panels live separately.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutationLifetime } from '@lib/useMutationLifetime';
import { PageHeader } from '@components/common/PageHeader';
import { Button } from '@components/ui/button';
import { useRouter } from '@lib/router';
import { isIeltsAssignmentType } from '@lib/ielts';
import { toast } from 'sonner@2.0.3';
import { markSubmissionAsGraded } from '@features/assignments/api';
import { useStaffSubmission } from '../staff-api';
import {
  useApproveWritingFeedbackMutation,
  useFinalizeWritingFeedbackMutation,
} from '@features/ai-feedback/api';
import { getWritingFeedbackPendingDecisionFeedbackError } from '@features/ai-feedback/ui.logic';
import { useGradesQuery, useUpsertGradeMutation } from '@features/grades/api';
import { useCourseRubricsQuery } from '@features/rubrics/api';
import { useAuthStore } from '@store/authStore';
import { AiFeedbackReviewPanel, type AiFeedbackPendingDecision, type WritingDraftEdit } from './AiFeedbackReviewPanel';
import { StatusCard, TeacherGradePanels } from './TeacherGradePanels';
import {
  addPoints,
  adjustmentCorrection,
  calculateRawScore,
  getAssignmentRubricIds,
  getExistingGradeFormState,
  getIeltsManualGradeCriteria,
  isValidIeltsBandScore,
  parsePointInput,
  pointError,
  conventionalCriteria,
  toGradeCriteria,
  uniqueRubricValues,
} from './teacherGrade.logic';

export function TeacherGradeFormPage({ submissionId }: { submissionId: string }) {
  const captureLifetime = useMutationLifetime();
  const pending = useRef(false);
  const { currentUser } = useAuthStore();
  const { navigate } = useRouter();
  const [scoreInputs, setScoreInputs] = useState<Record<string, string>>({});
  const [rawScoreInput, setRawScoreInput] = useState('');
  const [adjustmentDraft, setAdjustmentDraft] = useState<{ source: string; edits: Record<number, string> } | null>(null);
  const [scoreDraft, setScoreDraft] = useState<{
    key: string;
    criteria: ReturnType<typeof toGradeCriteria>;
    rawEdited?: boolean;
  } | null>(null);
  const [feedback, setFeedback] = useState('');
  const [scoreError, setScoreError] = useState<string | null>(null);
  const [pendingAiDecision, setPendingAiDecision] = useState<AiFeedbackPendingDecision | null>(null);
  const [refreshingDecision, setRefreshingDecision] = useState(false);
  const editorState = useState<WritingDraftEdit | null>(null);
  const draftSubmissionId = useRef<string | null>(null);
  const [reviewedGradeKey, setReviewedGradeKey] = useState<string>();
  const savedFeedback = useRef('');
  const [appliedGradeStateKey, setAppliedGradeStateKey] = useState<string | null>(null);
  // Freeze the reviewed version with the form; background refetches must not bless old feedback.
  const [reviewedGradeUpdatedAt, setReviewedGradeUpdatedAt] = useState<string>();
  const [reviewedSubmissionVersion, setReviewedSubmissionVersion] = useState<number | null>(null);
  const { submission, assignment, isLoading, isFetching, error, refetch } = useStaffSubmission(submissionId);
  const upsertGradeMutation = useUpsertGradeMutation();
  function onConflictRefresh(active: boolean) {
    if (active) setReviewedGradeKey(undefined);
    setRefreshingDecision(active);
  }
  const approveAiFeedbackMutation = useApproveWritingFeedbackMutation(submissionId, onConflictRefresh);
  const finalizeAiFeedbackMutation = useFinalizeWritingFeedbackMutation(submissionId, onConflictRefresh);

  const gradeSubmissions = useMemo(() => (submission ? [submission] : []), [submission]);
  const gradeAssignments = useMemo(() => (assignment ? [assignment] : []), [assignment]);
  const gradesQuery = useGradesQuery(gradeSubmissions, gradeAssignments);
  const existingGrade = useMemo(
    () => (gradesQuery.data ?? []).find((grade) => grade.submissionId === submissionId) ?? null,
    [gradesQuery.data, submissionId],
  );
  const gradeQueryIsSettling =
    gradesQuery.isLoading || (gradesQuery.isFetching && !gradesQuery.isFetchedAfterMount);
  const rubricsQuery = useCourseRubricsQuery(assignment?.courseId ?? '');
  const rubricIds = useMemo(
    () => getAssignmentRubricIds(assignment?.assignmentConfig ?? null),
    [assignment?.assignmentConfig],
  );
  const waitingForRubric = rubricIds.length > 0 && (
    rubricsQuery.isLoading || (rubricsQuery.isFetching && !rubricsQuery.isFetchedAfterMount)
  );
  const selectedRubric = useMemo(() => {
    if (rubricIds.length !== 1) {
      return null;
    }
    return (rubricsQuery.data ?? []).find((rubric) => rubric.id === rubricIds[0]) ?? null;
  }, [rubricsQuery.data, rubricIds]);
  const ieltsGradeCriteria = useMemo(
    () => getIeltsManualGradeCriteria(assignment?.type, assignment?.assignmentConfig ?? null),
    [assignment?.assignmentConfig, assignment?.type],
  );
  const ieltsGradingMode = ieltsGradeCriteria.length > 0;
  const gradeKey = `${submissionId}:${assignment?.id}:${existingGrade?.id ?? 'empty'}`;
  const scoresEdited = scoreDraft?.key === gradeKey;
  const keepRepair = scoresEdited && scoreDraft.criteria[0]?.savedRowIndex !== undefined;
  const loadedCriteria = useMemo(() => {
    if (ieltsGradingMode) return ieltsGradeCriteria;
    const linked = toGradeCriteria(selectedRubric?.criteria ?? []);
    if (!assignment || isIeltsAssignmentType(assignment.type)) return linked;
    return conventionalCriteria(existingGrade, assignment.maxScore, linked, keepRepair);
  }, [assignment, existingGrade, ieltsGradeCriteria, ieltsGradingMode, selectedRubric, keepRepair]);
  const gradeCriteria = scoresEdited ? scoreDraft.criteria : loadedCriteria;
  const rubricDrivenMode = gradeCriteria.length > 0;
  // A retry must not turn an in-progress historical repair into a live rubric rescore.
  const repairingRows = gradeCriteria[0]?.savedRowIndex !== undefined;
  const rubricChanged = scoresEdited && JSON.stringify(gradeCriteria) !== JSON.stringify(loadedCriteria);

  function reviewCurrentRubric() {
    // Transfer matching draft values only. New criteria require an explicit score.
    const prior = uniqueRubricValues(
      gradeCriteria.map((item) => ({ label: item.label, value: scoreInputs[item.key] })),
      loadedCriteria,
    );
    setScoreInputs(Object.fromEntries(loadedCriteria.map((item) => {
      if (repairingRows && item.savedRowIndex !== undefined) return [item.key, scoreInputs[item.key] ?? ''];
      const saved = item.savedRowIndex === undefined ? undefined : existingGrade?.rubricBreakdown[item.savedRowIndex]?.points;
      return [item.key, prior(item.label) ?? (Number.isFinite(saved) ? String(saved) : '')];
    })));
    if (!loadedCriteria.length) setRawScoreInput('');
    setScoreDraft({ key: gradeKey, criteria: loadedCriteria, rawEdited: scoreDraft?.rawEdited });
    setScoreError(null);
  }
  const gradeCriteriaKey = JSON.stringify(gradeCriteria);

  useEffect(() => {
    if (!submission || !assignment) {
      return;
    }
    if (gradeQueryIsSettling || gradesQuery.error || waitingForRubric) {
      return;
    }

    const nextGradeStateKey = `${gradeKey}:${gradeCriteriaKey}:${rubricDrivenMode}`;

    if (scoresEdited || nextGradeStateKey === appliedGradeStateKey) {
      return;
    }

    const nextFormState = getExistingGradeFormState(
      existingGrade,
      gradeCriteria,
      rubricDrivenMode,
      ieltsGradingMode,
    );
    // Leave new conventional criteria unanswered until the teacher enters
    // points. A deliberate zero is different from an empty number field.
    const initialScores = !existingGrade && !ieltsGradingMode ? {} : nextFormState.scores;
    setScoreInputs(Object.fromEntries(
      Object.entries(initialScores).map(([key, value]) => [key, Number.isFinite(value) ? String(value) : '']),
    ));
    setRawScoreInput(nextFormState.rawScoreInput?.toString() ?? '');
    // A rubric retry may rebuild the score inputs. Keep the teacher's
    // other edits and the submission version they actually reviewed.
    if (draftSubmissionId.current !== submissionId) {
      draftSubmissionId.current = submissionId;
      setReviewedGradeKey(gradeKey);
      setAdjustmentDraft(null);
      savedFeedback.current = nextFormState.feedback;
      setFeedback(nextFormState.feedback);
      setReviewedSubmissionVersion(submission.version);
      setReviewedGradeUpdatedAt(existingGrade?.updatedAt);
    }
    setScoreDraft(null);
    setScoreError(null);
    setAppliedGradeStateKey(nextGradeStateKey);
  }, [
    appliedGradeStateKey,
    assignment,
    existingGrade,
    gradeQueryIsSettling,
    waitingForRubric,
    gradeCriteria,
    gradeCriteriaKey,
    gradeKey,
    scoresEdited,
    gradesQuery.error,
    ieltsGradingMode,
    rubricDrivenMode,
    submission,
    submissionId,
  ]);

  useEffect(() => setPendingAiDecision(null), [submissionId]);

  if (isLoading) return <StatusCard message="Loading submission..." />;

  if (error) {
    return <StatusCard title="Unable to load the submission." message={error.message} destructive
      retry={{ label: 'Retry submission', run: refetch }} />;
  }

  if (gradeQueryIsSettling || waitingForRubric) {
    return <StatusCard message="Loading grade..." />;
  }

  if (gradesQuery.error) {
    return <StatusCard title="Unable to load the grade." message={gradesQuery.error.message} destructive
      retry={{ label: 'Retry grade', run: gradesQuery.refetch }} />;
  }

  if (!submission || !assignment) {
    return (
      <div>
        <PageHeader title="Submission not found" actions={
          <Button variant="outline" onClick={() => navigate('/teacher/submissions')}>Back to Submissions</Button>
        } />
        <StatusCard message="This submission or its assignment is no longer available." />
      </div>
    );
  }

  const conventional = !isIeltsAssignmentType(assignment.type);
  function parseScore(value: string) {
    if (value === '') return Number.NaN;
    return conventional ? parsePointInput(value) : Number(value);
  }
  const scores = Object.fromEntries(
    Object.entries(scoreInputs).map(([key, value]) => [key, parseScore(value)]),
  );
  const calculated = calculateRawScore(
    rubricDrivenMode,
    gradeCriteria,
    scores,
    parseScore(rawScoreInput),
    ieltsGradingMode ? 'ieltsBand' : 'sum',
  );
  const draftRaw = repairingRows ? parseScore(rawScoreInput) : calculated;
  const keepScores = existingGrade && !existingGrade.provisionalOnly &&
    (!scoresEdited || (repairingRows && !scoreDraft.rawEdited));
  const rawScore = keepScores ? existingGrade.rawScore ?? Number.NaN : draftRaw;
  const adjustmentSource = JSON.stringify([gradeKey, existingGrade?.rawScore, existingGrade?.adjustmentRows]);
  const newerGrade = existingGrade?.updatedAt && reviewedGradeUpdatedAt &&
    Date.parse(existingGrade.updatedAt) > Date.parse(reviewedGradeUpdatedAt);
  const replaced = reviewedSubmissionVersion !== null && submission.version !== reviewedSubmissionVersion;
  const gradeChanged = reviewedGradeKey !== gradeKey || newerGrade || replaced;
  const adjustmentsChanged = Boolean(gradeChanged || (adjustmentDraft && adjustmentDraft.source !== adjustmentSource));
  function reviewCurrentGrade() {
    if (!submission) return;
    if (replaced) setPendingAiDecision(null);
    setReviewedSubmissionVersion(submission.version);
    setReviewedGradeKey(gradeKey);
    setAdjustmentDraft(null);
    setScoreDraft(null);
    setAppliedGradeStateKey(null);
    setReviewedGradeUpdatedAt(existingGrade?.updatedAt);
    if (feedback === savedFeedback.current) setFeedback(existingGrade?.feedback ?? '');
    savedFeedback.current = existingGrade?.feedback ?? '';
  }
  const adjustmentEdits = adjustmentsChanged ? {} : adjustmentDraft?.edits ?? {};
  const correction = adjustmentCorrection(
    conventional ? existingGrade : null, assignment.maxScore, adjustmentEdits, draftRaw, rawScore,
  );
  const adjustments = ieltsGradingMode ? 0 : conventional ? correction.total : existingGrade?.adjustments ?? 0;
  // A feedback edit must not invent missing scores or recalculate an
  // existing final score from a partial or historical rubric.
  const keepFinal = keepScores && !correction.replacement;
  const finalScore = conventional ? addPoints(rawScore, adjustments) : rawScore + adjustments;
  const pointsError = conventional
    ? pointError(rawScore, finalScore, assignment.maxScore, keepScores ? [] : gradeCriteria, scores)
    : null;

  // Until a score is edited the summary should match the student's grade,
  // even when the rubric contains points but no score has been published.
  let previewRaw = pointsError ? Number.NaN : rawScore;
  let previewFinal = pointsError ? Number.NaN : finalScore;
  if (keepFinal) {
    previewRaw = existingGrade.rawScore ?? Number.NaN;
    previewFinal = existingGrade.scoreDisplay?.kind === 'unavailable'
      ? Number.NaN : existingGrade.scoreDisplay?.value ?? existingGrade.finalScore;
  }

  const isPosting = upsertGradeMutation.isPending || approveAiFeedbackMutation.isPending || finalizeAiFeedbackMutation.isPending;
  const decisionOnly = Boolean(pendingAiDecision && (pendingAiDecision.posted || existingGrade));
  const handleSubmit = async () => {
    if (pending.current || decisionOnly || rubricChanged || adjustmentsChanged) return;
    setScoreError(null);
    if (gradeQueryIsSettling) {
      toast.error('Wait for the existing grade to finish loading before submitting.');
      return;
    }
    if (gradesQuery.error) {
      toast.error('Unable to submit while the existing grade could not be loaded.');
      return;
    }
    if (!currentUser.id) {
      toast.error('Unable to grade without a teacher account.');
      return;
    }
    if (reviewedSubmissionVersion === null) return;
    if (repairingRows && pointError(calculated, calculated, assignment.maxScore, gradeCriteria, scores)) {
      setScoreError(`Correct the saved rubric scores. The maximum is ${assignment.maxScore}.`);
      return;
    }
    if (!keepFinal && !rubricDrivenMode && (!rawScoreInput || rawScore < 0)) {
      setScoreError('Raw score must be a valid non-negative number.');
      return;
    }
    if (!keepFinal && correction.invalid) {
      setScoreError('Correct the adjustment using at most two decimal places.');
      return;
    }
    if (keepScores && conventional) {
      if (!keepFinal && existingGrade.rawScore === null) {
        setScoreError('Enter a score before correcting adjustments.');
        return;
      }
      // Omitted points stay absent in the request. Only check saved values.
      const retainedError = pointError(
        existingGrade.rawScore ?? 0, keepFinal ? existingGrade.finalScore : finalScore,
        assignment.maxScore, [], {},
      );
      if (retainedError) {
        setScoreError(retainedError);
        return;
      }
    } else if (pointsError) {
      setScoreError(pointsError);
      return;
    }
    if (
      !keepFinal && ieltsGradingMode &&
      !gradeCriteria.every((criterion) => isValidIeltsBandScore(scores[criterion.key]))
    ) {
      setScoreError('IELTS criteria must use bands from 0 to 9 in 0.5 increments.');
      return;
    }

    const rubricBreakdown = rubricDrivenMode
      ? gradeCriteria.map((criterion) => ({
          criterion: criterion.payloadCriterion ?? criterion.label,
          points: scores[criterion.key],
        }))
      : undefined;
    // Omit untouched adjustments so their original reasons stay in storage.

    const feedbackForGrade = feedback.trim();
    const feedbackMdForGrade = existingGrade ? feedbackForGrade : feedbackForGrade || undefined;
    const pendingDecisionError =
      getWritingFeedbackPendingDecisionFeedbackError(pendingAiDecision, feedbackForGrade);
    if (pendingDecisionError) {
      toast.error(pendingDecisionError);
      return;
    }

    pending.current = true;
    const isCurrent = captureLifetime();
    try {
      const saved = await upsertGradeMutation.mutateAsync({
        submissionId,
        payload: {
          expectedSubmissionVersion: reviewedSubmissionVersion,
          expectedGradeUpdatedAt: reviewedGradeUpdatedAt,
          ...((!keepScores || repairingRows) && { rubricBreakdown }),
          ...(!keepScores && { rawScore }),
          ...(!keepFinal && { finalScore }),
          band: ieltsGradingMode && !keepFinal ? finalScore : undefined,
          ...(correction.replacement && { adjustments: correction.replacement }),
          feedbackMd: feedbackMdForGrade,
        },
      });
      if (!isCurrent()) return;
      markSubmissionAsGraded(submissionId);

      if (pendingAiDecision) {
        // From now on retry only the decision. Another grade write would republish it.
        setPendingAiDecision({ ...pendingAiDecision, posted: true });
        setReviewedGradeKey(`${submissionId}:${assignment.id}:${saved.id}`);
        setReviewedGradeUpdatedAt(saved.updatedAt);
        savedFeedback.current = feedbackForGrade;
        setFeedback((current) => current === feedback ? feedbackForGrade : current);
        try {
          const decisionPayload = {
            draftId: pendingAiDecision.draftId,
            payload: { feedbackMd: feedbackForGrade, expectedGradeUpdatedAt: saved.updatedAt },
          };
          if (pendingAiDecision.action === 'approve') {
            await approveAiFeedbackMutation.mutateAsync(decisionPayload);
          } else {
            await finalizeAiFeedbackMutation.mutateAsync(decisionPayload);
          }
          if (!isCurrent()) return;
          setPendingAiDecision(null);
          toast.success('Grade posted and AI feedback decision recorded.');
        } catch (aiDecisionError) {
          if (!isCurrent()) return;
          toast.error(
            aiDecisionError instanceof Error
              ? `Grade posted, but AI feedback decision failed: ${aiDecisionError.message}`
              : 'Grade posted, but AI feedback decision failed.',
          );
          return;
        }
      } else {
        toast.success(
          existingGrade ? 'Grade updated successfully!' : 'Grade posted successfully!',
        );
      }
      navigate('/teacher/submissions');
    } catch (errorValue) {
      if (!isCurrent()) return;
      toast.error(errorValue instanceof Error ? errorValue.message : 'Unable to post grade.');
    } finally {
      pending.current = false;
    }
  };

  return (
    <div>
      <PageHeader
        title="Grade Submission"
        description={`${assignment.title} - ${submission.studentName}`}
        showBack
      />
      {rubricChanged && (
        <div role="alert" className="mx-auto max-w-5xl space-y-2 p-4">
          <p>The rubric changed. Review the current rubric before posting. Only scores with matching labels will carry over.</p>
          <Button variant="outline" onClick={reviewCurrentRubric}>Review current rubric</Button>
        </div>
      )}
      {adjustmentsChanged && (
        <div role="alert" className="mx-auto max-w-5xl space-y-2 p-4">
          <p>{replaced ? 'The student replaced this work. Review the new submission.' : 'The grade changed.'} Loading the current grade replaces your draft scores and adjustments. Your feedback edits will stay.</p>
          <p className="whitespace-pre-wrap">Saved feedback: {existingGrade?.feedback || 'None'}</p>
          <Button variant="outline" disabled={refreshingDecision || isFetching || gradesQuery.isFetching || isPosting} onClick={reviewCurrentGrade}>
            {replaced ? 'Review replacement submission' : 'Review current grade'}
          </Button>
        </div>
      )}
      <TeacherGradePanels
        reviewRequired={rubricChanged || adjustmentsChanged || decisionOnly}
        scoreError={scoreError}
        adjustments={adjustments}
        adjustmentFields={adjustmentsChanged ? [] : correction.fields}
        onAdjustmentChange={(index, value) => {
          setAdjustmentDraft({ source: adjustmentSource, edits: { ...adjustmentEdits, [index]: value } });
          setScoreError(null);
        }}
        assignment={assignment}
        feedback={feedback}
        finalScore={previewFinal}
        gradeCriteria={gradeCriteria}
        hasExistingGrade={Boolean(existingGrade)}
        ieltsGradingMode={ieltsGradingMode}
        isPosting={isPosting}
        onFeedbackChange={setFeedback}
        onPostGrade={handleSubmit}
        onRawScoreChange={(value) => {
          setScoreDraft({ key: gradeKey, criteria: gradeCriteria, rawEdited: true });
          setScoreError(null);
          setRawScoreInput(value);
        }}
        onScoreChange={(criterionKey, score) => {
          setScoreDraft({ key: gradeKey, criteria: gradeCriteria, rawEdited: scoresEdited && scoreDraft.rawEdited });
          setScoreError(null);
          setScoreInputs((current) => ({ ...current, [criterionKey]: score }));
        }}
        rawScore={previewRaw}
        rawScoreInput={rawScoreInput}
        reviewPanel={!replaced && (
          <AiFeedbackReviewPanel
            editorState={editorState}
            submissionVersion={submission.version}
            onConflictRefresh={onConflictRefresh}
            decisionBlocked={isPosting || adjustmentsChanged || gradesQuery.isFetching}
            expectedGradeUpdatedAt={reviewedGradeUpdatedAt}
            onGradeSaved={(revision, committedFeedback) => {
              // Do not mistake submitted whitespace for a local edit on later review.
              if (pendingAiDecision) setFeedback((current) => current === feedback ? committedFeedback : current);
              savedFeedback.current = committedFeedback;
              setReviewedGradeUpdatedAt(revision);
            }}
            assignment={assignment}
            feedback={feedback}
            hasExistingGrade={Boolean(existingGrade)}
            onFeedbackChange={setFeedback}
            onPendingDecisionChange={setPendingAiDecision}
            pendingDecision={pendingAiDecision}
            submissionId={submissionId}
          />
        )}
        rubricDrivenMode={rubricDrivenMode}
        rubricIds={rubricIds}
        rubricIsLoading={rubricsQuery.isLoading}
        scores={scoreInputs}
        submission={submission}
      />
    </div>
  );
}
