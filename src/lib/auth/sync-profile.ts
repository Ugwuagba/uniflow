import type { User as SupabaseAuthUser } from "@supabase/supabase-js";
import { normalizeUserRole } from "@/lib/auth/roles";
import { normalizeRepRank } from "@/lib/constants/academics";
import { createAdminClient } from "@/lib/supabase/admin";
import type { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";

/**
 * Ensures the authenticated user's public.users row has role, rep_rank, department,
 * level, and matric_number synced from auth user metadata when available.
 */
export async function syncUserProfileFromAuth(
  supabase: Awaited<ReturnType<typeof createClient>>,
  authUser: SupabaseAuthUser
): Promise<void> {
  const client = process.env.SUPABASE_SERVICE_ROLE_KEY
    ? createAdminClient()
    : supabase;

  const meta = authUser.user_metadata ?? {};
  const metaRole =
    typeof meta.role === "string" ? normalizeUserRole(meta.role) : "student";
  const metaRepRank =
    metaRole === "course_rep" && typeof meta.rep_rank === "string"
      ? normalizeRepRank(meta.rep_rank)
      : null;
  const metaDept =
    typeof meta.department === "string" && meta.department.trim()
      ? meta.department.trim()
      : null;
  const metaLevel =
    typeof meta.level === "string" && meta.level.trim()
      ? meta.level.trim()
      : null;
  const metaMatric =
    typeof meta.matric_number === "string" && meta.matric_number.trim()
      ? meta.matric_number.trim().toUpperCase()
      : null;
  const metaPhone =
    typeof meta.phone_whatsapp === "string" && meta.phone_whatsapp.trim()
      ? meta.phone_whatsapp.trim()
      : null;
  const metaName =
    (typeof meta.full_name === "string" && meta.full_name.trim()) ||
    authUser.email?.split("@")[0] ||
    "UniFlow User";

  const { data: existing } = await client
    .from("users")
    .select("id, role, rep_rank, department, level, matric_number")
    .eq("id", authUser.id)
    .maybeSingle();

  if (!existing) {
    await client.from("users").insert({
      id: authUser.id,
      full_name: metaName,
      email: authUser.email ?? "",
      phone_whatsapp: metaPhone,
      matric_number: metaMatric,
      role: metaRole,
      rep_rank: metaRepRank,
      department: metaDept,
      level: metaLevel,
    });
    return;
  }

  const patch: Database["public"]["Tables"]["users"]["Update"] = {};
  if (!existing.department && metaDept) patch.department = metaDept;
  if (!existing.level && metaLevel) patch.level = metaLevel;
  if (!existing.matric_number && metaMatric) patch.matric_number = metaMatric;
  if (
    (existing.role === "course_rep" || metaRole === "course_rep") &&
    !existing.rep_rank &&
    metaRepRank
  ) {
    patch.rep_rank = metaRepRank;
  }

  if (Object.keys(patch).length > 0) {
    await client.from("users").update(patch).eq("id", authUser.id);
  }
}
