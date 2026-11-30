import Link from "next/link";
import { BrandLogo } from "@/components/layout/BrandLogo";

/**
 * Public landing page footer with logo, tagline, quick links, and copyright.
 */
export function LandingFooter() {
  return (
    <footer className="border-t border-border bg-surface">
      <div className="mx-auto flex max-w-6xl flex-col justify-between gap-8 px-4 py-10 sm:px-6 md:flex-row md:items-center">
        <div className="space-y-2">
          <BrandLogo size="sm" />
          <p className="text-sm font-medium text-muted">
            Learn &bull; Submit &bull; Track &bull; Thrive
          </p>
        </div>

        <nav
          aria-label="Footer navigation"
          className="flex flex-wrap items-center gap-6 text-sm font-medium text-muted"
        >
          <a href="#features" className="transition-colors hover:text-foreground">
            Features
          </a>
          <Link href="/login" className="transition-colors hover:text-foreground">
            Login
          </Link>
          <Link
            href="/signup"
            className="transition-colors hover:text-brand-maroon"
          >
            Sign Up
          </Link>
        </nav>

        <p className="text-xs text-muted">
          &copy; 2026 UniFlow. All rights reserved.
        </p>
      </div>
    </footer>
  );
}

