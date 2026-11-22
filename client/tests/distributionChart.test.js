import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  chartLayout,
  curvePath,
  areaPath,
  columnPath,
  CHART,
} from '../src/lib/distributionChart.js'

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

test('columns are capped in width and centred in their band', () => {
  const layout = chartLayout({ bins })
  for (const bar of layout.bars) {
    assert.ok(bar.width <= CHART.maxBarWidth)
    assert.ok(Math.abs(bar.centerX - (bar.band.x + bar.band.width / 2)) < 1e-9)
  }
})

test('the average marker sits proportionally along the marks axis', () => {
  const layout = chartLayout({ bins, mean: 20 })
  const { left, right } = layout.plot
  assert.ok(Math.abs(layout.meanX - (left + (right - left) / 2)) < 1e-9)
  assert.equal(chartLayout({ bins }).meanX, null)
  assert.equal(chartLayout({ bins, mean: 999 }).meanX, right)
})

test('a column has a square foot on the baseline and nothing at zero height', () => {
  const d = columnPath({ x: 10, y: 20, width: 20, height: 50 })
  assert.ok(d.startsWith('M10,70'))
  assert.ok(d.includes('V70'))
  assert.equal(columnPath({ x: 0, y: 0, width: 10, height: 0 }), '')
})

test('the area closes the curve down to the baseline', () => {
  const layout = chartLayout({ bins })
  const d = areaPath(layout.points, layout.plot.bottom)
  assert.ok(d.endsWith('Z'))
  assert.ok(d.includes(`L${layout.points[0].x},${layout.plot.bottom}`))
  assert.equal(areaPath([{ x: 1, y: 1 }], 10), '')
})

test('dense charts label each column by where its range starts', () => {
  const twelve = Array.from({ length: 12 }, (_, i) => ({
    from: i * 10,
    to: i === 11 ? 120 : i * 10 + 9,
    count: 1,
  }))
  const dense = chartLayout({ bins: twelve })
  assert.equal(dense.bars[10].axisLabel, '100')
  assert.equal(dense.bars[10].label, '100–109')
  assert.equal(chartLayout({ bins }).bars[1].axisLabel, '10–19')
})
