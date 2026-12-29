import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { getAccount } from "@/backend/auth/account";
import { getLandingPath } from "@/backend/auth/landing";
import { withNext } from "@/shared/auth/landing";

/** Every sign-in (email, Google, email links) ends here, and goes on to the right page for the account. */
export async function GET(request: NextRequest) {
  const next = request.nextUrl.searchParams.get("next");
  let to: string;
  try {
    const account = await getAccount();
    to = account ? await getLandingPath(account, next) : withNext("/sign-in?error=auth", next);
  } catch (error) {
    // They are signed in, so the sign-in page would only send them back here. The homepage always works.
    console.error("choosing the landing page failed", error);
    to = "/";
  }
  redirect(to);
}
