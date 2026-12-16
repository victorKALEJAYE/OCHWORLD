import { DataLoadError } from "@/backend/db/errors";
import type { Enums } from "@/shared/database.types";
import { createClient } from "@/backend/db/server";
import { untyped } from "@/backend/db/untyped";

/** Organization members and open invitations. RLS and organization_team() limit what each role sees. */

export type TeamMember = {
  userId: string;
  name: string;
  email?: string;
  role: Enums<"org_role">;
  joinedAt: string;
};

export type PendingInvitation = {
  id: string;
  email: string;
  role: Enums<"org_role">;
  token: string;
  expiresAt: string;
  expired: boolean;
};

export async function getTeam(organizationId: string): Promise<TeamMember[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("organization_team", { org: organizationId });
  if (error) throw new DataLoadError("your team", error);
  return (data ?? []).map((m) => ({
    userId: m.user_id,
    name: m.full_name || "Unnamed member",
    email: m.email ?? undefined,
    role: m.role,
    joinedAt: m.joined_at,
  }));
}

/** Open invitations. Only owners and admins can read them (RLS); others get an empty list. */
export async function getPendingInvitations(organizationId: string): Promise<PendingInvitation[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("organization_invitations")
    .select("id, email, role, token, expires_at")
    .eq("organization_id", organizationId)
    .is("accepted_at", null)
    .order("created_at", { ascending: false });
  if (error) throw new DataLoadError("invitations", error);
  const now = Date.now();
  return data.map((i) => ({
    id: i.id,
    email: i.email,
    role: i.role,
    token: i.token,
    expiresAt: i.expires_at,
    expired: new Date(i.expires_at).getTime() < now,
  }));
}

/** Whether agents only work on listings assigned to them (migration 26). False if unknown. */
export async function getAgentRestriction(organizationId: string): Promise<boolean> {
  const { data, error } = await untyped(await createClient())
    .from("organizations")
    .select("restrict_agents_to_assigned")
    .eq("id", organizationId)
    .maybeSingle();
  if (error) {
    console.error("getAgentRestriction failed", error);
    return false;
  }
  return (data as { restrict_agents_to_assigned?: boolean } | null)?.restrict_agents_to_assigned === true;
}
