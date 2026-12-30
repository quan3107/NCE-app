/**
 * scripts/deployment/rehearsalCoursework.ts — add a graded class and a
 * listening draft inside the approved rehearsal account transaction.
 */
import { randomUUID } from 'node:crypto'
import type { Client } from 'pg'

// Keep the draft unavailable to learners until the recording is attached.
export const listeningDraft = {
  version: 1,
  instructions: 'Listen to the announcement and enter the departure time.',
  sections: [
    {
      id: 'station',
      title: 'At the station',
      audioFileId: null,
      transcript: 'The next train to Oak Park leaves at quarter past nine.',
      questions: [
        {
          id: 'departure',
          type: 'short_answer',
          prompt: 'When does the next train to Oak Park leave? Use digits and a colon.',
          answer: '9:15',
          correctAnswer: '9:15',
        },
      ],
    },
  ],
}

export async function addCoursework(
  client: Client,
  teacher: string,
  student: string,
  peer: string,
) {
  const writing = randomUUID()
  const listening = randomUUID()
  // One learner belongs only to writing so access checks have a control.
  for (const [id, title] of [
    [writing, 'Practice writing'],
    [listening, 'Practice listening'],
  ]) {
    await client.query(
      `
      INSERT INTO public.courses (id, title, owner_teacher_id, "createdAt", "updatedAt")
      VALUES ($1, $2, $3, now() - interval '14 days', now())
    `,
      [id, title, teacher],
    )
    for (const member of id === writing ? [teacher, student, peer] : [teacher, student]) {
      await client.query(
        `
        INSERT INTO public.enrollments
          (id, course_id, user_id, role_in_course, "createdAt", "updatedAt")
        VALUES ($1, $2, $3, $4, now() - interval '14 days', now())
      `,
        [randomUUID(), id, member, member === teacher ? 'teacher' : 'student'],
      )
    }
  }

  const assignment = randomUUID()
  await client.query(
    `
    INSERT INTO public.assignments (id, course_id, title, type, assignment_config,
      description_md, "createdAt", "updatedAt", published_at, due_at)
    VALUES ($1, $2, 'Describe a journey', 'text', $3,
      'Write a sentence about a recent journey.', now() - interval '10 days',
      now() - interval '10 days', now() - interval '10 days', now() - interval '5 days')
  `,
    [assignment, writing, { version: 1, maxScore: 10 }],
  )

  for (const [learner, content, score] of [
    [student, 'I took the train to the coast last weekend.', 9],
    [peer, 'We walked to the lake.', 8],
  ] as const) {
    const submission = randomUUID()
    await client.query(
      `
      INSERT INTO public.submissions (id, assignment_id, student_id, status,
        submitted_at, payload, "createdAt", "updatedAt")
      VALUES ($1,$2,$3,'graded',now() - interval '6 days',$4,
        now() - interval '6 days', now() - interval '4 days')
    `,
      [submission, assignment, learner, { version: 1, content }],
    )
    await client.query(
      `
      INSERT INTO public.grades (id, submission_id, grader_id, raw_score,
        final_score, feedback_md, graded_at, "createdAt", "updatedAt")
      VALUES ($1,$2,$3,$4,$4,'Clear past tense. Add one more detail about the destination.',
        now() - interval '4 days',now() - interval '4 days',now() - interval '4 days')
    `,
      [randomUUID(), submission, teacher, score],
    )
  }
  await client.query(
    `
    INSERT INTO public.assignments (id, course_id, title, type, assignment_config, "updatedAt")
    VALUES ($1,$2,'Station announcement','listening',$3,now())
  `,
    [randomUUID(), listening, listeningDraft],
  )
  return listening
}
