import type { SupabaseClient, User as SupabaseAuthUser } from "@supabase/supabase-js";
import type { Database, UserRole } from "@/types/database";

const VALID_ROLES: ReadonlySet<string> = new Set([
  "student",
  "lecturer",
  "course_rep",
  "admin",
]);

/**
 * Normalizes an arbitrary role string into a valid UserRole, defaulting to "student".
 */
export function normalizeUserRole(role?: string | null): UserRole {
  const normalized = role?.trim().toLowerCase();
  if (normalized && VALID_ROLES.has(normalized)) {
    return normalized as UserRole;
  }
  return "student";
}

/**
 * Maps a UniFlow role to its primary dashboard route.
 */
export function getDashboardPathForRole(role?: string | null): string {
  switch (normalizeUserRole(role)) {
    case "lecturer":
    case "admin":
      return "/lecturer";
    case "course_rep":
      return "/course-rep";
    case "student":
    default:
      return "/student";
  }
}

/**
 * Resolves a user's authoritative role from public.users, falling back to auth metadata.
 */
export async function resolveUserRole(
  supabase: SupabaseClient<Database>,
  authUser: SupabaseAuthUser
): Promise<UserRole> {
  const { data } = await supabase
    .from("users")
    .select("role")
    .eq("id", authUser.id)
    .maybeSingle();

  const metadataRole =
    typeof authUser.user_metadata?.role === "string"
      ? authUser.user_metadata.role
      : null;

  return normalizeUserRole(data?.role ?? metadataRole);
}

