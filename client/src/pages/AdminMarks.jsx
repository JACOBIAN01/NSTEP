import { useEffect, useRef, useState } from 'react'
import { api } from '../lib/api'
import { Button } from '../components/Button'
import { PageHeader } from '../components/PageHeader'
import { Card } from '../components/Card'
import { EmptyState } from '../components/EmptyState'
import { MarksSkeleton } from '../components/PageSkeletons'
import { Alert } from '../components/Alert'
import { formatDate, formatShortDate } from '../lib/format'
import { chartLayout, curvePath } from '../lib/distributionChart'
import { copyChartImage, downloadChartImage, chartFileName } from '../lib/chartExport'

const ALL = 'all'

const SELECT_CLASS =
  'rounded-control border border-border bg-surface px-3 py-2 text-ink transition duration-200 ease-smooth focus:border-brand-hover focus:ring-2 focus:ring-brand-hover/30 focus:outline-none'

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

function DistributionChart({ svgRef, title, subtitle, xTitle, bins }) {
  const layout = chartLayout({ bins })
  const { plot } = layout

  return (
    <>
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
        <text x={plot.left} y={24} className="fill-ink text-[15px] font-semibold">
          {title}
        </text>
        <text x={plot.left} y={44} className="fill-ink-muted text-[12px]">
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
              x={plot.left - 8}
              y={tick.y + 4}
              textAnchor="end"
              className="fill-ink-muted text-[11px]"
            >
              {tick.value}
            </text>
          </g>
        ))}

        {layout.bars.map((bar) => (
          <g key={bar.label}>
            <rect
              x={bar.x}
              y={bar.y}
              width={bar.width}
              height={bar.height}
              rx={3}
              className="fill-brand"
              fillOpacity={0.18}
            />
            {bar.count > 0 && (
              <text
                x={bar.centerX}
                y={bar.y - 10}
                textAnchor="middle"
                className="fill-ink text-[12px] font-medium"
              >
                {bar.count}
              </text>
            )}
            <text
              x={bar.centerX}
              y={plot.bottom + 18}
              textAnchor="middle"
              className="fill-ink-muted text-[11px]"
            >
              {bar.label}
            </text>
          </g>
        ))}

        <path d={curvePath(layout.points)} fill="none" className="stroke-brand" strokeWidth={2.5} />
        {layout.points.map((point, i) => (
          <circle
            key={i}
            cx={point.x}
            cy={point.y}
            r={3.5}
            className="fill-surface stroke-brand"
            strokeWidth={2}
          />
        ))}

        <line
          x1={plot.left}
          x2={plot.right}
          y1={plot.bottom}
          y2={plot.bottom}
          className="stroke-border-strong"
          strokeWidth={1}
        />
        <text
          x={(plot.left + plot.right) / 2}
          y={layout.height - 14}
          textAnchor="middle"
          className="fill-ink-muted text-[12px] font-medium"
        >
          {xTitle}
        </text>
        <text
          transform={`translate(16 ${(plot.top + plot.bottom) / 2}) rotate(-90)`}
          textAnchor="middle"
          className="fill-ink-muted text-[12px] font-medium"
        >
          Students
        </text>
      </svg>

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
    </>
  )
}

// One chart's card: summary, chart (or why there is none), and the two export
// actions, which report their own outcome next to the buttons.
function ChartCard({ heading, summary, chart, empty, fileName, children }) {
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
            <h2 className="text-sm font-semibold text-ink">{heading}</h2>
            <p className="mt-1 text-xs text-ink-muted">{summary}</p>
          </div>
          {!empty && (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                size="sm"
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

        {children}

        {message && <Alert tone={message.tone}>{message.text}</Alert>}

        {empty ? (
          <EmptyState title={empty.title} description={empty.description} />
        ) : (
          <div className="overflow-x-auto">
            <DistributionChart svgRef={svgRef} {...chart} />
          </div>
        )}
      </div>
    </Card>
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
  const distributionMarked = distribution.present + distribution.absent

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <PageHeader
        title="Marks"
        description={
          syncedAt
            ? `Last synced ${syncedLabel(syncedAt)} IST. Marks are read live from the sheet.`
            : 'Marks are read live from the sheet.'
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
          summary={
            distributionMarked + distribution.unmarked === 0
              ? 'No students booked for this selection.'
              : `${distribution.present} present · ${distribution.absent} absent · ${distribution.unmarked} not marked yet` +
                (distribution.mean !== null
                  ? ` · average ${distribution.mean} / ${distribution.maxTotal} · median ${distribution.median}`
                  : '')
          }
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
            subtitle: `${distribution.present} present · average ${distribution.mean} / ${distribution.maxTotal} · median ${distribution.median}`,
            xTitle: `Total marks (out of ${distribution.maxTotal})`,
            bins: distribution.bins,
          }}
          fileName={chartFileName(['marks', evaluationName, mentorName(data.mentor), dayName])}
        >
          <div className="flex flex-wrap items-end gap-4">
            <div>
              <label
                htmlFor="marks-evaluation"
                className="mb-1.5 block text-sm font-medium text-ink"
              >
                Evaluation
              </label>
              <select
                id="marks-evaluation"
                value={data.evaluation.id}
                onChange={(e) => changeFilter({ evaluationId: e.target.value })}
                disabled={syncing}
                className={SELECT_CLASS}
              >
                {data.evaluations.map((evaluation) => (
                  <option key={evaluation.id} value={evaluation.id}>
                    {shortLabel(evaluation)} (out of {evaluation.maxTotal})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="marks-mentor" className="mb-1.5 block text-sm font-medium text-ink">
                Mentor
              </label>
              <select
                id="marks-mentor"
                value={data.mentor}
                onChange={(e) => changeFilter({ mentor: e.target.value })}
                disabled={syncing}
                className={SELECT_CLASS}
              >
                {mentorOptions.map((m) => (
                  <option key={m.username} value={m.username}>
                    {m.username === data.requester && m.name !== 'You' ? `You (${m.name})` : m.name}
                  </option>
                ))}
                <option value={ALL}>All mentors</option>
              </select>
            </div>

            <div>
              <label htmlFor="marks-date" className="mb-1.5 block text-sm font-medium text-ink">
                Day
              </label>
              <select
                id="marks-date"
                value={data.date}
                onChange={(e) => changeFilter({ date: e.target.value })}
                disabled={syncing}
                className={SELECT_CLASS}
              >
                <option value={ALL}>All days</option>
                {data.dates.map((d) => (
                  <option key={d} value={d}>
                    {formatDate(d)}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </ChartCard>

        <ChartCard
          heading="All students: Mid-Point + Final"
          summary={
            `${combined.count} with both marked` +
            (combined.mean !== null
              ? ` · average ${combined.mean} / ${combined.maxTotal} · median ${combined.median}`
              : '') +
            ` · ${combined.missingOne} waiting for one evaluation · ${combined.absentInOne} absent in one`
          }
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
            subtitle: `${combined.count} students · average ${combined.mean} / ${combined.maxTotal} · median ${combined.median}`,
            xTitle: `Combined total marks (out of ${combined.maxTotal})`,
            bins: combined.bins,
          }}
          fileName={chartFileName(['marks', 'combined'])}
        />
      </div>
    </main>
  )
}
