import { Suspense, type ReactNode } from "react";
import { DashboardShell } from "@/components/dashboard/DashboardShell";
import { requireCurrentUserContext } from "@/lib/courses/queries";

async function AuthenticatedDashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  const { supabase, user } = await requireCurrentUserContext();

  const { count: unreadCount } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .eq("is_read", false);

  return (
    <DashboardShell user={user} unreadNotifications={unreadCount ?? 0}>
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

