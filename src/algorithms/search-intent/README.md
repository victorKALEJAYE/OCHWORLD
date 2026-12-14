# algorithms/search-intent

**Purpose.** Understand what someone types in the search box, without an AI service. It does two jobs:
- turns words into filters: "3 bed flat in maitma under 5m" becomes 3+ bedrooms, apartment, Maitama, up to ₦5M;
- suggests areas while someone types, tolerating typos.

**Inputs.** The text typed, and the list of areas (`{ slug, name, aliases }` from `districts`).

**Outputs**
- `parseSearchIntent(text, areas)` returns:
  - the filters it found: `listing`, `period`, `category`, `type`, `beds`, `minPrice`, `maxPrice`, `district`;
  - `text`: the words it didn't understand, for full-text search;
  - `corrections`: area names read from a misspelling.
- `suggestAreas(text, areas)` returns up to 5 areas: exact matches first, then names starting with the text, then a word inside a name, then close misspellings.

**Rules**
- **Bedrooms:** "3 bed", "3bed", "three bedroom", "3-bedroom".
- **Prices:** figures need a unit or ₦ ("5m", "500k", "₦2,000,000"). They can follow "under/below/up to" (maximum), "above/from/at least" (minimum), or form a range ("5-10m"). A bare "2" is never a price.
- **Rent or buy:** rent, let, lease → rent; buy, sale → sale. "short let" also sets daily rent; "monthly" and "yearly" set the rent period.
- **Types:** apartment, flat, mini flat, self contain → apartment; duplex, detached, semi-detached, terrace, bungalow, penthouse, land, plot, office, shop, warehouse.
- **Areas:** exact names and aliases first, longest phrase first ("wuse 2" before "wuse"). Otherwise a misspelling within 1 typo (4–6 letters) or 2 typos (7+ letters). Words under 4 letters must match exactly.
- The first value found wins. Filters already in the URL are never overridden; the caller decides that.
- **Deterministic:** the same text always gives the same result.

**Evaluation.** `tests/unit/algorithms/search-intent.test.ts`: a table of real-style phrases with their expected filters.
