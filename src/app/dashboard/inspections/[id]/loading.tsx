import { Skeleton } from "@/frontend/components/ui/skeleton";

/** The booking page has no title band, so its placeholder has none either. */
export default function BookingLoading() {
  return (
    <div role="status" className="mx-auto max-w-2xl">
      <span className="sr-only">Loading your booking</span>
      <Skeleton className="h-96 w-full rounded-2xl" />
    </div>
  );
}
