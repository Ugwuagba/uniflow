import Image from "next/image";
import { cn } from "@/lib/utils";

export type BrandLogoSize = "sm" | "md" | "lg";

export interface BrandLogoProps {
  size?: BrandLogoSize;
  className?: string;
}

const sizeMap: Record<
  BrandLogoSize,
  { width: number; height: number; className: string }
> = {
  sm: { width: 112, height: 32, className: "h-8 w-auto" },
  md: { width: 148, height: 42, className: "h-10 w-auto" },
  lg: { width: 196, height: 56, className: "h-14 w-auto" },
};

export function BrandLogo({ size = "md", className }: BrandLogoProps) {
  const dimensions = sizeMap[size];

  return (
    <Image
      src="/brand/UniFlow_original_logo_transparent.png"
      alt="UniFlow — Learn • Submit • Track • Thrive"
      width={dimensions.width}
      height={dimensions.height}
      priority
      className={cn(dimensions.className, "object-contain", className)}
    />
  );
}

