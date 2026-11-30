import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { Card, CardContent } from "@/components/ui/Card";

export interface StatCardProps {
  label: string;
  value: string | number;
  helper?: string;
  icon: LucideIcon;
  href?: string;
}

/**
 * Compact metric card for dashboard overview quick stats.
 */
export function StatCard({
  label,
  value,
  helper,
  icon: Icon,
  href,
}: StatCardProps) {
  const card = (
    <Card
      className={
        href
          ? "transition-all hover:border-brand-border hover:shadow-[0_6px_20px_-6px_rgba(139,0,0,0.12)]"
          : undefined
      }
    >
      <CardContent className="flex items-start justify-between gap-4 p-5">
        <div className="space-y-1">
          <p className="text-xs font-medium text-muted">{label}</p>
          <p className="font-heading text-2xl font-bold tracking-tight text-foreground">
            {value}
          </p>
          {helper ? <p className="text-xs text-muted">{helper}</p> : null}
        </div>
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-brand-border bg-brand-tint text-brand-maroon">
          <Icon className="h-5 w-5" />
        </div>
      </CardContent>
    </Card>
  );

  if (href) {
    return (
      <Link
        href={href}
        className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-maroon"
      >
        {card}
      </Link>
    );
  }

  return card;
}

