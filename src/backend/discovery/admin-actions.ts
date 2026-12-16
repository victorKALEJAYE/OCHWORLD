"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/backend/db/server";
import { untyped } from "@/backend/db/untyped";
import { RANKING_FORM_DEFAULTS, rankingSettingsSchema, toRankingRow } from "@/shared/ranking/settings";

/**
 * Ranking settings (platform admins). RLS and column grants (migrations 18
 * and 19) let only platform admins update the single row; a trigger bumps
 * the version and records who changed it.
 */
export type RankingFormState = { status: "idle" } | { status: "success"; message: string } | { status: "error"; message: string };

const PAGE = "/dashboard/operations/ranking";

async function save(row: ReturnType<typeof toRankingRow>): Promise<RankingFormState> {
  const db = untyped(await createClient());
  const { data, error } = await db.from("ranking_settings").update(row).eq("id", true).select("version");
  if (error || !data?.length) {
    if (error) console.error("saveRankingSettings failed", error);
    return {
      status: "error",
      message: error?.code === "42501" || !data?.length ? "Only the OCHWORLD team can change this." : "We couldn't save the settings. Please try again.",
    };
  }
  revalidatePath(PAGE);
  revalidatePath("/");
  revalidatePath("/properties");
  return { status: "success", message: `Saved as version ${(data[0] as { version: number }).version}. New page views use it straight away.` };
}

export async function saveRankingSettings(_p: RankingFormState, f: FormData): Promise<RankingFormState> {
  const parsed = rankingSettingsSchema.safeParse(Object.fromEntries(f.entries()));
  if (!parsed.success) {
    return { status: "error", message: parsed.error.issues[0]?.message.startsWith("At least") ? parsed.error.issues[0].message : "Please check the numbers: one is outside the allowed range." };
  }
  return save(toRankingRow(parsed.data));
}

export async function resetRankingSettings(_p: RankingFormState): Promise<RankingFormState> {
  return save(toRankingRow(RANKING_FORM_DEFAULTS));
}
