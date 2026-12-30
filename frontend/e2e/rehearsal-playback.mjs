/**
 * frontend/e2e/rehearsal-playback.mjs checks the original synthetic lesson
 * recordings in Chromium. Authorization and real streaming are separate gates.
 */
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromium } from '@playwright/test'

const assets = new URL('../../backend/src/prisma/seeds/assets/', import.meta.url)
const provenance = readFileSync(new URL('README.md', assets), 'utf8')

test(
  'both protected rehearsal fixtures decode and play to completion',
  { timeout: 30000 },
  async (t) => {
    const browser = await chromium.launch()
    t.after(() => browser.close())
    const page = await browser.newPage({ offline: true, serviceWorkers: 'block' })
    for (const name of ['dialogue', 'dictation']) {
      const file = name + '.ogg.base64'
      const encoded = readFileSync(new URL(file, assets), 'utf8').replace(/^#.*$/gm, '')
      const hash = createHash('sha256')
        .update(Buffer.from(encoded, 'base64'))
        .digest('hex')
      const record = provenance.split('\n').find((line) => line.includes(file))
      assert.ok(record?.includes(hash))
      const played = await page.evaluate(async (data) => {
        const audio = new Audio('data:audio/ogg;base64,' + data)
        audio.muted = true
        const ended = new Promise((resolve, reject) => {
          audio.onended = () => resolve(audio.currentTime)
          audio.onerror = () => reject(new Error('Unable to decode fixture'))
        })
        await audio.play()
        return ended
      }, encoded.trim())
      assert.ok(played > 0, name + ' did not advance')
    }
  },
)
