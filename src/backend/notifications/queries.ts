import { createClient } from "@/backend/db/server";
import { DataLoadError } from "@/backend/db/errors";
import { untyped } from "@/backend/db/untyped";
import type { AppNotification, OutboxSummary } from "@/shared/notifications";

/** Error codes meaning "migration 23 isn't applied to this database yet". */
export const NOTIFICATIONS_NOT_YET = new Set(["42P01", "42703", "42883", "PGRST202", "PGRST205"]);

type Row = { id: string; kind: string; title: string; body: string | null; link: string | null; read_at: string | null; created_at: string };

/** The signed-in person's latest notices (RLS: only their own). Null before migration 23. */
export async function getMyNotifications(limit = 50): Promise<AppNotification[] | null> {
  const { data, error } = await untyped(await createClient())
    .from("notifications")
    .select("id, kind, title, body, link, read_at, created_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) {
    if (NOTIFICATIONS_NOT_YET.has(error.code)) return null;
    throw new DataLoadError("notifications", error);
  }
  return (data as Row[]).map((r) => ({
    id: r.id,
    kind: r.kind,
    title: r.title,
    body: r.body ?? undefined,
    link: r.link ?? undefined,
    readAt: r.read_at ?? undefined,
    createdAt: r.created_at,
  }));
}

/** Unread count for the header bell. 0 on any problem: the header must never fail. */
export async function getUnreadCount(): Promise<number> {
  const { count, error } = await untyped(await createClient())
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .is("read_at", null);
  if (error) {
    if (!NOTIFICATIONS_NOT_YET.has(error.code)) console.error("unread count failed", error);
    return 0;
  }
  return count ?? 0;
}

/** For the OCHWORLD team: how the email queue is doing. */
export async function getOutboxSummary(): Promise<OutboxSummary | null> {
  const { data, error } = await untyped(await createClient()).rpc("notification_outbox_summary");
  if (error) {
    if (!NOTIFICATIONS_NOT_YET.has(error.code)) console.error("outbox summary failed", error);
    return null;
  }
  const r = (Array.isArray(data) ? data[0] : data) as { waiting: number; sent_today: number; failed: number } | null;
  return r ? { waiting: r.waiting, sentToday: r.sent_today, failed: r.failed } : null;
}
