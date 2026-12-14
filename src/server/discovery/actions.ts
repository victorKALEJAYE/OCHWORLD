"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { AREA_COOKIE, areaChoiceSchema } from "@/shared/validation/discovery";
import { getAreas } from "./queries";

export type AreaChoiceResult = { status: "ok" } | { status: "error" };

/**
 * Remembers the visitor's area for discovery, or forgets it ("").
 * Only an area slug arrives here: "use my location" picks the nearest area in
 * the browser, so coordinates never reach the server (ADR-0001).
 */
export async function chooseArea(slug: string): Promise<AreaChoiceResult> {
  const parsed = areaChoiceSchema.safeParse(slug);
  if (!parsed.success) return { status: "error" };
  const store = await cookies();
  if (parsed.data === "") {
    store.delete(AREA_COOKIE);
  } else {
    const areas = await getAreas().catch(() => []);
    if (!areas.some((a) => a.slug === parsed.data)) return { status: "error" };
    store.set(AREA_COOKIE, parsed.data, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 180,
    });
  }
  revalidatePath("/");
  return { status: "ok" };
}
