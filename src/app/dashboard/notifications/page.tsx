import type { Metadata } from "next";
import { Bell } from "lucide-react";
import { DashboardPageHeader } from "@/frontend/components/dashboard/page-header";
import { EmptyState } from "@/frontend/components/feedback/empty-state";
import { ErrorState } from "@/frontend/components/feedback/error-state";
import { NotificationList } from "@/frontend/components/notifications/notification-list";
import { Button } from "@/frontend/components/ui/button";
import { requireOnboardedAccount } from "@/backend/auth/account";
import { markAllNotificationsRead } from "@/backend/notifications/actions";
import { deliveryConfigured } from "@/backend/notifications/delivery";
import { getMyNotifications, getOutboxSummary } from "@/backend/notifications/queries";
import type { AppNotification, OutboxSummary } from "@/shared/notifications";

export const metadata: Metadata = { title: "Notifications" };

/** The signed-in person's notices. The OCHWORLD team also sees how emails are going. */
export default async function NotificationsPage() {
  const account = await requireOnboardedAccount("/dashboard/notifications");
  let items: AppNotification[] | null = null;
  let summary: OutboxSummary | null = null;
  let failed = false;
  try {
    [items, summary] = await Promise.all([getMyNotifications(), account.isPlatformAdmin ? getOutboxSummary() : Promise.resolve(null)]);
  } catch (error) {
    console.error(error);
    failed = true;
  }
  const unread = items?.filter((n) => !n.readAt).length ?? 0;

  return (
    <>
      <DashboardPageHeader
        title="Notifications"
        description="Bookings, trips, enquiries, ads and verification. We also email you each one."
      />

      {account.isPlatformAdmin && (
        <div className="mb-6 rounded-lg border bg-background p-4 text-sm shadow-card">
          <p className="font-semibold">Email</p>
          {!deliveryConfigured() ? (
            <p className="text-muted-foreground">
              Email isn&apos;t switched on yet (RESEND_API_KEY, EMAIL_FROM and the server token are needed). Notices still appear here; emails wait in the
              queue and go out once it is.
            </p>
          ) : (
            <p className="text-muted-foreground">Email is on.</p>
          )}
          {summary && (
            <p>
              Waiting: {summary.waiting} · Sent today: {summary.sentToday} · Given up: {summary.failed}
            </p>
          )}
        </div>
      )}

      {failed ? (
        <ErrorState className="bg-background" />
      ) : !items ? (
        <EmptyState icon={Bell} title="Notifications are coming soon" />
      ) : items.length === 0 ? (
        <EmptyState icon={Bell} title="Nothing yet" description="We'll let you know here when something changes." className="bg-background" />
      ) : (
        <div className="space-y-3">
          {unread > 0 && (
            <form action={markAllNotificationsRead} className="flex justify-end">
              <Button type="submit" size="sm" variant="outline">
                Mark all as read ({unread})
              </Button>
            </form>
          )}
          <NotificationList items={items} />
        </div>
      )}
    </>
  );
}
