/**
 * scripts/deployment/rehearsalLessons.ts — link two protected exercises to
 * the listening class using the repository's original synthetic recordings.
 */
import { createHash, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { Client } from 'pg'

const examples = [
  {
    title: 'Starting a conversation',
    text: 'Listen for the opening phrase in a polite conversation.',
    name: 'dialogue',
    digest: '26c720066bd8894028aea742fc82cc64d58899e24e4179e0dd1f41df683edffd',
    type: 'listening',
    prompt: 'Which phrase do you hear first?',
    choices: ['Excuse me', 'Good morning', 'Thank you'],
    answer: { choice: 'Excuse me' },
  },
  {
    title: 'Asking about a book',
    text: 'Listen for the question and write the complete sentence.',
    name: 'dictation',
    digest: '571b6f9b47e24b79f0ae2dc32f03837670ec7299ce8e932f1ce2df165756f153',
    type: 'dictation',
    prompt: 'Listen and type the sentence.',
    answer: { sentence: 'Is this your book?' },
  },
]

export async function addLessons(client: Client, course: string) {
  const book = randomUUID()
  const unit = randomUUID()
  await client.query(
    `
    INSERT INTO public.nce_books (id, code, title, level, status, published_at)
    VALUES ($1,'practice-audio','Practice dialogues','Beginner','published',now())
  `,
    [book],
  )
  await client.query(
    `
    INSERT INTO public.nce_units (id, book_id, unit_number, title, status, published_at)
    VALUES ($1,$2,1,'Everyday questions','published',now())
  `,
    [unit, book],
  )
  for (const [index, item] of examples.entries()) {
    const audioKey = `nce/rehearsal/${item.name}.ogg`
    const audio = readFileSync(`/srv/nce/audio/${audioKey}`)
    if (createHash('sha256').update(audio).digest('hex') !== item.digest) {
      throw new Error('Unexpected practice recording')
    }
    const lesson = randomUUID()
    const objective = randomUUID()
    await client.query(
      `
      INSERT INTO public.nce_lessons (id, course_id, unit_id, lesson_number, title,
        lesson_text, media_json, sort_order, status, published_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$4,'published',now())
    `,
      [
        lesson,
        course,
        unit,
        index + 1,
        item.title,
        item.text,
        { audio: [{ objectKey: audioKey, label: item.name }] },
      ],
    )
    await client.query(
      `
      INSERT INTO public.nce_objectives (id, lesson_id, code, title, category)
      VALUES ($1,$2,$3,$4,'listening')
    `,
      [objective, lesson, item.name, item.title],
    )
    await client.query(
      `
      INSERT INTO public.nce_exercises (lesson_id,objective_id,exercise_type,prompt,
        content,answer_key,scoring_config)
      VALUES ($1,$2,$3,$4,$5,$6,$7)
    `,
      [
        lesson,
        objective,
        item.type,
        item.prompt,
        { audioKey, choices: item.choices },
        item.answer,
        { maxScore: 1 },
      ],
    )
    await client.query(
      `
      INSERT INTO public.nce_course_lesson_assignments (course_id,lesson_id,sequence)
      VALUES ($1,$2,$3)
    `,
      [course, lesson, index + 1],
    )
  }
}
