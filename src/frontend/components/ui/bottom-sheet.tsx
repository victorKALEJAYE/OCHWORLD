import { cn } from "@/shared/utils";

type BottomSheetProps = {
  /** Accessible name of the sheet (read by screen readers). */
  label: string;
  children: React.ReactNode;
  className?: string;
  /**
   * Laptops: "inline" shows the sheet as a normal card in the page flow;
   * "floating" keeps it pinned to the bottom of the screen like on phones.
   */
  desktop?: "inline" | "floating";
};

/**
 * A panel that rises from the bottom of the screen on phones (ride choice when
 * booking; map details on Explore). Restrained motion: one short slide-up,
 * none at all when the visitor prefers reduced motion. The page under it
 * needs bottom padding so nothing is hidden (see `bottomSheetSpacer`).
 */
export function BottomSheet({ label, children, className, desktop = "inline" }: BottomSheetProps) {
  return (
    <section
      aria-label={label}
      className={cn(
        "fixed inset-x-0 bottom-0 z-40 max-h-[80dvh] overflow-y-auto rounded-t-3xl border-t bg-background px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-2 shadow-[0_-12px_32px_-12px_rgb(0_0_0/0.25)]",
        "duration-300 animate-in slide-in-from-bottom-8 fade-in motion-reduce:animate-none",
        desktop === "inline" && "lg:static lg:z-auto lg:max-h-none lg:overflow-visible lg:rounded-3xl lg:border lg:p-6 lg:shadow-card",
        desktop === "floating" && "lg:inset-x-auto lg:bottom-6 lg:left-1/2 lg:w-[28rem] lg:-translate-x-1/2 lg:rounded-3xl lg:border",
        className
      )}
    >
      <span aria-hidden="true" className={cn("mx-auto mb-3 block h-1.5 w-10 rounded-full bg-muted-foreground/30", desktop === "inline" && "lg:hidden")} />
      {children}
    </section>
  );
}

/** Bottom padding for a page while a sheet covers the lower part of a phone screen. */
export const bottomSheetSpacer = "pb-[22rem] lg:pb-0";
