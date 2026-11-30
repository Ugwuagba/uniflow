"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/utils";

export interface CopyJoinCodeButtonProps {
  joinCode: string;
  className?: string;
}

/**
 * Copyable join code pill with temporary "Copied!" feedback.
 */
export function CopyJoinCodeButton({
  joinCode,
  className,
}: CopyJoinCodeButtonProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(joinCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={`Copy join code ${joinCode}`}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-maroon",
        copied
          ? "border-success-border bg-success-bg text-success"
          : "border-brand-border bg-brand-tint text-brand-maroon hover:bg-brand-maroon hover:text-white",
        className
      )}
    >
      <span className="font-mono font-semibold tracking-wider">{joinCode}</span>
      {copied ? (
        <>
          <Check className="h-3 w-3" />
          <span>Copied!</span>
        </>
      ) : (
        <>
          <Copy className="h-3 w-3" />
          <span>Copy Code</span>
        </>
      )}
    </button>
  );
}

