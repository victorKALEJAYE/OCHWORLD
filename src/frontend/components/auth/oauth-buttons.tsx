"use client";

import * as React from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/frontend/components/ui/button";
import { AppleIcon, GoogleIcon } from "@/frontend/components/icons";
import { createClient, getSiteUrl } from "@/frontend/client/supabase";
import { friendlyAuthError } from "@/shared/auth/errors";
import type { SocialProvider } from "@/shared/auth/providers";
import { cn } from "@/shared/utils";
import Link from "next/link";

const BUTTONS: { id: SocialProvider; label: string; Icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "google", label: "Google", Icon: GoogleIcon },
  { id: "apple", label: "Apple", Icon: AppleIcon },
];

type OAuthButtonsProps = {
  /** Services switched on in Supabase; with none, nothing is shown. */
  providers: SocialProvider[];
  next?: string;
  disabled?: boolean;
  onError: (message: string) => void;
  /** "Continue with Google" instead of "Google" (when there is room). */
  long?: boolean;
  dividerLabel?: string;
};

/** Google and Apple buttons with the "or use email" divider under them. */
export function OAuthButtons({ providers, next = "/dashboard", disabled, onError, long = false, dividerLabel }: OAuthButtonsProps) {
  const [pending, setPending] = React.useState<SocialProvider | null>(null);

  async function signInWith(provider: SocialProvider) {
    setPending(provider);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithOAuth({
        provider,
        options: { redirectTo: `${getSiteUrl()}/auth/callback?next=${encodeURIComponent(next)}` },
      });
      if (error) throw error;
      // On success the browser leaves for Google/Apple, so keep the spinner.
    } catch (err) {
      onError(friendlyAuthError(err));
      setPending(null);
    }
  }

  const shown = BUTTONS.filter((b) => providers.includes(b.id));
  if (shown.length === 0) return null;

  return (
    <div className="space-y-4">
      <div className={cn("grid min-w-0 gap-3", shown.length > 1 && "grid-cols-2")}>
        {shown.map(({ id, label, Icon }) => (
          <Button
            key={id}
            type="button"
            variant="outline"
            size="lg"
            className="h-12 w-full min-w-0 gap-1 overflow-hidden rounded-xl px-2 text-sm"
            disabled={disabled || pending !== null}
            onClick={() => signInWith(id)}
          >
            {pending === id ? <Loader2 className="animate-spin" /> : <Icon className="size-5" />}
            {(long || shown.length === 1) && <span className={cn("min-w-0 truncate", shown.length > 1 && "hidden min-[480px]:inline")}>Continue with</span>}
            <span className="min-w-0 truncate">{label}</span>
          </Button>
        ))}
      </div>
      {/* These buttons can create an account, so they carry the agreement the sign-up form asks for. */}
      <p className="text-center text-xs text-muted-foreground">
        By continuing you agree to the{" "}
        <Link href="/terms" className="link">
          Terms &amp; Conditions
        </Link>{" "}
        and{" "}
        <Link href="/privacy" className="link">
          Privacy Notice
        </Link>
        .
      </p>
      <OrDivider label={dividerLabel} />
    </div>
  );
}

function OrDivider({ label = "or continue with email" }: { label?: string }) {
  return (
    <div className="flex items-center gap-3 text-xs text-muted-foreground">
      <span className="h-px flex-1 bg-border" />
      {label}
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}
