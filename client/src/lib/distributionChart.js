// Geometry for the Marks tab's bar-and-curve chart, kept apart from the JSX so
// the arithmetic is testable and the component only draws what it is given.

export const CHART = {
  width: 760,
  height: 300,
  padding: { top: 88, right: 20, bottom: 56, left: 52 },
  // Columns are capped so a few bins never turn into slabs; the leftover band
  // is air, and the curve carries the shape between them.
  maxBarWidth: 28,
  binWidth: 10,
}

// A round step so the axis reads 0, 2, 4 … or 0, 5, 10 … rather than 0, 3.4, 6.8.
function niceStep(maxCount) {
  const raw = Math.max(maxCount, 1) / 4
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 5, 10].map((m) => m * magnitude).find((s) => s >= raw)
  return Math.max(1, step)
}

export function chartLayout({ bins, mean = null, width = CHART.width, height = CHART.height }) {
  const { top, right, bottom, left } = CHART.padding
  const plotWidth = width - left - right
  const plotHeight = height - top - bottom
  const maxCount = Math.max(0, ...bins.map((b) => b.count))
  const step = niceStep(maxCount)
  const yMax = Math.max(step, Math.ceil(maxCount / step) * step)
  const y = (count) => top + plotHeight - (count / yMax) * plotHeight

  const slot = plotWidth / bins.length
  const barWidth = Math.min(slot * 0.6, CHART.maxBarWidth)
  const bars = bins.map((bin, i) => {
    const x = left + i * slot + (slot - barWidth) / 2
    return {
      ...bin,
      label: `${bin.from}–${bin.to}`,
      // Past eight ranges a full "100–109" no longer fits its band, so the axis
      // shows where each range starts; the tooltip still gives the whole range.
      axisLabel: bins.length > 8 ? String(bin.from) : `${bin.from}–${bin.to}`,
      x,
      y: y(bin.count),
      width: barWidth,
      height: top + plotHeight - y(bin.count),
      centerX: x + barWidth / 2,
      // The whole band, so hovering anywhere above a short column still finds it.
      band: { x: left + i * slot, width: slot },
    }
  })

  const ticks = []
  for (let value = 0; value <= yMax; value += step) {
    ticks.push({ value, y: y(value) })
  }

  // Bins are 10 wide from 0, so the axis spans bins.length × 10 marks and the
  // last bin's extra mark (60–70) sits inside its band.
  const span = bins.length * CHART.binWidth
  const meanX =
    mean === null || mean === undefined
      ? null
      : left + Math.min(Math.max(mean / span, 0), 1) * plotWidth

  return {
    width,
    height,
    meanX,
    plot: { left, top, right: left + plotWidth, bottom: top + plotHeight },
    bars,
    ticks,
    points: bars.map((bar) => ({ x: bar.centerX, y: bar.y })),
  }
}

/**
 * A smooth curve through the bar tops (monotone cubic, Fritsch–Carlson). Unlike
 * a plain spline it never swings past a neighbouring point, so the curve can't
 * dip below the axis or rise above a bar it passes through.
 */
export function curvePath(points) {
  if (points.length === 0) return ''
  if (points.length === 1) return `M${fmt(points[0].x)},${fmt(points[0].y)}`

  const n = points.length
  const dx = []
  const slope = []
  for (let i = 0; i < n - 1; i++) {
    dx.push(points[i + 1].x - points[i].x)
    slope.push((points[i + 1].y - points[i].y) / dx[i])
  }

  const tangent = new Array(n)
  tangent[0] = slope[0]
  tangent[n - 1] = slope[n - 2]
  for (let i = 1; i < n - 1; i++) {
    tangent[i] = slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2
  }
  for (let i = 0; i < n - 1; i++) {
    if (slope[i] === 0) {
      tangent[i] = 0
      tangent[i + 1] = 0
      continue
    }
    const a = tangent[i] / slope[i]
    const b = tangent[i + 1] / slope[i]
    const h = a * a + b * b
    if (h > 9) {
      const t = 3 / Math.sqrt(h)
      tangent[i] = t * a * slope[i]
      tangent[i + 1] = t * b * slope[i]
    }
  }

  let d = `M${fmt(points[0].x)},${fmt(points[0].y)}`
  for (let i = 0; i < n - 1; i++) {
    const c1x = points[i].x + dx[i] / 3
    const c1y = points[i].y + (tangent[i] * dx[i]) / 3
    const c2x = points[i + 1].x - dx[i] / 3
    const c2y = points[i + 1].y - (tangent[i + 1] * dx[i]) / 3
    d += ` C${fmt(c1x)},${fmt(c1y)} ${fmt(c2x)},${fmt(c2y)} ${fmt(points[i + 1].x)},${fmt(points[i + 1].y)}`
  }
  return d
}

// The curve closed down to the baseline, for the soft wash beneath it.
export function areaPath(points, baseline) {
  if (points.length < 2) return ''
  const first = points[0]
  const last = points[points.length - 1]
  return `${curvePath(points)} L${fmt(last.x)},${fmt(baseline)} L${fmt(first.x)},${fmt(baseline)} Z`
}

// A column with rounded top corners and a square foot on the baseline.
export function columnPath({ x, y, width, height }, radius = 4) {
  if (height <= 0) return ''
  const r = Math.min(radius, width / 2, height)
  const bottom = y + height
  return [
    `M${fmt(x)},${fmt(bottom)}`,
    `V${fmt(y + r)}`,
    `Q${fmt(x)},${fmt(y)} ${fmt(x + r)},${fmt(y)}`,
    `H${fmt(x + width - r)}`,
    `Q${fmt(x + width)},${fmt(y)} ${fmt(x + width)},${fmt(y + r)}`,
    `V${fmt(bottom)}`,
    'Z',
  ].join(' ')
}

function fmt(value) {
  return Math.round(value * 100) / 100
}
