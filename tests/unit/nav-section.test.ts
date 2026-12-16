import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { navSection } from "@/frontend/components/layout/nav-section";

const at = (url: string) => {
  const u = new URL(url, "https://ochworld.test");
  return navSection(u.pathname, u.searchParams);
};

describe("navSection (menu row and bottom bar highlight)", () => {
  it("marks the homepage", () => assert.equal(at("/"), "home"));
  it("marks buy and rent searches", () => {
    assert.equal(at("/properties?listing=sale"), "buy");
    assert.equal(at("/properties?listing=rent"), "rent");
    assert.equal(at("/properties?tab=rent"), "rent");
  });
  it("treats nightly rentals as short-lets, before rent", () => {
    assert.equal(at("/properties?listing=rent&period=day"), "shortlet");
  });
  it("marks commercial space", () => assert.equal(at("/properties?category=commercial&listing=sale"), "commercial"));
  it("separates mortgage from the other legal pages", () => {
    assert.equal(at("/legal-services/mortgage-assistance"), "mortgage");
    assert.equal(at("/legal-services"), "legal");
    assert.equal(at("/legal-services/documentation"), "legal");
  });
  it("marks every Explore Abuja page", () => {
    assert.equal(at("/areas"), "explore");
    assert.equal(at("/areas/maitama"), "explore");
  });
  it("highlights nothing on a plain search or a property page", () => {
    assert.equal(at("/properties"), null);
    assert.equal(at("/properties/some-duplex"), null);
  });
});
