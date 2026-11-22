import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chartLayout, curvePath, CHART } from '../src/lib/distributionChart.js'

const bins = [
  { from: 0, to: 9, count: 0 },
  { from: 10, to: 19, count: 3 },
  { from: 20, to: 29, count: 12 },
  { from: 30, to: 40, count: 1 },
]

test('bars sit on the axis, scale to the tallest, and carry range labels', () => {
  const layout = chartLayout({ bins })
  const baseline = layout.plot.bottom

  for (const bar of layout.bars) {
    assert.ok(Math.abs(bar.y + bar.height - baseline) < 1e-9)
  }
  assert.equal(layout.bars[0].height, 0)
  assert.ok(layout.bars[2].height > layout.bars[1].height)
  assert.ok(layout.bars[2].y >= layout.plot.top)
  assert.deepEqual(
    layout.bars.map((b) => b.label),
    ['0–9', '10–19', '20–29', '30–40'],
  )
})

test('y ticks are round steps from 0 that cover the tallest bar', () => {
  const values = chartLayout({ bins }).ticks.map((t) => t.value)
  assert.equal(values[0], 0)
  assert.ok(values.at(-1) >= 12)
  const step = values[1] - values[0]
  assert.ok([1, 2, 5, 10].includes(step))
})

test('an all-zero chart still has a usable axis', () => {
  const layout = chartLayout({ bins: bins.map((b) => ({ ...b, count: 0 })) })
  assert.deepEqual(
    layout.ticks.map((t) => t.value),
    [0, 1],
  )
  assert.ok(layout.bars.every((b) => b.height === 0))
})

test('bars stay inside the chart width', () => {
  const layout = chartLayout({ bins })
  assert.ok(layout.bars[0].x >= CHART.padding.left)
  assert.ok(layout.bars.at(-1).x + layout.bars.at(-1).width <= layout.plot.right)
})

test('the curve starts and ends on the bar tops and never leaves the plot', () => {
  const layout = chartLayout({ bins })
  const d = curvePath(layout.points)
  const numbers = d.match(/-?\d+(\.\d+)?/g).map(Number)
  const ys = numbers.filter((_, i) => i % 2 === 1)

  assert.ok(d.startsWith(`M${layout.points[0].x}`))
  assert.ok(ys.every((y) => y <= layout.plot.bottom + 1e-6 && y >= layout.plot.top - 1e-6))
})

test('degenerate curves', () => {
  assert.equal(curvePath([]), '')
  assert.equal(curvePath([{ x: 1, y: 2 }]), 'M1,2')
})
