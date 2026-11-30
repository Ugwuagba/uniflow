import Link from "next/link";
import { BrandLogo } from "@/components/layout/BrandLogo";
import { Card } from "@/components/ui/Card";

export default function AuthLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-surface px-4 py-10">
      <div className="flex w-full max-w-md flex-col items-center space-y-6">
        <Link
          href="/"
          aria-label="Back to UniFlow home"
          className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-maroon focus-visible:ring-offset-2"
        >
          <BrandLogo size="md" />
        </Link>

        <Card className="w-full border-border bg-background shadow-[0_8px_30px_-12px_rgba(17,24,39,0.1)]">
          {children}
        </Card>
      </div>
    </main>
  );
}

