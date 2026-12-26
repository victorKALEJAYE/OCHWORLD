/** The map is the only Explore page: every old Explore link must still open it. */
import { test } from "node:test";
import assert from "node:assert/strict";
import nextConfig from "../../next.config";
import { areaMapHref } from "@/shared/explore/map";

test("old Explore pages open the map", async () => {
  const rules = (await nextConfig.redirects!()) as { source: string; destination: string }[];
  const to = (source: string) => rules.find((r) => r.source === source)?.destination;
  for (const page of ["map", "districts", "master-plan", "attractions"]) assert.match(to(`/areas/${page}`) ?? "", /^\/areas(\?|$)/);
  assert.equal(to("/areas/:slug"), areaMapHref(":slug"));
  // The catch-all must come last, or it would swallow the named pages.
  assert.equal(rules.at(-1)?.source, "/areas/:slug");
});
