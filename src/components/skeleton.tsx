/** Grey placeholder blocks shown the moment you click, while the real page loads. */
export function PageSkeleton() {
  return (
    <div className="animate-pulse space-y-6" aria-busy="true" aria-label="Loading">
      <div className="h-7 w-48 rounded-md bg-zinc-200" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-20 rounded-xl bg-zinc-100" />
        ))}
      </div>
      <div className="space-y-2">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="h-11 rounded-lg bg-zinc-100" />
        ))}
      </div>
    </div>
  );
}

export function TaskSkeleton() {
  return (
    <div className="animate-pulse space-y-4" aria-busy="true" aria-label="Loading">
      <div className="flex gap-2">
        <div className="h-6 w-24 rounded-full bg-zinc-200" />
        <div className="h-6 w-20 rounded-full bg-zinc-200" />
      </div>
      <div className="h-8 w-2/3 rounded-md bg-zinc-200" />
      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <div className="h-40 rounded-xl bg-zinc-100" />
          <div className="h-56 rounded-xl bg-zinc-100" />
        </div>
        <div className="h-96 rounded-xl bg-zinc-100" />
      </div>
    </div>
  );
}
