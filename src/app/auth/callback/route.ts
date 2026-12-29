import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/backend/db/server";
import { CONTINUE_PATH, withNext } from "@/shared/auth/landing";

/**
 * Google, email-confirmation and password-reset links all land here.
 * We swap the one-time code for a session cookie, then send the user on.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = searchParams.get("next");

  if (searchParams.get("error")) {
    const reason = searchParams.get("error_code") === "otp_expired" ? "expired" : "auth";
    return NextResponse.redirect(`${origin}${withNext(`/sign-in?error=${reason}`, next)}`);
  }

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      // Behind a proxy/load balancer (e.g. Vercel) keep the public host.
      const forwardedHost = request.headers.get("x-forwarded-host");
      const isLocal = process.env.NODE_ENV === "development";
      const base = !isLocal && forwardedHost ? `https://${forwardedHost}` : origin;
      return NextResponse.redirect(`${base}${withNext(CONTINUE_PATH, next)}`);
    }
  }

  return NextResponse.redirect(`${origin}${withNext("/sign-in?error=auth", next)}`);
}
