/**
 * Email through Resend (owner's choice, 14 Dec 2026). One HTTPS call; no SDK.
 * Server only: RESEND_API_KEY and EMAIL_FROM are server variables, never
 * NEXT_PUBLIC_. Free up to 3,000 emails a month (100 a day).
 */

export function emailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
}

export type OutgoingEmail = { to: string; subject: string; text: string; html: string };

/** Sends one email. Throws with a short reason when Resend refuses it. */
export async function sendEmail(email: OutgoingEmail): Promise<void> {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [email.to], subject: email.subject, text: email.text, html: email.html }),
    cache: "no-store",
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Resend ${res.status}: ${detail.slice(0, 300)}`);
  }
}
