import { Suspense, type ReactNode } from "react";
import { DashboardShell } from "@/components/dashboard/DashboardShell";
import { requireCurrentUserContext } from "@/lib/courses/queries";

async function AuthenticatedDashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  const { supabase, user } = await requireCurrentUserContext();

  const [{ data: notifications }, { data: courses }] = await Promise.all([
    supabase
      .from("notifications")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(15),
    supabase
      .from("courses")
      .select("id, course_code")
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  return (
    <DashboardShell
      user={user}
      initialNotifications={notifications ?? []}
      courseLinks={courses ?? []}
    >
      {children}
    </DashboardShell>
  );
}

export default function DashboardLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen bg-surface text-foreground">
          <div className="hidden w-64 border-r border-border bg-background lg:block" />
          <div className="flex-1 p-6">{children}</div>
        </div>
      }
    >
      <AuthenticatedDashboardLayout>{children}</AuthenticatedDashboardLayout>
    </Suspense>
  );
}

