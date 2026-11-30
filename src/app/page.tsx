import { CtaBanner } from "@/components/landing/CtaBanner";
import { FeaturesBentoGrid } from "@/components/landing/FeaturesBentoGrid";
import { HeroSection } from "@/components/landing/HeroSection";
import { LandingFooter } from "@/components/landing/LandingFooter";
import { LandingNavbar } from "@/components/landing/LandingNavbar";
import { RoleValueProps } from "@/components/landing/RoleValueProps";

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <LandingNavbar />
      <main className="flex-1">
        <HeroSection />
        <RoleValueProps />
        <FeaturesBentoGrid />
        <CtaBanner />
      </main>
      <LandingFooter />
    </div>
  );
}
