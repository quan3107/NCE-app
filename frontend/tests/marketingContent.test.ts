/// <reference lib="dom" />
/**
 * Location: tests/marketingContent.test.ts
 * Purpose: Validate CMS marketing number formats and icon mapping.
 * Why: Public statistics and icon labels come from the CMS.
 */

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isValidElement } from 'react'

import { formatStatValue } from '../src/components/marketing/StatsOverview'
import { getIconComponent } from '../src/features/marketing/iconMap'

test('formatStatValue renders CMS number formats correctly', () => {
  assert.equal(
    formatStatValue({ label: 'Active Students', value: 500, format: 'number', suffix: '+' }),
    '500+',
  )
  assert.equal(
    formatStatValue({ label: 'Average Band Score', value: 7.53, format: 'decimal' }),
    '7.5',
  )
  assert.equal(
    formatStatValue({ label: 'Success Rate', value: 0.923, format: 'percentage' }),
    '92%',
  )
})

test('getIconComponent returns mapped icons and warns on unknown names', () => {
  const mappedIcon = getIconComponent('book-open', 'size-6')
  assert.equal(isValidElement(mappedIcon), true)

  const originalWarn = console.warn
  let warned = false
  console.warn = () => {
    warned = true
  }
  try {
    const missingIcon = getIconComponent('missing-icon')
    assert.equal(missingIcon, null)
    assert.equal(warned, true)
  } finally {
    console.warn = originalWarn
  }
})
