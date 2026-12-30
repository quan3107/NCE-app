/**
 * tests/scripts/rehearsalCoursework.test.ts — verify the rehearsal listening
 * draft through the application contracts used by both sides of the class.
 */
import { randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { listeningDraft } from '../../scripts/deployment/rehearsalCoursework.js'
import { parseAssignmentConfigForType } from '../../src/modules/assignments/ielts.schema.js'
import { assignmentForStudent } from '../../src/modules/assignments/assignments.student-content.js'

it('leaves audio for the private upload and keeps answers out of learner reads', () => {
  const config = structuredClone(listeningDraft)
  expect(config.sections[0].audioFileId).toBeNull()
  expect(() => parseAssignmentConfigForType('listening', config)).not.toThrow()
  const audioFileId = randomUUID()
  const updated = { ...config, sections: [{ ...config.sections[0], audioFileId }] }
  const assignmentConfig = parseAssignmentConfigForType('listening', updated)
  const result = assignmentForStudent({ type: 'listening', assignmentConfig })
  expect(result.assignmentConfig).toMatchObject({
    sections: [
      { audioFileId, questions: [{ prompt: config.sections[0].questions[0].prompt }] },
    ],
  })
  for (const key of ['transcript', 'correctAnswer', 'answer']) {
    expect(JSON.stringify(result.assignmentConfig)).not.toContain('"' + key + '"')
  }
  expect(updated.sections[0].transcript.length).toBeGreaterThan(0)
})
