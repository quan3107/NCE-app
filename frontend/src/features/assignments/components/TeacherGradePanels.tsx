/**
 * Location: features/assignments/components/TeacherGradePanels.tsx
 * Purpose: Render teacher grading panels for submission, rubric, feedback, and summary.
 * Why: Keeps TeacherGradeFormPage focused on data lookup and submit behavior.
 */

import type { ReactNode } from 'react';
import { FileText, Send } from 'lucide-react';
import { Badge } from '@components/ui/badge';
import { Button } from '@components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@components/ui/card';
import { Input } from '@components/ui/input';
import { Label } from '@components/ui/label';
import { Textarea } from '@components/ui/textarea';
import { formatDate } from '@lib/utils';
import { isIeltsAssignmentType } from '@lib/ielts';
import type { Assignment, Submission } from '@domain';
import { FileDownloadButton } from '@features/files/FileDownloadButton';
import { IeltsSubmissionPayloadView } from './IeltsSubmissionPayloadView';
import type { GradeCriterion } from './teacherGrade.logic';

type TeacherGradePanelsProps = {
  reviewRequired: boolean;
  scoreError?: string | null;
  adjustments: number;
  adjustmentFields: { index: number; reason: string; value: string }[];
  onAdjustmentChange: (index: number, value: string) => void;
  assignment: Assignment;
  feedback: string;
  finalScore: number;
  gradeCriteria: GradeCriterion[];
  ieltsGradingMode: boolean;
  isPosting: boolean;
  hasExistingGrade?: boolean;
  onFeedbackChange: (feedback: string) => void;
  onPostGrade: () => void;
  onRawScoreChange: (score: string) => void;
  onScoreChange: (criterionKey: string, score: string) => void;
  rawScore: number;
  rawScoreInput: string;
  reviewPanel?: ReactNode;
  rubricDrivenMode: boolean;
  rubricIds: string[];
  rubricIsLoading: boolean;
  scores: Record<string, string>;
  submission: Submission;
};

export function TeacherGradePanels({
  reviewRequired,
  scoreError,
  adjustmentFields,
  onAdjustmentChange,
  adjustments,
  assignment,
  feedback,
  finalScore,
  gradeCriteria,
  hasExistingGrade = false,
  ieltsGradingMode,
  isPosting,
  onFeedbackChange,
  onPostGrade,
  onRawScoreChange,
  onScoreChange,
  rawScore,
  rawScoreInput,
  reviewPanel,
  rubricDrivenMode,
  rubricIds,
  rubricIsLoading,
  scores,
  submission,
}: TeacherGradePanelsProps) {
  const finalPercentage =
    !ieltsGradingMode && assignment.maxScore > 0 && Number.isFinite(finalScore)
      ? `${((finalScore / assignment.maxScore) * 100).toFixed(0)}%` : 'N/A';

  return (
    <div className="p-4 sm:p-6 lg:p-8">
      <div className="max-w-5xl mx-auto grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <StudentSubmissionPanel assignment={assignment} submission={submission} />
          <RubricPanel
            scoreError={scoreError}
            assignment={assignment}
            gradeCriteria={gradeCriteria}
            ieltsGradingMode={ieltsGradingMode}
            onRawScoreChange={onRawScoreChange}
            onScoreChange={onScoreChange}
            rawScoreInput={rawScoreInput}
            rubricDrivenMode={rubricDrivenMode}
            rubricIds={rubricIds}
            rubricIsLoading={rubricIsLoading}
            scores={scores}
          />
          {adjustmentFields.map(({ index, reason, value }) => (
            <div key={index} className="space-y-2 rounded-lg border p-4">
              <Label htmlFor={`adjustment-${index}`}>Correct adjustment ({reason})</Label>
              <Input
                id={`adjustment-${index}`}
                type="number"
                step="0.01"
                value={value}
                aria-describedby={scoreError ? 'grade-score-error' : undefined}
                onInput={(event) => {
                  if (event.currentTarget.validity.badInput) onAdjustmentChange(index, '');
                }}
                onChange={(event) => onAdjustmentChange(index, event.target.value)}
              />
              <p className="text-sm text-muted-foreground">Use up to two decimal places. Enter 0 to remove the effect of this adjustment.</p>
            </div>
          ))}
          <FeedbackPanel feedback={feedback} onFeedbackChange={onFeedbackChange} reviewPanel={reviewPanel} />
        </div>

        <div className="space-y-6">
          <GradeSummaryPanel
            adjustments={adjustments}
            assignment={assignment}
            finalPercentage={finalPercentage}
            finalScore={finalScore}
            ieltsGradingMode={ieltsGradingMode}
            rawScore={rawScore}
          />
          <SubmissionInfoPanel submission={submission} />
          <Button className="w-full" size="lg" onClick={onPostGrade} disabled={isPosting || reviewRequired}>
            <Send className="mr-2 size-4" />
            {isPosting
              ? hasExistingGrade
                ? 'Updating...'
                : 'Posting...'
              : hasExistingGrade
                ? 'Update Grade'
                : 'Post Grade'}
          </Button>
        </div>
      </div>
    </div>
  );
}

