"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, Loader2 } from "lucide-react";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { getDashboardPathForRole, resolveUserRole } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/client";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackError = searchParams.get("error");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(
    callbackError === "auth_callback_failed"
      ? "Email verification or sign-in link expired. Please log in with your credentials."
      : null
  );
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !password) {
      setErrorMessage("Please enter both your email address and password.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (error || !data.user) {
        setErrorMessage(
          error?.message === "Invalid login credentials"
            ? "Invalid email or password. Please try again."
            : (error?.message ?? "Unable to sign in.")
        );
        return;
      }

      const role = await resolveUserRole(supabase, data.user);
      router.push(getDashboardPathForRole(role));
      router.refresh();
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Something went wrong while signing in. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <CardHeader className="space-y-1">
        <Badge variant="maroon" className="w-fit">
          Welcome Back
        </Badge>
        <CardTitle className="pt-1 text-xl">Log in to UniFlow</CardTitle>
        <CardDescription>
          Access your courses, live sessions, assignments, and grades.
        </CardDescription>
      </CardHeader>

      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {errorMessage ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-danger-border bg-danger-bg px-3.5 py-2.5 text-xs font-medium text-danger"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          ) : null}

          <Input
            label="Email Address"
            name="email"
            type="email"
            placeholder="adaeze.okafor@university.edu"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />

          <PasswordInput
            label="Password"
            name="password"
            placeholder="Enter your password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />

          <Button
            type="submit"
            variant="primary"
            size="md"
            disabled={loading}
            className="w-full"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Signing in...
              </>
            ) : (
              "Log In to Dashboard"
            )}
          </Button>
        </form>

        <p className="mt-5 text-center text-xs text-muted">
          Don&apos;t have an account?{" "}
          <Link
            href="/signup"
            className="font-semibold text-brand-maroon hover:underline"
          >
            Create one
          </Link>
        </p>
      </CardContent>
    </>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <CardContent className="py-12 text-center text-sm text-muted">
          Loading sign-in form...
        </CardContent>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
