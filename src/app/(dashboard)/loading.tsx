export default function DashboardLoading() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading dashboard"
      className="space-y-8 animate-pulse"
    >
      {/* Welcome header placeholder */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="space-y-2.5">
          <div className="h-5 w-24 rounded-full bg-border" />
          <div className="h-8 w-64 rounded-lg bg-border" />
          <div className="h-4 w-44 rounded-md bg-border/80" />
        </div>
        <div className="h-10 w-36 rounded-lg bg-border" />
      </div>

      {/* Stat cards row */}
      <div className="grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((idx) => (
          <div
            key={idx}
            className="flex items-start justify-between rounded-xl border border-border bg-background p-5"
          >
            <div className="space-y-2.5">
              <div className="h-3.5 w-28 rounded bg-border/80" />
              <div className="h-7 w-16 rounded bg-border" />
              <div className="h-3 w-32 rounded bg-border/70" />
            </div>
            <div className="h-10 w-10 rounded-xl bg-brand-tint" />
          </div>
        ))}
      </div>

      {/* Course grid placeholders */}
      <div className="space-y-4">
        <div className="h-6 w-36 rounded bg-border" />
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="flex flex-col justify-between rounded-xl border border-border bg-background p-6 space-y-4"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="h-5 w-20 rounded-full bg-brand-tint" />
                  <div className="h-5 w-16 rounded-full bg-border/80" />
                </div>
                <div className="h-5 w-4/5 rounded bg-border" />
                <div className="h-3.5 w-3/5 rounded bg-border/70" />
                <div className="h-3.5 w-2/5 rounded bg-border/70" />
              </div>
              <div className="flex items-center justify-between border-t border-border pt-3.5">
                <div className="h-6 w-24 rounded-full bg-border/70" />
                <div className="h-4 w-12 rounded bg-border" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

