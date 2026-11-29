"use client";

import * as React from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AppleIcon, GoogleIcon } from "@/components/icons";
import { createClient, getSiteUrl } from "@/lib/supabase/client";
import { friendlyAuthError } from "@/lib/auth/errors";

type Provider = "google" | "apple";

const providers: { id: Provider; label: string; Icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "google", label: "Google", Icon: GoogleIcon },
  { id: "apple", label: "Apple", Icon: AppleIcon },
];

type OAuthButtonsProps = {
  next?: string;
  disabled?: boolean;
  onError: (message: string) => void;
  /** "Continue with Google" instead of "Google" (when there is room). */
  long?: boolean;
};

export function OAuthButtons({ next = "/dashboard", disabled, onError, long = false }: OAuthButtonsProps) {
  const [pending, setPending] = React.useState<Provider | null>(null);

  async function signInWith(provider: Provider) {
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

  return (
    <div className="grid grid-cols-2 gap-3">
      {providers.map(({ id, label, Icon }) => (
        <Button
          key={id}
          type="button"
          variant="outline"
          size="lg"
          className={long ? "h-12 rounded-xl px-2 text-[0.8rem] sm:text-sm" : undefined}
          disabled={disabled || pending !== null}
          onClick={() => signInWith(id)}
        >
          {pending === id ? <Loader2 className="animate-spin" /> : <Icon className="size-5" />}
          {long && <span className="hidden min-[380px]:inline">Continue with</span>}
          {label}
        </Button>
      ))}
    </div>
  );
}

export function OrDivider({ label = "or continue with email" }: { label?: string }) {
  return (
    <div className="flex items-center gap-3 text-xs text-muted-foreground">
      <span className="h-px flex-1 bg-border" />
      {label}
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}
