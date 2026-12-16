"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/backend/db/server";
import { untyped } from "@/backend/db/untyped";

/** Marks the signed-in person's notices read: all of them, or the ids given. */
export async function markNotificationsRead(ids?: string[]): Promise<void> {
  const parsed = z.array(z.string().uuid()).max(100).optional().safeParse(ids);
  if (!parsed.success) return;
  const { error } = await untyped(await createClient()).rpc("mark_notifications_read", { p_ids: parsed.data ?? null });
  if (error) console.error("markNotificationsRead failed", error);
  revalidatePath("/", "layout");
}

export async function markAllNotificationsRead(): Promise<void> {
  await markNotificationsRead();
}
