"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { cn } from "@/shared/utils";

type PickerSheetProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  /** Short line under the title. */
  hint?: string;
  children: React.ReactNode;
  /** Pinned under the content (e.g. a Done button). */
  footer?: React.ReactNode;
};

/**
 * A chooser that opens over the page: a sheet rising from the bottom on phones,
 * a centred dialog on laptops. Escape, the close button or a tap outside close
 * it; focus moves into it and back to what opened it. One short slide, none
 * when the visitor prefers reduced motion.
 */
export function PickerSheet({ open, onClose, title, hint, children, footer }: PickerSheetProps) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close.current();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      opener?.focus?.();
    };
  }, [open]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center lg:items-center lg:p-6">
      <button type="button" aria-label="Close" tabIndex={-1} onClick={onClose} className="absolute inset-0 bg-black/50 duration-200 animate-in fade-in motion-reduce:animate-none" />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={cn(
          "relative flex max-h-[88dvh] w-full flex-col rounded-t-3xl bg-background shadow-[0_-12px_32px_-12px_rgb(0_0_0/0.3)] outline-none",
          "duration-300 animate-in slide-in-from-bottom-8 fade-in motion-reduce:animate-none",
          "lg:max-h-[85vh] lg:max-w-lg lg:rounded-3xl lg:shadow-card"
        )}
      >
        <span aria-hidden="true" className="mx-auto mt-2 block h-1.5 w-10 rounded-full bg-muted-foreground/30 lg:hidden" />
        <div className="flex items-start justify-between gap-3 px-5 pb-3 pt-3 lg:px-6 lg:pt-6">
          <div>
            <h2 className="font-display text-xl font-bold">{title}</h2>
            {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
          </div>
          <button type="button" onClick={onClose} className="grid size-9 shrink-0 place-items-center rounded-full hover:bg-muted" aria-label={`Close ${title}`}>
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>
        <div className={cn("min-h-0 flex-1 overflow-y-auto px-5 lg:px-6", footer ? "pb-4" : "pb-[calc(1.25rem+env(safe-area-inset-bottom))] lg:pb-6")}>{children}</div>
        {footer && <div className="border-t px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 lg:px-6 lg:pb-6">{footer}</div>}
      </div>
    </div>
  );
}