function StudentSubmissionPanel({ assignment, submission }: { assignment: Assignment; submission: Submission }) {
  const hasIeltsPayload = isIeltsAssignmentType(assignment.type) && submission.rawPayload;
  const hasLegacyContent = Boolean(submission.content);
  const hasLink = Boolean(submission.link);
  const hasFiles = Boolean(submission.files?.length);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Student Submission</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {hasIeltsPayload && <IeltsSubmissionPayloadView assignment={assignment} payload={submission.rawPayload} />}
        {submission.content && (
          <div className="p-4 bg-muted/50 rounded-lg">
            <p className="text-sm whitespace-pre-wrap">{submission.content}</p>
          </div>
        )}
        {submission.link && (
          <div className="rounded-lg bg-muted/50 p-4">
            <a
              className="break-all text-sm text-primary underline underline-offset-4"
              href={submission.link}
              target="_blank"
              rel="noopener noreferrer"
            >
              {submission.link}
            </a>
          </div>
        )}
        {submission.files?.map((file) => (
          <div key={file.id} className="flex items-center gap-2 p-3 border rounded-lg">
            <FileText className="size-5 text-muted-foreground" />
            <span className="flex-1">{file.name}</span>
            <FileDownloadButton file={file} />
          </div>
        ))}
        {!hasIeltsPayload && !hasLegacyContent && !hasLink && !hasFiles && (
          <p className="text-sm text-muted-foreground">No displayable submission content.</p>
        )}
      </CardContent>
    </Card>
  );
}

function RubricPanel({
  scoreError,
  assignment,
  gradeCriteria,
  ieltsGradingMode,
  onRawScoreChange,
  onScoreChange,
  rawScoreInput,
  rubricDrivenMode,
  rubricIds,
  rubricIsLoading,
  scores,
}: Pick<
  TeacherGradePanelsProps,
  | 'scoreError'
  | 'assignment'
  | 'gradeCriteria'
  | 'ieltsGradingMode'
  | 'onRawScoreChange'
  | 'onScoreChange'
  | 'rawScoreInput'
  | 'rubricDrivenMode'
  | 'rubricIds'
  | 'rubricIsLoading'
  | 'scores'
>) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Rubric</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {scoreError && <p id="grade-score-error" role="alert" className="text-sm text-destructive">{scoreError}</p>}
        {rubricIsLoading && rubricIds.length > 0 ? (
          <p className="text-sm text-muted-foreground">Loading rubric criteria...</p>
        ) : rubricDrivenMode && (
          gradeCriteria.map((criterion) => (
            <div key={criterion.key} className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor={`grade-${criterion.key}`}>{criterion.label}</Label>
                <span className="text-sm text-muted-foreground">
                  {ieltsGradingMode ? 'Band' : `/ ${criterion.max}`}
                </span>
              </div>
              <Input
                id={`grade-${criterion.key}`}
                aria-invalid={Boolean(scoreError)}
                aria-describedby={scoreError ? 'grade-score-error' : undefined}
                type="number"
                min="0"
                max={criterion.max}
                step={criterion.step ?? 0.01}
                value={scores[criterion.key] ?? ''}
                onInput={(event) => {
                  if (event.currentTarget.validity.badInput) onScoreChange(criterion.key, '');
                }}
                onChange={(event) => onScoreChange(criterion.key, event.currentTarget.value)}
              />
              {ieltsGradingMode && (
                <p className="text-xs text-muted-foreground">Use IELTS bands from 0 to 9 in 0.5 increments.</p>
              )}
            </div>
          ))
        )}
        {(!rubricDrivenMode || gradeCriteria[0]?.savedRowIndex !== undefined) && (
          <FreeformGradePanel
            repairingRows={rubricDrivenMode}
            scoreError={scoreError}
            assignment={assignment}
            onRawScoreChange={onRawScoreChange}
            rawScoreInput={rawScoreInput}
            rubricIds={rubricIds}
          />
        )}
      </CardContent>
    </Card>
  );
}

