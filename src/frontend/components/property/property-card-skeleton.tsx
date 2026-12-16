import { Skeleton } from "@/frontend/components/ui/skeleton";
import { cn } from "@/shared/utils";

/** Same footprint as <PropertyCard>, so the grid doesn't jump when data arrives. */
export function PropertyCardSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn("flex flex-col overflow-hidden rounded-2xl border bg-card", className)}>
      <Skeleton className="aspect-[4/3] rounded-none" />
      <div className="flex flex-col gap-3 p-4">
        <Skeleton className="h-6 w-2/5" />
        <Skeleton className="h-4 w-4/5" />
        <Skeleton className="h-4 w-1/2" />
        <div className="mt-1 flex gap-4 border-t pt-3">
          <Skeleton className="h-4 w-14" />
          <Skeleton className="h-4 w-14" />
          <Skeleton className="h-4 w-16" />
        </div>
      </div>
    </div>
  );
}

/** A grid of skeleton cards for listing pages. */
export function PropertyGridSkeleton({ count = 6, layout = "grid" }: { count?: number; layout?: "grid" | "home" }) {
  return (
    <div
      role="status"
      className={layout === "home" ? "grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4" : "grid gap-6 sm:grid-cols-2 lg:grid-cols-3"}
    >
      <span className="sr-only">Loading properties</span>
      {Array.from({ length: count }, (_, i) => (
        <PropertyCardSkeleton key={i} />
      ))}
    </div>
  );
}
