import { NextResponse, type NextRequest } from "next/server";
import { getDashboardPathForRole } from "@/lib/auth/roles";
import { updateSession } from "@/lib/supabase/middleware";

const ROLE_SCOPED_PREFIXES = ["/student", "/lecturer", "/course-rep"] as const;
const PROTECTED_PREFIXES = [
  ...ROLE_SCOPED_PREFIXES,
  "/courses",
] as const;
const AUTH_PREFIXES = ["/login", "/signup"] as const;

function matchesPrefix(pathname: string, prefixes: readonly string[]): boolean {
  return prefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

function redirectWithSessionCookies(
  targetPath: string,
  request: NextRequest,
  supabaseResponse: NextResponse
) {
  const redirectUrl = request.nextUrl.clone();
  redirectUrl.pathname = targetPath;
  redirectUrl.search = "";

  const redirectResponse = NextResponse.redirect(redirectUrl);
  supabaseResponse.cookies.getAll().forEach((cookie) => {
    redirectResponse.cookies.set(cookie);
  });

  return redirectResponse;
}

/**
 * Next.js 16 Proxy: refreshes Supabase auth cookies and enforces role-based route protection.
 */
export async function proxy(request: NextRequest) {
  const { supabaseResponse, user, role } = await updateSession(request);
  const { pathname } = request.nextUrl;

  const isProtectedRoute = matchesPrefix(pathname, PROTECTED_PREFIXES);
  const isRoleScopedRoute = matchesPrefix(pathname, ROLE_SCOPED_PREFIXES);
  const isAuthRoute = matchesPrefix(pathname, AUTH_PREFIXES);

  if (!user && isProtectedRoute) {
    return redirectWithSessionCookies("/login", request, supabaseResponse);
  }

  if (user) {
    const dashboardPath = getDashboardPathForRole(role);

    if (isAuthRoute) {
      return redirectWithSessionCookies(
        dashboardPath,
        request,
        supabaseResponse
      );
    }

    const isAllowedCourseRepGpa =
      role === "course_rep" && matchesPrefix(pathname, ["/student/gpa"]);

    if (
      isRoleScopedRoute &&
      !isAllowedCourseRepGpa &&
      !matchesPrefix(pathname, [dashboardPath])
    ) {
      return redirectWithSessionCookies(
        dashboardPath,
        request,
        supabaseResponse
      );
    }
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
