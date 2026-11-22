// Geometry for the Marks tab's bar-and-curve chart, kept apart from the JSX so
// the arithmetic is testable and the component only draws what it is given.

export const CHART = {
  width: 640,
  height: 360,
  padding: { top: 64, right: 24, bottom: 64, left: 56 },
}

// A round step so the axis reads 0, 2, 4 … or 0, 5, 10 … rather than 0, 3.4, 6.8.
function niceStep(maxCount) {
  const raw = Math.max(maxCount, 1) / 4
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 5, 10].map((m) => m * magnitude).find((s) => s >= raw)
  return Math.max(1, step)
}

export function chartLayout({ bins, width = CHART.width, height = CHART.height }) {
  const { top, right, bottom, left } = CHART.padding
  const plotWidth = width - left - right
  const plotHeight = height - top - bottom
  const maxCount = Math.max(0, ...bins.map((b) => b.count))
  const step = niceStep(maxCount)
  const yMax = Math.max(step, Math.ceil(maxCount / step) * step)
  const y = (count) => top + plotHeight - (count / yMax) * plotHeight

  const slot = plotWidth / bins.length
  const barWidth = slot * 0.7
  const bars = bins.map((bin, i) => {
    const x = left + i * slot + (slot - barWidth) / 2
    return {
      ...bin,
      label: `${bin.from}–${bin.to}`,
      x,
      y: y(bin.count),
      width: barWidth,
      height: top + plotHeight - y(bin.count),
      centerX: x + barWidth / 2,
    }
  })

  const ticks = []
  for (let value = 0; value <= yMax; value += step) {
    ticks.push({ value, y: y(value) })
  }

  return {
    width,
    height,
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

function fmt(value) {
  return Math.round(value * 100) / 100
}
