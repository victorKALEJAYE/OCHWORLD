/** "My location" and "Enable Location" only work if the site's own header allows location. */
import { test } from "node:test";
import assert from "node:assert/strict";
import nextConfig from "../../next.config";

test("location is allowed for our own site only", async () => {
  const rules = await nextConfig.headers!();
  const policy = rules.flatMap((r) => r.headers).find((h) => h.key === "Permissions-Policy")?.value ?? "";
  assert.match(policy, /geolocation=\(self\)/);
  assert.match(policy, /camera=\(\), microphone=\(\)/);
});
