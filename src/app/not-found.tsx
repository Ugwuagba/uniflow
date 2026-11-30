import Link from "next/link";
import { ArrowLeft, Compass } from "lucide-react";
import { BrandLogo } from "@/components/layout/BrandLogo";
import { Badge } from "@/components/ui/Badge";
import { buttonVariants } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";

export default function NotFoundPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-surface px-4 py-12 text-foreground">
      <div className="flex w-full max-w-md flex-col items-center space-y-6">
        <Link
          href="/"
          aria-label="UniFlow home"
          className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-maroon focus-visible:ring-offset-2"
        >
          <BrandLogo size="md" />
        </Link>

        <Card className="w-full text-center">
          <CardHeader className="space-y-2">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-brand-border bg-brand-tint text-brand-maroon">
              <Compass className="h-6 w-6" />
            </div>
            <div className="flex justify-center pt-1">
              <Badge variant="maroon">404 &bull; Page Not Found</Badge>
            </div>
            <CardTitle className="text-2xl">
              This page isn&apos;t on the timetable
            </CardTitle>
            <CardDescription>
              The link may have moved or expired. Head back to UniFlow to
              continue to your courses.
            </CardDescription>
          </CardHeader>

          <CardContent className="flex justify-center pb-6">
            <Link
              href="/"
              className={buttonVariants({ variant: "primary", size: "md" })}
            >
              <ArrowLeft className="h-4 w-4" />
              Back to UniFlow Home
            </Link>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}

