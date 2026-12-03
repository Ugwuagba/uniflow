"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookMarked,
  BookOpen,
  FileSpreadsheet,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  X,
} from "lucide-react";
import { signOut } from "@/app/actions/auth";
import {
  NotificationBell,
  type CourseLinkOption,
} from "@/components/dashboard/NotificationBell";
import { BrandLogo } from "@/components/layout/BrandLogo";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import type { CurrentUserContext } from "@/lib/courses/queries";
import { cn } from "@/lib/utils";
import type { Notification, UserRole } from "@/types/database";

type NavIconName =
  | "overview"
  | "courses"
  | "gpa"
  | "results"
  | "textbooks";

interface NavItem {
  label: string;
  href: string;
  icon: NavIconName;
}

const ICONS: Record<NavIconName, typeof LayoutDashboard> = {
  overview: LayoutDashboard,
  courses: BookOpen,
  gpa: GraduationCap,
  results: FileSpreadsheet,
  textbooks: BookMarked,
};

const ROLE_NAV_ITEMS: Record<UserRole, NavItem[]> = {
  student: [
    { label: "Overview", href: "/student", icon: "overview" },
    { label: "My Courses", href: "/student/courses", icon: "courses" },
    { label: "GPA Tracker", href: "/student/gpa", icon: "gpa" },
  ],
  lecturer: [
    { label: "Overview", href: "/lecturer", icon: "overview" },
    { label: "My Courses", href: "/lecturer/courses", icon: "courses" },
    { label: "Results", href: "/lecturer/results", icon: "results" },
  ],
  admin: [
    { label: "Overview", href: "/lecturer", icon: "overview" },
    { label: "My Courses", href: "/lecturer/courses", icon: "courses" },
    { label: "Results", href: "/lecturer/results", icon: "results" },
  ],
  course_rep: [
    { label: "Overview", href: "/course-rep", icon: "overview" },
    { label: "My Courses", href: "/course-rep/courses", icon: "courses" },
    { label: "Textbook Ledger", href: "/course-rep/textbooks", icon: "textbooks" },
  ],
};

const ROLE_LABELS: Record<UserRole, string> = {
  student: "Student",
  lecturer: "Lecturer",
  course_rep: "Course Rep",
  admin: "Admin",
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "UF";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function isLinkActive(pathname: string, href: string): boolean {
  if (href === "/student" || href === "/lecturer" || href === "/course-rep") {
    return pathname === href;
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

interface SidebarContentProps {
  user: CurrentUserContext;
  navItems: NavItem[];
  pathname: string;
  initialNotifications: Notification[];
  courseLinks: CourseLinkOption[];
  fallbackHref: string;
  showNotificationBell?: boolean;
  onNavigate?: () => void;
}

function SidebarContent({
  user,
  navItems,
  pathname,
  initialNotifications,
  courseLinks,
  fallbackHref,
  showNotificationBell = false,
  onNavigate,
}: SidebarContentProps) {
  return (
    <div className="flex h-full flex-col justify-between bg-background">
      <div>
        <div className="flex h-16 items-center justify-between gap-2 border-b border-border px-5">
          <Link
            href={navItems[0]?.href ?? "/"}
            onClick={onNavigate}
            aria-label="UniFlow dashboard home"
            className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-maroon"
          >
            <BrandLogo size="sm" />
          </Link>
          {showNotificationBell ? (
            <NotificationBell
              userId={user.id}
              initialNotifications={initialNotifications}
              courseLinks={courseLinks}
              fallbackHref={fallbackHref}
              align="left"
            />
          ) : null}
        </div>

        <nav aria-label="Dashboard navigation" className="space-y-1 p-4">
          <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
            Workspace
          </p>
          {navItems.map((item) => {
            const Icon = ICONS[item.icon];
            const active = isLinkActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors",
                  active
                    ? "bg-brand-tint text-brand-maroon font-semibold border border-brand-border"
                    : "text-muted font-medium border border-transparent hover:bg-surface hover:text-foreground"
                )}
              >
                <Icon
                  className={cn(
                    "h-4 w-4 shrink-0",
                    active ? "text-brand-maroon" : "text-muted"
                  )}
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Bottom user profile card & sign out */}
      <div className="border-t border-border p-4">
        <div className="rounded-xl border border-border bg-surface p-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-maroon text-xs font-bold text-white">
              {getInitials(user.fullName)}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-foreground">
                {user.fullName}
              </p>
              <p className="truncate text-xs text-muted">{user.department}</p>
            </div>
          </div>

          <div className="mt-3 flex items-center justify-between gap-2">
            <Badge variant="maroon">{ROLE_LABELS[user.role]}</Badge>
            {user.matricNumber ? (
              <span className="truncate font-mono text-[11px] text-muted">
                {user.matricNumber}
              </span>
            ) : null}
          </div>

          <form action={signOut} className="mt-3">
            <Button
              type="submit"
              variant="secondary"
              size="sm"
              className="w-full"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}

export interface DashboardShellProps {
  user: CurrentUserContext;
  initialNotifications?: Notification[];
  courseLinks?: CourseLinkOption[];
  children: ReactNode;
}

/**
 * Responsive Light Mode dashboard app shell with fixed desktop sidebar and mobile slide-over drawer.
 */
export function DashboardShell({
  user,
  initialNotifications = [],
  courseLinks = [],
  children,
}: DashboardShellProps) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const navItems = ROLE_NAV_ITEMS[user.role] ?? ROLE_NAV_ITEMS.student;
  const dashboardFallbackHref = navItems[0]?.href ?? "/student";

  return (
    <div className="min-h-screen bg-surface text-foreground">
      {/* Desktop fixed left sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-border bg-background lg:block">
        <SidebarContent
          user={user}
          navItems={navItems}
          pathname={pathname}
          initialNotifications={initialNotifications}
          courseLinks={courseLinks}
          fallbackHref={dashboardFallbackHref}
          showNotificationBell
        />
      </aside>

      {/* Mobile top header bar */}
      <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-border bg-background/95 px-4 backdrop-blur-md lg:hidden">
        <Link
          href={navItems[0]?.href ?? "/"}
          aria-label="UniFlow dashboard home"
          className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-maroon"
        >
          <BrandLogo size="sm" />
        </Link>

        <div className="flex items-center gap-2">
          <NotificationBell
            userId={user.id}
            initialNotifications={initialNotifications}
            courseLinks={courseLinks}
            fallbackHref={dashboardFallbackHref}
            align="right"
          />

          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open navigation menu"
            aria-expanded={drawerOpen}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-background text-foreground transition-colors hover:bg-surface"
          >
            <Menu className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Mobile slide-over drawer */}
      {drawerOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            aria-hidden="true"
            onClick={() => setDrawerOpen(false)}
            className="fixed inset-0 bg-foreground/30 backdrop-blur-xs"
          />
          <div className="fixed inset-y-0 left-0 z-10 w-72 max-w-[85vw] border-r border-border bg-background shadow-xl">
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              aria-label="Close navigation menu"
              className="absolute right-3 top-3.5 inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-background text-foreground hover:bg-surface"
            >
              <X className="h-4 w-4" />
            </button>
            <SidebarContent
              user={user}
              navItems={navItems}
              pathname={pathname}
              initialNotifications={initialNotifications}
              courseLinks={courseLinks}
              fallbackHref={dashboardFallbackHref}
              onNavigate={() => setDrawerOpen(false)}
            />
          </div>
        </div>
      ) : null}

      {/* Main content area */}
      <div className="lg:pl-64">
        <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}

