import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { CONTINUE_PATH, withNext } from "@/shared/auth/landing";
import { PATH_HEADER } from "@/shared/auth/path-header";

const AUTH_PAGES = ["/sign-in", "/sign-up", "/forgot-password"];
const PROTECTED_PREFIXES = ["/dashboard", "/update-password", "/onboarding"];

const isProtected = (pathname: string) => PROTECTED_PREFIXES.some((p) => pathname.startsWith(p));

/**
 * Refreshes the Supabase session cookie and keeps signed-out visitors away
 * from private pages. This is a convenience redirect; the data itself is
 * protected by RLS in the database.
 */
export async function updateSession(request: NextRequest) {
  // Layouts can't see the address, so tell them: a visitor sent to onboarding comes back to this page.
  const query = new URLSearchParams(request.nextUrl.search);
  query.delete("_rsc"); // Next.js adds this to in-page navigation.
  const here = request.nextUrl.pathname + (query.size ? `?${query}` : "");
  const proceed = () => {
    const headers = new Headers(request.headers);
    headers.set(PATH_HEADER, here);
    return NextResponse.next({ request: { headers } });
  };
  let response = proceed();

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    // Fail closed in production: never serve private pages without auth configured.
    if (process.env.NODE_ENV === "production" && isProtected(request.nextUrl.pathname)) {
      return new NextResponse("Service temporarily unavailable", { status: 503 });
    }
    return response; // Local development before .env.local is set up.
  }

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = proceed();
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // Do not add code between createServerClient and getUser().
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;

  // A redirect must carry any refreshed session cookies, or the browser keeps
  // the old ones and the person is signed out later.
  const redirectTo = (path: string) => {
    const redirect = NextResponse.redirect(new URL(path, request.nextUrl));
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    return redirect;
  };

  if (!user && isProtected(pathname)) {
    return redirectTo(withNext("/sign-in", here));
  }

  if (user && AUTH_PAGES.includes(pathname)) {
    return redirectTo(withNext(CONTINUE_PATH, request.nextUrl.searchParams.get("next")));
  }

  return response;
}
