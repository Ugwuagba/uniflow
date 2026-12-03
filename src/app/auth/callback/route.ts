import { NextResponse } from "next/server";
import { getDashboardPathForRole, resolveUserRole } from "@/lib/auth/roles";
import { syncUserProfileFromAuth } from "@/lib/auth/sync-profile";
import { createClient } from "@/lib/supabase/server";

/**
 * Exchanges a Supabase OAuth or email verification code for an authenticated session cookie.
 */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const nextParam = searchParams.get("next");

  if (!code) {
    return NextResponse.redirect(`${origin}/login?error=auth_callback_failed`);
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);

  if (error) {
    return NextResponse.redirect(`${origin}/login?error=auth_callback_failed`);
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  let destination = "/login";
  if (user) {
    await syncUserProfileFromAuth(supabase, user);
    if (nextParam && nextParam.startsWith("/") && !nextParam.startsWith("//")) {
      destination = nextParam;
    } else {
      const role = await resolveUserRole(supabase, user);
      destination = getDashboardPathForRole(role);
    }
  }

  const forwardedHost = request.headers.get("x-forwarded-host");
  const isLocalEnv = process.env.NODE_ENV === "development";

  if (!isLocalEnv && forwardedHost) {
    return NextResponse.redirect(`https://${forwardedHost}${destination}`);
  }

  return NextResponse.redirect(`${origin}${destination}`);
}

