export default function CourseWorkspaceLoading() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading course workspace"
      className="space-y-6 animate-pulse"
    >
      <div className="h-4 w-32 rounded bg-border/80" />

      {/* Course header card skeleton */}
      <div className="rounded-xl border border-border bg-background p-6">
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <div className="h-5 w-20 rounded-full bg-brand-tint" />
              <div className="h-5 w-24 rounded-full bg-border/80" />
              <div className="h-5 w-36 rounded-full bg-border/80" />
            </div>
            <div className="h-8 w-72 max-w-full rounded-lg bg-border" />
            <div className="flex gap-4">
              <div className="h-4 w-40 rounded bg-border/70" />
              <div className="h-4 w-28 rounded bg-border/70" />
            </div>
          </div>
          <div className="h-16 w-40 rounded-xl border border-border bg-surface" />
        </div>
      </div>

      {/* Horizontal tab bar skeleton */}
      <div className="flex gap-3 border-b border-border pb-3 overflow-x-auto">
        {[0, 1, 2, 3, 4, 5].map((idx) => (
          <div
            key={idx}
            className="h-8 w-28 shrink-0 rounded-lg bg-border/80"
          />
        ))}
      </div>

      {/* Content card skeleton */}
      <div className="rounded-xl border border-border bg-background p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="space-y-2">
            <div className="h-5 w-48 rounded bg-border" />
            <div className="h-3.5 w-64 rounded bg-border/70" />
          </div>
          <div className="h-6 w-20 rounded-full bg-border/80" />
        </div>
        <div className="space-y-2.5 pt-2">
          {[0, 1, 2, 3].map((row) => (
            <div
              key={row}
              className="h-12 w-full rounded-lg border border-border bg-surface"
            />
          ))}
        </div>
      </div>
    </div>
  );
}

