/** In-app notifications (migration 23): view model and email rendering. */

export type AppNotification = {
  id: string;
  kind: string;
  title: string;
  body?: string;
  link?: string;
  readAt?: string;
  createdAt: string;
};

export type OutboxSummary = { waiting: number; sentToday: number; failed: number };

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/**
 * Plain, short email: the notice, a button to open it on the site, and why
 * the person got it. Details stay behind sign-in.
 */
export function renderNotificationEmail(input: { subject: string; body: string; link?: string | null; siteUrl: string }) {
  const site = input.siteUrl.replace(/\/$/, "");
  const url = `${site}${input.link && input.link.startsWith("/") ? input.link : "/dashboard/notifications"}`;
  const footer = "You get this email because you use OCHWORLD. Sign in to see the details.";
  const text = `${input.body}\n\nOpen OCHWORLD: ${url}\n\n${footer}`;
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f6f3ec;font-family:Arial,Helvetica,sans-serif;color:#111">
<div style="max-width:520px;margin:0 auto;background:#fff;border-radius:12px;padding:24px">
<p style="margin:0 0 16px;font-weight:bold;font-size:18px">OCHWORLD</p>
<p style="margin:0 0 20px;font-size:15px;line-height:1.5">${escapeHtml(input.body)}</p>
<p style="margin:0 0 24px"><a href="${escapeHtml(url)}" style="display:inline-block;background:#111;color:#fff;text-decoration:none;padding:10px 18px;border-radius:999px;font-weight:bold">Open OCHWORLD</a></p>
<p style="margin:0;font-size:12px;color:#666">${escapeHtml(footer)}</p>
</div></body></html>`;
  return { text, html, url };
}
