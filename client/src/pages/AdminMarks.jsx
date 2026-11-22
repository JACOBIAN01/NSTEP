import { useEffect, useRef, useState } from 'react'
import { api } from '../lib/api'
import { Button } from '../components/Button'
import { PageHeader } from '../components/PageHeader'
import { Card } from '../components/Card'
import { EmptyState } from '../components/EmptyState'
import { MarksSkeleton } from '../components/PageSkeletons'
import { Alert } from '../components/Alert'
import { formatDate, formatShortDate } from '../lib/format'
import { chartLayout, curvePath, areaPath, columnPath } from '../lib/distributionChart'
import { copyChartImage, downloadChartImage, chartFileName } from '../lib/chartExport'

const ALL = 'all'

const SELECT_CLASS =
  'w-full rounded-control border border-border bg-surface px-3 py-2 text-sm text-ink transition duration-200 ease-smooth hover:border-border-strong focus:border-brand-hover focus:ring-2 focus:ring-brand-hover/30 focus:outline-none disabled:opacity-60'

// "Final Review Presentation" → "Final", for chart titles and file names.
function shortLabel(evaluation) {
  return evaluation.label.replace(/ Review Presentation$/, '')
}

function syncedLabel(date) {
  return date.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  })
}

function distributionQuery({ evaluationId, mentor, date }) {
  const params = new URLSearchParams()
  if (evaluationId) params.set('evaluationId', evaluationId)
  if (mentor) params.set('mentor', mentor)
  if (date) params.set('date', date)
  const query = params.toString()
  return `/admin/marks-distribution${query ? `?${query}` : ''}`
}

function percentOf(count, total) {
  return total ? Math.round((count / total) * 100) : 0
}

