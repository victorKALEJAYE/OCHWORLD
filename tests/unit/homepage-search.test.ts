import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { formatPrice } from "@/shared/format";
import { hasActiveFilters, parsePropertyFilters, propertiesHref } from "@/shared/properties/filters";

describe("homepage search tabs (?tab=)", () => {
  it("Buy and Rent set the listing type", () => {
    assert.equal(parsePropertyFilters({ tab: "sale" }).listing, "sale");
    assert.equal(parsePropertyFilters({ tab: "rent" }).listing, "rent");
  });

  it("Apartments sets the property type, not the listing type", () => {
    const f = parsePropertyFilters({ tab: "apartments" });
    assert.equal(f.type, "apartment");
    assert.equal(f.listing, undefined);
  });

  it("All (empty) and unknown tabs change nothing", () => {
    assert.equal(hasActiveFilters(parsePropertyFilters({ tab: "" })), false);
    assert.equal(hasActiveFilters(parsePropertyFilters({ tab: "villas" })), false);
  });

  it("an explicit listing or type in the URL wins over the tab", () => {
    assert.equal(parsePropertyFilters({ tab: "sale", listing: "rent" }).listing, "rent");
    assert.equal(parsePropertyFilters({ tab: "apartments", type: "duplex" }).type, "duplex");
  });
});

describe("owner and period filters", () => {
  it("reads landlord-direct and short-let filters", () => {
    const f = parsePropertyFilters({ owner: "landlord", period: "day" });
    assert.equal(f.owner, "landlord");
    assert.equal(f.period, "day");
    assert.equal(hasActiveFilters(f), true);
  });

  it("drops unknown values", () => {
    const f = parsePropertyFilters({ owner: "broker", period: "week" });
    assert.equal(f.owner, undefined);
    assert.equal(f.period, undefined);
  });

  it("builds banner and category links", () => {
    assert.equal(propertiesHref({ owner: "landlord", listing: "rent" }), "/properties?owner=landlord&listing=rent");
    assert.equal(propertiesHref({ listing: "rent", period: "day" }), "/properties?listing=rent&period=day");
  });
});

describe("short-let prices", () => {
  it("shows rent per night", () => {
    assert.match(formatPrice(80_000, "day"), /^₦80,000 \/ night$/);
  });
});
