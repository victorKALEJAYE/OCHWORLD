"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, Loader2, LockKeyhole, Mail } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { IconField } from "@/components/auth/auth-shell";
import { FormAlert, type AlertState } from "@/components/auth/form-alert";
import { FormField } from "@/components/auth/form-field";
import { OAuthButtons, OrDivider } from "@/components/auth/oauth-buttons";
import { PasswordInput } from "@/components/auth/password-input";
import { createClient } from "@/client/supabase";
import { friendlyAuthError } from "@/shared/auth/errors";
import { signInSchema, type SignInValues } from "@/shared/validation/auth";

export function SignInForm({ next, initialError }: { next: string; initialError?: string }) {
  const router = useRouter();
  const [alert, setAlert] = React.useState<AlertState>(initialError ? { type: "error", message: initialError } : null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignInValues>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: "", password: "" },
  });

  async function onSubmit(values: SignInValues) {
    setAlert(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithPassword(values);
      if (error) throw error;
      router.replace(next);
      router.refresh();
    } catch (err) {
      setAlert({ type: "error", message: friendlyAuthError(err) });
    }
  }

  // The heading ("Welcome back") is in the photo band of <AuthShell>; this is the card.
  return (
    <div className="space-y-5">
      <OAuthButtons next={next} disabled={isSubmitting} onError={(message) => setAlert({ type: "error", message })} long />
      <OrDivider />

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        <FormAlert state={alert} />

        <FormField id="email" label="Email address" error={errors.email?.message}>
          <IconField icon={<Mail className="size-[1.1rem]" aria-hidden="true" />}>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              aria-invalid={!!errors.email}
              aria-describedby={errors.email ? "email-error" : undefined}
              {...register("email")}
            />
          </IconField>
        </FormField>

        <FormField
          id="password"
          label="Password"
          error={errors.password?.message}
          action={
            <Link href="/forgot-password" className="link text-xs">
              Forgot password?
            </Link>
          }
        >
          <IconField icon={<LockKeyhole className="size-[1.1rem]" aria-hidden="true" />}>
            <PasswordInput
              id="password"
              autoComplete="current-password"
              placeholder="Enter your password"
              aria-invalid={!!errors.password}
              aria-describedby={errors.password ? "password-error" : undefined}
              {...register("password")}
            />
          </IconField>
        </FormField>

        <Button type="submit" variant="primary" size="lg" className="h-12 w-full rounded-xl text-base" disabled={isSubmitting}>
          {isSubmitting ? <Loader2 className="animate-spin" /> : null}
          {isSubmitting ? "Signing in…" : "Sign in"}
          {!isSubmitting && <ArrowRight />}
        </Button>
      </form>

      <p className="text-center text-sm text-muted-foreground">
        New to OCHWORLD?{" "}
        <Link href={next === "/dashboard" ? "/sign-up" : `/sign-up?next=${encodeURIComponent(next)}`} className="link font-semibold">
          Create an account
        </Link>
      </p>
    </div>
  );
}
