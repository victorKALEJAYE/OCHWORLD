import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { hasActiveFilters, parsePropertyFilters, propertiesHref, sanitizeSearchText, slugifyText } from "@/shared/properties/filters";

describe("parsePropertyFilters", () => {
  it("defaults to best match, page 1, no filters", () => {
    const f = parsePropertyFilters({});
    assert.equal(f.sort, "best");
    assert.equal(f.page, 1);
    assert.equal(hasActiveFilters(f), false);
  });

  it("reads valid values from the URL", () => {
    const f = parsePropertyFilters({ listing: "rent", district: "wuse-ii", beds: "3", minPrice: "1000000", page: "2" });
    assert.equal(f.listing, "rent");
    assert.equal(f.district, "wuse-ii");
    assert.equal(f.beds, 3);
    assert.equal(f.minPrice, 1_000_000);
    assert.equal(f.page, 2);
    assert.equal(hasActiveFilters(f), true);
  });

  it("drops invalid values instead of failing the page", () => {
    const f = parsePropertyFilters({ listing: "lease", type: "castle", district: "Maitama; drop table", beds: "99", page: "-1", sort: "random" });
    assert.equal(f.listing, undefined);
    assert.equal(f.type, undefined);
    assert.equal(f.district, undefined);
    assert.equal(f.beds, undefined);
    assert.equal(f.page, 1);
    assert.equal(f.sort, "best");
  });

  it("uses the first value when a parameter repeats", () => {
    assert.equal(parsePropertyFilters({ listing: ["sale", "rent"] }).listing, "sale");
  });

  it("swaps a reversed price range", () => {
    const f = parsePropertyFilters({ minPrice: "500000000", maxPrice: "100000000" });
    assert.equal(f.minPrice, 100_000_000);
    assert.equal(f.maxPrice, 500_000_000);
  });
});

describe("propertiesHref", () => {
  it("leaves out defaults so URLs stay short", () => {
    assert.equal(propertiesHref({ sort: "best", page: 1 }), "/properties");
    assert.equal(propertiesHref({ sort: "newest", page: 1 }), "/properties?sort=newest");
  });

  it("round-trips through the parser", () => {
    const href = propertiesHref({ listing: "sale", district: "maitama", beds: 4, sort: "price_asc", page: 3 });
    const params = Object.fromEntries(new URL(href, "https://x.test").searchParams);
    const f = parsePropertyFilters(params);
    assert.deepEqual(
      { listing: f.listing, district: f.district, beds: f.beds, sort: f.sort, page: f.page },
      { listing: "sale", district: "maitama", beds: 4, sort: "price_asc", page: 3 }
    );
  });
});

describe("keyword search", () => {
  it("reads the homepage search text", () => {
    const f = parsePropertyFilters({ q: "  Gwarinpa 6th Avenue ", listing: "rent" });
    assert.equal(f.q, "Gwarinpa 6th Avenue");
    assert.equal(hasActiveFilters(f), true);
  });

  it("ignores one-letter or empty text", () => {
    assert.equal(parsePropertyFilters({ q: "a" }).q, undefined);
    assert.equal(parsePropertyFilters({ q: "" }).q, undefined);
  });

  it("matches typed district names to slugs", () => {
    assert.equal(slugifyText("Wuse II"), "wuse-ii");
    assert.equal(slugifyText(" Central Business District "), "central-business-district");
  });

  it("strips characters that could change the database filter", () => {
    assert.equal(sanitizeSearchText('Maitama),title.eq.x"%*'), "Maitama title.eq.x"); // harmless: searched literally inside quotes
    assert.equal(sanitizeSearchText("No. 5, Aso Drive"), "No. 5 Aso Drive");
  });
});