function FreeformGradePanel({
  repairingRows,
  scoreError,
  assignment,
  onRawScoreChange,
  rawScoreInput,
  rubricIds,
}: Pick<TeacherGradePanelsProps, 'scoreError' | 'assignment' | 'onRawScoreChange' | 'rawScoreInput' | 'rubricIds'> & { repairingRows: boolean }) {
  const fallbackMessage =
    rubricIds.length === 0
      ? 'No rubric is linked to this assignment. Freeform grading is enabled.'
      : rubricIds.length > 1
        ? 'This assignment uses multiple rubric references. Freeform grading is enabled.'
        : 'Linked rubric could not be loaded. Freeform grading is enabled.';

  return (
    <div className="space-y-4 rounded-lg border p-4">
      <p className="text-sm text-muted-foreground">
        {repairingRows
          ? 'Correcting saved rubric points keeps the posted grade. Edit the raw score separately to change it.'
          : fallbackMessage}
      </p>
      <div className="space-y-2">
        <Label htmlFor="grade-raw-score">Raw Score</Label>
        <Input
          id="grade-raw-score"
          aria-invalid={Boolean(scoreError)}
          aria-describedby={scoreError ? 'grade-score-error' : undefined}
          type="number"
          min="0"
          max={assignment.maxScore}
          step="0.01"
          value={rawScoreInput}
          // Native input fires for incomplete numbers even when the
          // exposed value stays empty and React skips onChange.
          onInput={(event) => {
            if (event.currentTarget.validity.badInput) onRawScoreChange('');
          }}
          onChange={(event) => onRawScoreChange(event.currentTarget.value)}
        />
        <p className="text-xs text-muted-foreground">Max assignment score: {assignment.maxScore}</p>
      </div>
    </div>
  );
}

function FeedbackPanel({
  feedback,
  onFeedbackChange,
  reviewPanel,
}: Pick<TeacherGradePanelsProps, 'feedback' | 'onFeedbackChange' | 'reviewPanel'>) {
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Feedback</CardTitle>
        </CardHeader>
        <CardContent>
          <Textarea
            aria-label="Teacher feedback"
            rows={8}
            placeholder="Provide detailed feedback to the student..."
            value={feedback}
            onChange={(event) => onFeedbackChange(event.target.value)}
          />
        </CardContent>
      </Card>
      {reviewPanel}
    </div>
  );
}

function GradeSummaryPanel({
  adjustments,
  assignment,
  finalPercentage,
  finalScore,
  ieltsGradingMode,
  rawScore,
}: Pick<TeacherGradePanelsProps, 'adjustments' | 'assignment' | 'finalScore' | 'ieltsGradingMode' | 'rawScore'> & {
  finalPercentage: string;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Grade Summary</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex justify-between">
          <span className="text-muted-foreground">{ieltsGradingMode ? 'Average Band' : 'Raw Score'}</span>
          <span className="font-medium">{Number.isFinite(rawScore) ? rawScore : '—'}</span>
        </div>
        {Number.isFinite(adjustments) && adjustments !== 0 && (
          <div className="flex justify-between">
            <span className="text-muted-foreground">Adjustments</span>
            <span className="font-medium text-red-600">{adjustments}</span>
          </div>
        )}
        <div className="pt-4 border-t flex justify-between items-center">
          <span className="font-medium">Final Score</span>
          <span className="text-3xl font-medium">
            {!Number.isFinite(finalScore) ? '—' : ieltsGradingMode ? `Band ${finalScore}` : `${finalScore}/${assignment.maxScore}`}
          </span>
        </div>
        {!ieltsGradingMode && (
          <div className="text-center">
            <div className="text-2xl font-medium text-muted-foreground">{finalPercentage}</div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function SubmissionInfoPanel({ submission }: { submission: Submission }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Submission Info</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        <div className="flex justify-between">
          <span className="text-muted-foreground">Student</span>
          <span className="font-medium">{submission.studentName}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">Submitted</span>
          <span className="font-medium">{formatDate(new Date(submission.submittedAt!))}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">Status</span>
          <Badge variant={submission.status === 'late' ? 'destructive' : 'secondary'} className="capitalize">
            {submission.status}
          </Badge>
        </div>
      </CardContent>
    </Card>
  );
}

export function StatusCard({
  retry,
  destructive = false,
  message,
  title,
}: {
  retry?: { label: string; run: () => void };
  destructive?: boolean;
  message: string;
  title?: string;
}) {
  return (
    <div className="p-4 sm:p-6 lg:p-8">
      <Card>
        <CardContent className="py-12 text-center">
          {title && (
            <p className={destructive ? 'text-destructive font-medium' : 'font-medium'}>{title}</p>
          )}
          <p className="text-sm text-muted-foreground mt-2">{message}</p>
          {retry && (
            <Button className="mt-4" variant="outline" onClick={() => retry.run()}>
              {retry.label}
            </Button>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
