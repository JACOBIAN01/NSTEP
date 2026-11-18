// A placeholder for content still loading. Decorative, so it is hidden from
// assistive technology; PageSkeleton announces what is loading instead.
export function Skeleton({ className = '' }) {
  return (
    <span
      aria-hidden="true"
      className={`block animate-pulse rounded-control bg-surface-subtle ${className}`}
    />
  )
}

export function SkeletonHeader({ withAction = false }) {
  return (
    <div className="mb-6 flex items-start justify-between gap-4">
      <div className="min-w-0 flex-1 space-y-2">
        <Skeleton className="h-8 w-48 max-w-full" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      {withAction && <Skeleton className="h-9 w-28" />}
    </div>
  )
}

// Holds the real page's width and spacing, so content arrives without the
// layout jumping. The label is what a screen reader hears.
export function PageSkeleton({ label, width = 'max-w-3xl', withAction = false, children }) {
  return (
    <main className={`mx-auto ${width} px-4 py-8 sm:px-6`}>
      <div role="status">
        <span className="sr-only">{label}</span>
        <div aria-hidden="true">
          <SkeletonHeader withAction={withAction} />
          {children}
        </div>
      </div>
    </main>
  )
}
