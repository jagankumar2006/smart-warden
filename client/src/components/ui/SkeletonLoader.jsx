export const AppShellSkeleton = () => (
  <div className="flex h-screen bg-zinc-50 dark:bg-dark-bg">
    <div className="hidden md:flex w-[260px] border-r border-zinc-200 dark:border-dark-border bg-white dark:bg-dark-card p-4 flex-col gap-4">
      <div className="h-8 w-40 bg-zinc-200 dark:bg-zinc-800 rounded-lg animate-pulse" />
      <div className="space-y-3 mt-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-10 bg-zinc-100 dark:bg-zinc-800/70 rounded-lg animate-pulse" />
        ))}
      </div>
    </div>
    <div className="flex-1 p-6 space-y-6">
      <div className="h-12 bg-white dark:bg-dark-card border border-zinc-200 dark:border-dark-border rounded-xl animate-pulse" />
      <DashboardSkeleton />
    </div>
  </div>
);

export const DashboardSkeleton = () => (
  <div className="space-y-6 animate-pulse">
    <div className="space-y-2">
      <div className="h-7 w-56 bg-zinc-200 dark:bg-zinc-800 rounded-lg" />
      <div className="h-4 w-80 bg-zinc-100 dark:bg-zinc-800/70 rounded-lg" />
    </div>
    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
      {[1, 2, 3].map((i) => (
        <div key={i} className="h-28 bg-white dark:bg-dark-card border border-zinc-200 dark:border-dark-border rounded-xl p-6" />
      ))}
    </div>
    <div className="h-64 bg-white dark:bg-dark-card border border-zinc-200 dark:border-dark-border rounded-xl p-6" />
  </div>
);
