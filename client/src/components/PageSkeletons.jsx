import { Card } from './Card'
import { PageSkeleton, Skeleton } from './Skeleton'

const range = (count) => Array.from({ length: count }, (_, i) => i)

function FilterSkeleton({ controls = 1 }) {
  return (
    <Card>
      <div className="flex flex-wrap gap-4">
        {range(controls).map((i) => (
          <div key={i} className="w-48 max-w-full space-y-2">
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-10 w-full" />
          </div>
        ))}
      </div>
    </Card>
  )
}

function TableSkeleton({ columns, rows = 5 }) {
  return (
    <Card padded={false} className="overflow-hidden">
      <div className="flex gap-6 border-b border-border bg-surface-subtle/60 px-4 py-3.5">
        {range(columns).map((i) => (
          <Skeleton key={i} className="h-4 flex-1" />
        ))}
      </div>
      <div className="divide-y divide-border">
        {range(rows).map((row) => (
          <div key={row} className="flex gap-6 px-4 py-3.5">
            {range(columns).map((i) => (
              <Skeleton key={i} className="h-4 flex-1" />
            ))}
          </div>
        ))}
      </div>
    </Card>
  )
}

function FiguresSkeleton({ count }) {
  return (
    <Card>
      <div className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3">
        {range(count).map((i) => (
          <div key={i} className="space-y-2">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-6 w-12" />
          </div>
        ))}
      </div>
    </Card>
  )
}

function SlotListSkeleton({ rows }) {
  return (
    <section className="space-y-2">
      <Skeleton className="ml-1 h-4 w-36" />
      <Card padded={false} className="divide-y divide-border overflow-hidden">
        {range(rows).map((i) => (
          <div key={i} className="flex items-center gap-3 px-4 py-3.5">
            <Skeleton className="h-5 w-36" />
            <Skeleton className="h-5 w-16" />
            <Skeleton className="ml-auto h-4 w-16" />
          </div>
        ))}
      </Card>
    </section>
  )
}

export function BookSlotSkeleton() {
  return (
    <PageSkeleton label="Loading slots...">
      <div className="space-y-6">
        <FilterSkeleton />
        <SlotListSkeleton rows={3} />
        <SlotListSkeleton rows={2} />
      </div>
    </PageSkeleton>
  )
}

export function MyBookingsSkeleton() {
  return (
    <PageSkeleton label="Loading your bookings...">
      <div className="space-y-4">
        {range(2).map((i) => (
          <Card key={i} className="space-y-4">
            <div className="flex justify-between gap-4">
              <div className="flex-1 space-y-2">
                <Skeleton className="h-5 w-64 max-w-full" />
                <Skeleton className="h-3 w-48 max-w-full" />
              </div>
              <Skeleton className="h-6 w-20" />
            </div>
            <Skeleton className="h-20 w-full" />
          </Card>
        ))}
      </div>
    </PageSkeleton>
  )
}

export function ProfileSkeleton({ label, withAction = false }) {
  return (
    <PageSkeleton label={label} withAction={withAction}>
      <div className="space-y-6">
        <Card>
          <div className="grid gap-5 sm:grid-cols-2">
            {range(4).map((i) => (
              <div key={i} className="space-y-2">
                <Skeleton className="h-3 w-24" />
                <Skeleton className="h-5 w-40 max-w-full" />
              </div>
            ))}
          </div>
        </Card>
        {range(2).map((i) => (
          <Card key={i} className="space-y-3">
            <Skeleton className="h-5 w-56 max-w-full" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-2/3" />
          </Card>
        ))}
      </div>
    </PageSkeleton>
  )
}

export function SlotGridSkeleton() {
  return (
    <PageSkeleton label="Loading slots..." width="max-w-6xl">
      <div className="space-y-8">
        <Card>
          <div className="flex flex-wrap justify-between gap-6">
            <div className="min-w-64 flex-1 space-y-4">
              <Skeleton className="h-10 w-full max-w-md" />
              <Skeleton className="h-10 w-full max-w-md" />
              <Skeleton className="h-9 w-28" />
            </div>
            <div className="w-full space-y-4 sm:w-72">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-9 w-20" />
            </div>
          </div>
        </Card>
        <TableSkeleton columns={6} />
      </div>
    </PageSkeleton>
  )
}

export function SessionsSkeleton() {
  return (
    <PageSkeleton label="Loading sessions..." width="max-w-5xl">
      <div className="space-y-6">
        <FilterSkeleton controls={3} />
        <TableSkeleton columns={5} />
      </div>
    </PageSkeleton>
  )
}

export function RosterSkeleton() {
  return (
    <PageSkeleton label="Loading slot details..." withAction>
      <div className="space-y-6">
        <FilterSkeleton />
        {range(2).map((i) => (
          <Card key={i} className="space-y-4">
            <div className="flex justify-between gap-4">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-6 w-32" />
            </div>
            {range(4).map((row) => (
              <div key={row} className="flex items-center justify-between gap-4">
                <Skeleton className="h-4 w-56 max-w-full" />
                <Skeleton className="h-9 w-20" />
              </div>
            ))}
          </Card>
        ))}
      </div>
    </PageSkeleton>
  )
}

// Everything below the evaluation selector, so switching evaluation never shows
// the previous evaluation's numbers under the new name.
export function CoverageDataSkeleton() {
  return (
    <div aria-hidden="true" className="space-y-6">
      <FiguresSkeleton count={6} />
      <TableSkeleton columns={5} rows={3} />
      <TableSkeleton columns={5} rows={2} />
    </div>
  )
}

export function CoverageSkeleton() {
  return (
    <PageSkeleton label="Loading coverage..." width="max-w-5xl">
      <div className="space-y-6">
        <FilterSkeleton />
        <CoverageDataSkeleton />
      </div>
    </PageSkeleton>
  )
}

export function MarksSkeleton() {
  return (
    <PageSkeleton label="Loading marks..." width="max-w-5xl" withAction>
      <div className="space-y-6">
        {range(2).map((i) => (
          <Card key={i}>
            <div className="space-y-4">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-3 w-72 max-w-full" />
              <Skeleton className="h-72 w-full" />
            </div>
          </Card>
        ))}
      </div>
    </PageSkeleton>
  )
}

// The role is not known yet, so this shows only the bar every shell shares.
export function SessionSkeleton() {
  return (
    <div className="min-h-screen">
      <div className="border-b border-border bg-surface/80">
        <div className="mx-auto flex w-full max-w-6xl items-center gap-6 px-4 py-3.5 sm:px-6">
          <Skeleton className="h-5 w-16" />
          <Skeleton className="h-5 w-48 max-w-full" />
          <Skeleton className="ml-auto h-5 w-16" />
        </div>
      </div>
      <PageSkeleton label="Checking session...">
        <SlotListSkeleton rows={3} />
      </PageSkeleton>
    </div>
  )
}
