"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { markNotificationsRead } from "@/backend/notifications/actions";
import type { AppNotification } from "@/shared/notifications";
import { cn } from "@/shared/utils";

const when = (iso: string) =>
  new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" }).format(new Date(iso));

/** Notices, newest first. Opening one marks it read. */
export function NotificationList({ items }: { items: AppNotification[] }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  return (
    <ul className="divide-y rounded-lg border bg-background shadow-card">
      {items.map((n) => (
        <li key={n.id}>
          <button
            type="button"
            onClick={() =>
              startTransition(async () => {
                if (!n.readAt) await markNotificationsRead([n.id]);
                router.push(n.link ?? "/dashboard");
              })
            }
            className={cn("flex w-full gap-3 p-4 text-left transition-colors hover:bg-muted", !n.readAt && "bg-primary/5")}
          >
            <span
              aria-hidden="true"
              className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.readAt ? "bg-transparent" : "bg-destructive")}
            />
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-semibold">
                  {n.title}
                  {!n.readAt && <span className="sr-only"> (unread)</span>}
                </span>
                <time className="text-xs text-muted-foreground" dateTime={n.createdAt}>
                  {when(n.createdAt)}
                </time>
              </span>
              {n.body && <span className="block text-sm text-muted-foreground">{n.body}</span>}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
