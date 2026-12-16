import type { SupabaseClient } from "@supabase/supabase-js";
import type { TypedSupabaseClient } from "@/backend/db/server";

/**
 * Tables and functions from migration 13 onward are not in the
 * hand-written database.types.ts yet, so this module talks to them through an
 * untyped client; callers map rows into typed view models. Remove once the
 * database types are generated (see docs/architecture.md, "Known gaps").
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function untyped(client: TypedSupabaseClient): SupabaseClient<any, "public", any> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return client as unknown as SupabaseClient<any, "public", any>;
}
