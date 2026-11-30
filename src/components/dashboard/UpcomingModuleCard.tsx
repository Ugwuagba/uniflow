import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ArrowLeft } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";

export interface UpcomingModuleCardProps {
  badge: string;
  title: string;
  description: string;
  backHref: string;
  backLabel: string;
  icon: LucideIcon;
}

/**
 * Clean placeholder card for upcoming dashboard sub-routes.
 */
export function UpcomingModuleCard({
  badge,
  title,
  description,
  backHref,
  backLabel,
  icon: Icon,
}: UpcomingModuleCardProps) {
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <Badge variant="maroon">{badge}</Badge>
        <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground">
          {title}
        </h1>
      </div>

      <Card>
        <CardHeader>
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-brand-border bg-brand-tint text-brand-maroon">
            <Icon className="h-5 w-5" />
          </div>
          <CardTitle className="pt-3">Module Coming Soon</CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent>
          <Link
            href={backHref}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-maroon hover:underline"
          >
            <ArrowLeft className="h-4 w-4" />
            {backLabel}
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}

