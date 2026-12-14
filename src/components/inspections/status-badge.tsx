import { PAYMENT_LABELS, STATUS_LABELS, type InspectionPaymentStatus, type InspectionStatus } from "@/shared/inspections/types";
import { cn } from "@/shared/utils";

const STATUS_STYLE: Record<InspectionStatus, string> = {
  held: "bg-primary/15 text-primary-ink",
  confirmed: "bg-success/15 text-success",
  completed: "bg-muted text-foreground",
  no_show: "bg-destructive/10 text-destructive",
  cancelled: "bg-muted text-muted-foreground",
  expired: "bg-muted text-muted-foreground",
};

export function InspectionStatusBadge({ status, className }: { status: InspectionStatus; className?: string }) {
  return (
    <span className={cn("inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold", STATUS_STYLE[status], className)}>
      {STATUS_LABELS[status]}
    </span>
  );
}

export function PaymentBadge({ status }: { status: InspectionPaymentStatus }) {
  return (
    <span
      className={cn(
        "inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold",
        status === "paid" && "border-success/40 text-success",
        status === "refund_due" && "border-destructive/40 text-destructive"
      )}
    >
      {PAYMENT_LABELS[status]}
    </span>
  );
}