function DistributionChart({ svgRef, title, subtitle, xTitle, bins, mean }) {
  const [hovered, setHovered] = useState(null)
  const layout = chartLayout({ bins, mean })
  const { plot } = layout
  const total = bins.reduce((sum, b) => sum + b.count, 0)
  const active = hovered === null ? null : layout.bars[hovered]
  // Keep the average's label inside the plot even when it sits near an edge.
  const meanLabelX =
    layout.meanX === null ? null : Math.min(Math.max(layout.meanX, plot.left + 40), plot.right - 40)

  return (
    <div className="relative mx-auto max-w-3xl" onMouseLeave={() => setHovered(null)}>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${layout.width} ${layout.height}`}
        width={layout.width}
        height={layout.height}
        className="h-auto w-full max-w-full"
        role="img"
        aria-label={`${title}. ${subtitle}`}
      >
        <rect width={layout.width} height={layout.height} className="fill-surface" />
        <text x={plot.left} y={26} className="fill-ink text-[15px] font-semibold">
          {title}
        </text>
        <text x={plot.left} y={46} className="fill-ink-muted text-[12px]">
          {subtitle}
        </text>

        {layout.ticks.map((tick) => (
          <g key={tick.value}>
            <line
              x1={plot.left}
              x2={plot.right}
              y1={tick.y}
              y2={tick.y}
              className="stroke-border"
              strokeWidth={1}
            />
            <text
              x={plot.left - 10}
              y={tick.y + 4}
              textAnchor="end"
              className="fill-ink-muted text-[11px] tabular-nums"
            >
              {tick.value}
            </text>
          </g>
        ))}

        <path d={areaPath(layout.points, plot.bottom)} className="fill-brand" fillOpacity={0.06} />

        {layout.bars.map((bar, i) => (
          <path
            key={bar.label}
            d={columnPath(bar)}
            className="fill-brand-hover"
            fillOpacity={hovered === i ? 0.5 : 0.28}
          />
        ))}

        {layout.meanX !== null && (
          <g>
            <line
              x1={layout.meanX}
              x2={layout.meanX}
              y1={plot.top - 22}
              y2={plot.bottom}
              className="stroke-ink-muted"
              strokeOpacity={0.55}
              strokeWidth={1}
            />
            <text
              x={meanLabelX}
              y={plot.top - 28}
              textAnchor="middle"
              className="fill-ink-muted text-[11px] font-medium"
            >
              Average {mean}
            </text>
          </g>
        )}

        <path
          d={curvePath(layout.points)}
          fill="none"
          className="stroke-brand"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Dots mark only ranges that hold students; the curve alone carries zero. */}
        {layout.points.map(
          (point, i) =>
            layout.bars[i].count > 0 && (
              <circle
                key={i}
                cx={point.x}
                cy={point.y}
                r={hovered === i ? 5 : 4}
                className="fill-brand stroke-surface"
                strokeWidth={2}
              />
            ),
        )}

        {layout.bars.map(
          (bar) =>
            bar.count > 0 && (
              <text
                key={bar.label}
                x={bar.centerX}
                y={bar.y - 12}
                textAnchor="middle"
                className="fill-ink text-[12px] font-semibold tabular-nums"
              >
                {bar.count}
              </text>
            ),
        )}

        <line
          x1={plot.left}
          x2={plot.right}
          y1={plot.bottom}
          y2={plot.bottom}
          className="stroke-border-strong"
          strokeWidth={1}
        />
        {layout.bars.map((bar) => (
          <text
            key={bar.label}
            x={bar.centerX}
            y={plot.bottom + 20}
            textAnchor="middle"
            className="fill-ink-muted text-[11px] tabular-nums"
          >
            {bar.axisLabel}
          </text>
        ))}
        <text
          x={(plot.left + plot.right) / 2}
          y={layout.height - 12}
          textAnchor="middle"
          className="fill-ink-muted text-[12px] font-medium"
        >
          {xTitle}
        </text>
        <text
          transform={`translate(18 ${(plot.top + plot.bottom) / 2}) rotate(-90)`}
          textAnchor="middle"
          className="fill-ink-muted text-[12px] font-medium"
        >
          Students
        </text>

        {/* Whole-band hit areas, so a short column is as easy to hover as a tall one. */}
        {layout.bars.map((bar, i) => (
          <rect
            key={bar.label}
            x={bar.band.x}
            y={plot.top}
            width={bar.band.width}
            height={plot.bottom - plot.top}
            fill="transparent"
            onMouseEnter={() => setHovered(i)}
          />
        ))}
      </svg>

      {active && (
        <div
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-control border border-border bg-surface px-3 py-2 text-xs whitespace-nowrap shadow-raised"
          style={{
            left: `${(active.centerX / layout.width) * 100}%`,
            top: `calc(${(active.y / layout.height) * 100}% - 28px)`,
          }}
        >
          <p className="font-medium text-ink">{active.label} marks</p>
          <p className="text-ink-muted">
            {active.count} {active.count === 1 ? 'student' : 'students'} ·{' '}
            {percentOf(active.count, total)}%
          </p>
        </div>
      )}

      <table className="sr-only">
        <caption>{title}</caption>
        <thead>
          <tr>
            <th>Total marks</th>
            <th>Students</th>
          </tr>
        </thead>
        <tbody>
          {layout.bars.map((bar) => (
            <tr key={bar.label}>
              <td>{bar.label}</td>
              <td>{bar.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// A number and what it is, laid out the way Coverage shows its headline figures.
function Stat({ label, value, suffix, tone = 'text-ink' }) {
  return (
    <div className="rounded-control bg-canvas px-3 py-2">
      <dt className="text-xs text-ink-muted">{label}</dt>
      <dd className={`text-lg font-semibold ${tone}`}>
        {value ?? '–'}
        {suffix && value !== null && value !== undefined && (
          <span className="ml-1 text-xs font-medium text-ink-muted">{suffix}</span>
        )}
      </dd>
    </div>
  )
}

// One chart's card: heading and export actions, any filters, the headline
// figures, then the chart (or why there is none). Export outcomes are reported
// right beside the buttons that caused them.
function ChartCard({ heading, description, stats, chart, empty, fileName, children }) {
  const svgRef = useRef(null)
  const [busy, setBusy] = useState(null)
  const [message, setMessage] = useState(null)

  async function run(kind) {
    if (!svgRef.current) return
    setBusy(kind)
    setMessage(null)
    try {
      if (kind === 'copy') {
        await copyChartImage(svgRef.current)
        setMessage({ tone: 'success', text: 'Chart copied. Paste it into Slack or Docs.' })
      } else {
        await downloadChartImage(svgRef.current, fileName)
      }
    } catch (err) {
      setMessage({
        tone: 'danger',
        text: err.message || 'The chart could not be copied. Use Download PNG instead.',
      })
    } finally {
      setBusy(null)
    }
  }

  return (
    <Card>
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-ink">{heading}</h2>
            <p className="mt-0.5 text-xs text-ink-muted">{description}</p>
          </div>
          {!empty && (
            // Utilities, not the point of the card: quiet text buttons that only
            // gain a fill on hover, so the chart stays the loudest thing here.
            <div className="flex flex-wrap gap-1">
              <Button
                variant="ghost"
                size="sm"
                className="text-xs"
                onClick={() => run('copy')}
                loading={busy === 'copy'}
                loadingLabel="Copying..."
                disabled={busy !== null}
              >
                Copy image
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="text-xs"
                onClick={() => run('download')}
                loading={busy === 'download'}
                loadingLabel="Preparing..."
                disabled={busy !== null}
              >
                Download PNG
              </Button>
            </div>
          )}
        </div>

        {message && <Alert tone={message.tone}>{message.text}</Alert>}

        {children}

        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {stats.map((stat) => (
            <Stat key={stat.label} {...stat} />
          ))}
        </dl>

        {empty ? (
          <EmptyState title={empty.title} description={empty.description} />
        ) : (
          <DistributionChart svgRef={svgRef} {...chart} />
        )}
      </div>
    </Card>
  )
}

function FilterSelect({ id, label, value, onChange, disabled, children }) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1.5 block text-xs font-medium text-ink-muted">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={onChange}
        disabled={disabled}
        className={SELECT_CLASS}
      >
        {children}
      </select>
    </div>
  )
}

export function AdminMarks() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [syncing, setSyncing] = useState(false)
  const [error, setError] = useState('')
  const [syncedAt, setSyncedAt] = useState(null)

  // Every fetch reads the Sheet live, so this is the one way charts refresh:
  // opening the page, changing a filter, or pressing Sync. A failure keeps
  // whatever is already on screen.
  async function load(params) {
    setSyncing(true)
    setError('')
    try {
      const result = await api.get(distributionQuery(params))
      setData(result)
      setSyncedAt(new Date())
    } catch (err) {
      setError(
        err.message ? `Couldn't sync marks. ${err.message}` : "Couldn't sync marks. Try again.",
      )
    } finally {
      setSyncing(false)
      setLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    api
      .get(distributionQuery({}))
      .then((result) => {
        if (!active) return
        setData(result)
        setSyncedAt(new Date())
      })
      .catch((err) => {
        if (active) setError(err.message || "Couldn't load marks.")
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  if (loading) {
    return <MarksSkeleton />
  }

  if (!data) {
    return (
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <PageHeader title="Marks" />
        <Alert>{error}</Alert>
      </main>
    )
  }

  const current = { evaluationId: data.evaluation.id, mentor: data.mentor, date: data.date }
  // Mentor and evaluation each change which days exist, so a day filter is
  // reset with them rather than left pointing at a day with no sessions.
  const changeFilter = (change) =>
    load({ ...current, ...change, ...(change.date === undefined ? { date: ALL } : {}) })

  const mentorName = (username) => {
    if (username === ALL) return 'All mentors'
    return data.mentors.find((m) => m.username === username)?.name ?? username
  }
  const mentorOptions = data.mentors.some((m) => m.username === data.requester)
    ? data.mentors
    : [{ username: data.requester, name: 'You' }, ...data.mentors]

  const evaluationName = shortLabel(data.evaluation)
  const dayName = data.date === ALL ? 'All days' : formatShortDate(data.date)
  const { distribution, combined } = data

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <PageHeader
        title="Marks"
        description={
          syncedAt
            ? `How total marks are spread across students. Last synced ${syncedLabel(syncedAt)} IST.`
            : 'How total marks are spread across students.'
        }
        actions={
          <Button onClick={() => load(current)} loading={syncing} loadingLabel="Syncing...">
            Sync
          </Button>
        }
      />

      <div className="space-y-6">
        {error && <Alert>{error}</Alert>}

        <ChartCard
          heading="Marks distribution"
          description={`${evaluationName} viva, out of ${distribution.maxTotal}. Opens on your own students.`}
          stats={[
            { label: 'Present', value: distribution.present },
            { label: 'Absent', value: distribution.absent },
            { label: 'Not marked yet', value: distribution.unmarked },
            { label: 'Average', value: distribution.mean, suffix: `/ ${distribution.maxTotal}` },
            { label: 'Median', value: distribution.median, suffix: `/ ${distribution.maxTotal}` },
          ]}
          empty={
            distribution.present === 0
              ? {
                  title: 'No marks recorded yet',
                  description:
                    'The chart fills in as marks are saved on each session roster. Press Sync to check again.',
                }
              : null
          }
          chart={{
            title: `${evaluationName} Viva · ${mentorName(data.mentor)} · ${dayName}`,
            subtitle: `${distribution.present} present · ${distribution.absent} absent · median ${distribution.median} / ${distribution.maxTotal}`,
            xTitle: `Total marks (out of ${distribution.maxTotal})`,
            bins: distribution.bins,
            mean: distribution.mean,
          }}
          fileName={chartFileName(['marks', evaluationName, mentorName(data.mentor), dayName])}
        >
          <div className="grid gap-2.5 rounded-control bg-canvas p-2.5 sm:grid-cols-3">
            <FilterSelect
              id="marks-evaluation"
              label="Evaluation"
              value={data.evaluation.id}
              onChange={(e) => changeFilter({ evaluationId: e.target.value })}
              disabled={syncing}
            >
              {data.evaluations.map((evaluation) => (
                <option key={evaluation.id} value={evaluation.id}>
                  {shortLabel(evaluation)} (out of {evaluation.maxTotal})
                </option>
              ))}
            </FilterSelect>

            <FilterSelect
              id="marks-mentor"
              label="Mentor"
              value={data.mentor}
              onChange={(e) => changeFilter({ mentor: e.target.value })}
              disabled={syncing}
            >
              {mentorOptions.map((m) => (
                <option key={m.username} value={m.username}>
                  {m.username === data.requester && m.name !== 'You' ? `You (${m.name})` : m.name}
                </option>
              ))}
              <option value={ALL}>All mentors</option>
            </FilterSelect>

            <FilterSelect
              id="marks-date"
              label="Day"
              value={data.date}
              onChange={(e) => changeFilter({ date: e.target.value })}
              disabled={syncing}
            >
              <option value={ALL}>All days</option>
              {data.dates.map((d) => (
                <option key={d} value={d}>
                  {formatDate(d)}
                </option>
              ))}
            </FilterSelect>
          </div>
        </ChartCard>

        <ChartCard
          heading="All students"
          description={`Mid-Point + Final, out of ${combined.maxTotal}. Only students marked present in both are charted.`}
          stats={[
            { label: 'Charted', value: combined.count },
            { label: 'Waiting for one', value: combined.missingOne },
            { label: 'Absent in one', value: combined.absentInOne },
            { label: 'Average', value: combined.mean, suffix: `/ ${combined.maxTotal}` },
            { label: 'Median', value: combined.median, suffix: `/ ${combined.maxTotal}` },
          ]}
          empty={
            combined.count === 0
              ? {
                  title: 'No student has both evaluations marked yet',
                  description:
                    'Students appear here once they have been marked present in both Mid-Point and Final.',
                }
              : null
          }
          chart={{
            title: 'All students · Mid-Point + Final',
            subtitle: `${combined.count} students · median ${combined.median} / ${combined.maxTotal}`,
            xTitle: `Combined total marks (out of ${combined.maxTotal})`,
            bins: combined.bins,
            mean: combined.mean,
          }}
          fileName={chartFileName(['marks', 'combined'])}
        />
      </div>
    </main>
  )
}
