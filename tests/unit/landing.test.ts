import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { landingPath, requestedPath, withNext, type LandingAccount } from "@/shared/auth/landing";

const customer: LandingAccount = { onboarded: true, isPlatformAdmin: false, isMember: false, isAssistant: false };

describe("where people land after signing in", () => {
  it("sends each kind of account to its own place", () => {
    assert.equal(landingPath(customer), "/");
    assert.equal(landingPath({ ...customer, isMember: true }), "/dashboard");
    assert.equal(landingPath({ ...customer, isPlatformAdmin: true }), "/dashboard");
    assert.equal(landingPath({ ...customer, isAssistant: true }), "/dashboard/assignments");
    assert.equal(landingPath({ ...customer, onboarded: false }), "/onboarding");
  });

  it("keeps staff who also manage property on the dashboard", () => {
    assert.equal(landingPath({ ...customer, isMember: true, isAssistant: true }), "/dashboard");
    assert.equal(landingPath({ ...customer, isPlatformAdmin: true, isAssistant: true }), "/dashboard");
  });

  it("returns people to the page they came from first", () => {
    const booking = "/properties/x/inspect?mode=virtual";
    for (const account of [customer, { ...customer, isMember: true }, { ...customer, onboarded: false }]) {
      assert.equal(landingPath(account, booking), booking);
    }
    assert.equal(landingPath(customer, "/dashboard#favourites"), "/dashboard#favourites");
  });

  it("never returns to a sign-in page or step, which would loop", () => {
    for (const next of ["/sign-in", "/sign-in/", "/sign-in?next=/sign-in", "/./sign-in", "/sign-up", "/forgot-password", "/auth/continue", "/auth/callback?code=1"]) {
      assert.equal(requestedPath(next), undefined, next);
      assert.equal(landingPath(customer, next), "/", next);
    }
  });

  it("never leaves the site", () => {
    for (const next of ["https://evil.com", "//evil.com", "/\\evil.com", "/\tevil"]) assert.equal(landingPath(customer, next), "/");
  });

  it("keeps the page to return to in links", () => {
    assert.equal(withNext("/sign-in", "/areas?tab=saved&x=1"), "/sign-in?next=%2Fareas%3Ftab%3Dsaved%26x%3D1");
    assert.equal(withNext("/sign-in?error=auth", "/areas"), "/sign-in?error=auth&next=%2Fareas");
    assert.equal(withNext("/sign-in", undefined), "/sign-in");
  });
});
