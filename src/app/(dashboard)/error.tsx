"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowLeft, RotateCcw } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    if (process.env.NODE_ENV === "development") {
      console.error("Dashboard route error:", error);
    }
  }, [error]);

  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4 py-12">
      <Card className="w-full max-w-md border-border bg-background">
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full border border-danger-border bg-danger-bg text-danger">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <CardTitle className="text-xl">Something went wrong</CardTitle>
          <CardDescription>
            We couldn&apos;t load this page right now &mdash; it may be a
            temporary campus network drop.
          </CardDescription>
        </CardHeader>

        <CardContent className="flex flex-col gap-2.5 sm:flex-row sm:justify-center">
          <Button type="button" variant="primary" onClick={() => reset()}>
            <RotateCcw className="h-4 w-4" />
            Try Again
          </Button>
          <Link
            href="/"
            className={buttonVariants({ variant: "secondary", size: "md" })}
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Overview
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}

