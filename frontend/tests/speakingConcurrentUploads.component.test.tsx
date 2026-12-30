/**
 * Location: tests/speakingConcurrentUploads.component.test.tsx
 * Purpose: Exercise real uploader callbacks across concurrent speaking parts.
 * Why: Deferred completions must preserve sibling recordings and duration edits.
 */
import React, { useState } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { StudentIeltsSpeakingAttempt } from '../src/features/assignments/components/ielts/student/StudentIeltsSpeakingAttempt';
import {
  buildStudentIeltsPayload,
  createInitialStudentIeltsAttempt,
} from '../src/features/assignments/components/ielts/student/studentIeltsAttempt.logic';
import { createStudentIeltsAttemptFromPayload } from '../src/features/assignments/components/ielts/student/studentIeltsAttemptHydration';
import type { IeltsSpeakingConfig } from '../src/lib/ielts';

const mocks = vi.hoisted(() => ({ upload: vi.fn() }));
vi.mock('@features/files/configApi', () => ({ useFileUploadConfig: () => ({
  data: { limits: { maxFileSize: 1024, maxTotalSize: 4096, maxFilesPerUpload: 5 },
    accept: 'audio/*', typeLabel: 'Audio', allowedMimeTypes: new Set(['audio/wav']),
    allowedExtensions: new Set(['.wav']), allowedTypes: [] }, isLoading: false,
}) }));
vi.mock('@features/files/fileUpload', () => ({ isAllowedFile: () => ({ ok: true }), uploadFileWithProgress: mocks.upload }));
afterEach(cleanup);

test('concurrent speaking uploads survive a draft round trip and final serialization', async () => {
  const fileId = (index: number) => 'a1e8f7a0-ea72-4934-938f-d760546d000' + index;
  const finishes: ((file: unknown) => void)[] = [];
  mocks.upload.mockImplementation(() => new Promise(resolve => finishes.push(resolve)));
  const config = { part1: { questions: ['One?'] }, part2: { cueCard: { topic: 'Two', bulletPoints: [] } }, part3: { questions: ['Three?'] } } as IeltsSpeakingConfig;
  function Harness({ draft }: { draft?: unknown }) {
    const [attempt, setAttempt] = useState(() => draft
      ? createStudentIeltsAttemptFromPayload('speaking', draft)
      : createInitialStudentIeltsAttempt());
    return <><StudentIeltsSpeakingAttempt config={config} attempt={attempt} onChange={setAttempt} />
      <output data-testid="state">{JSON.stringify(attempt)}</output></>;
  }
  const { container, unmount } = render(<Harness />);
  const inputs = container.querySelectorAll('input[type="file"]');
  inputs.forEach((input, i) => fireEvent.change(input, { target: { files: [new File(['wav'], `part${i + 1}.wav`, { type: 'audio/wav' })] } }));
  fireEvent.change(screen.getAllByRole('spinbutton')[0], { target: { value: '17' } });
  await act(async () => {
    finishes.forEach((finish, i) => finish({ id: fileId(i + 1), name: `part${i + 1}.wav`, size: 3, mime: 'audio/wav' }));
  });
  const snapshot = () => JSON.parse(screen.getByTestId('state').textContent!);
  const recordings = snapshot().speakingRecordings;
  expect(Object.keys(recordings).sort()).toEqual(['part1', 'part2', 'part3']);
  expect(recordings.part1.durationSeconds).toBe(17);
  expect(recordings.part2.id).toBe(fileId(2));
  expect(recordings.part3.id).toBe(fileId(3));

  const draft = buildStudentIeltsPayload({
    type: 'speaking', config, attempt: 1, state: snapshot(),
  });
  const expected = [1, 2, 3].map(index => ({
    part: 'part' + index, fileId: fileId(index), durationSeconds: index === 1 ? 17 : 1,
  }));
  expect(draft.recordings).toEqual(expected);
  expect(draft.submittedAt).toBeUndefined();
  unmount();

  // Simulate the API metadata join, then hydrate a fresh component from JSON.
  const saved = JSON.stringify({
    ...draft,
    recordings: (draft.recordings as typeof expected).map(item => ({
      ...item, fileName: item.part + '.wav', size: 3, mime: 'audio/wav',
    })),
  });
  render(<Harness draft={JSON.parse(saved)} />);
  for (const item of expected) {
    expect(screen.getByText(item.part + '.wav')).toBeTruthy();
    expect(snapshot().speakingRecordings[item.part].file).toMatchObject({
      id: item.fileId, size: 3, mime: 'audio/wav',
    });
  }
  const submittedAt = new Date().toISOString();
  const submitted = buildStudentIeltsPayload({
    type: 'speaking', config, attempt: 1, state: snapshot(), submittedAt,
  });
  expect(submitted).toMatchObject({ attempt: 1, submittedAt, recordings: expected });
});
