import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chartFileName } from '../src/lib/chartExport.js'

test('chart file names are lowercase, hyphenated and end in .png', () => {
  assert.equal(
    chartFileName(['Marks', 'Final', 'Mentor 1', '21 Nov']),
    'marks-final-mentor-1-21-nov.png',
  )
  assert.equal(chartFileName(['Marks', 'combined']), 'marks-combined.png')
  assert.equal(chartFileName(['Marks', null, 'All days']), 'marks-all-days.png')
  assert.equal(chartFileName(['  ', '']), 'chart.png')
})
