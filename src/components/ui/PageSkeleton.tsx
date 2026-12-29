import { Skeleton } from "@/components/ui/Skeleton";

/** The one placeholder every page shows while it loads: a title, then rows. */
export default function PageSkeleton() {
  return (
    <div className="p-4 sm:p-6" role="status" aria-label="Loading page">
      <Skeleton className="h-7 w-48" />
      <Skeleton className="mt-2 h-4 w-64 max-w-full" />
      <div className="mt-6 border-t border-[var(--border)]">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="flex items-center gap-4 border-b border-[var(--border)] py-4">
            <Skeleton className="h-9 w-9 rounded-full" />
            <Skeleton className="h-4 w-full max-w-sm" />
            <Skeleton className="ml-auto h-4 w-16" />
          </div>
        ))}
      </div>
    </div>
  );
}
