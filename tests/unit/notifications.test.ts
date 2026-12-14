import { test } from "node:test";
import assert from "node:assert/strict";
import { renderNotificationEmail } from "@/shared/notifications";

test("emails link to the notice on the site and escape the text", () => {
  const { text, html, url } = renderNotificationEmail({
    subject: "OCHWORLD: Inspection confirmed",
    body: 'Your inspection of <b>"Flat"</b> is confirmed.',
    link: "/dashboard/inspections/abc",
    siteUrl: "https://example.test/",
  });
  assert.equal(url, "https://example.test/dashboard/inspections/abc");
  assert.match(text, /Open OCHWORLD: https:\/\/example\.test\/dashboard\/inspections\/abc/);
  assert.ok(html.includes("&lt;b&gt;&quot;Flat&quot;&lt;/b&gt;"));
  assert.ok(!html.includes("<b>\"Flat\"</b>"));
});

test("a missing or odd link opens the notifications page", () => {
  assert.equal(renderNotificationEmail({ subject: "s", body: "b", link: null, siteUrl: "https://x.test" }).url, "https://x.test/dashboard/notifications");
  assert.equal(
    renderNotificationEmail({ subject: "s", body: "b", link: "https://evil.test", siteUrl: "https://x.test" }).url,
    "https://x.test/dashboard/notifications"
  );
});
