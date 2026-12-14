# algorithms/preferences

**Purpose.** Learn what a visitor likes as a few aggregate weights (a "taste"), and score how well a listing fits a taste. Proposal §5.2 and §5.5.

**Inputs**
- Search filters (`SearchFacts`): area, type, sale or rent, budget. Never the typed words.
- Listing facts plus an action: `view`, `save` or `enquiry`.

**Outputs**
- `Profile = { intent, affinity }`:
  - `intent` comes from searches and feeds the ranking's *preference* score;
  - `affinity` comes from listings the visitor viewed, saved or enquired about, and feeds *affinity*.
- `tasteMatch(listing, taste)`: a score from 0 to 1, or `null` when the taste is too thin to judge.
- `encodeProfile` and `decodeProfile`: the compact form kept in the visitor's browser. Decoding validates everything and drops anything unexpected.

**Rules**
- **Action weights:** view 0.2, search 0.5, save 1, enquiry 1.5. Each new signal multiplies older ones by 0.92.
- **Size limits:** at most 8 areas and 6 types, so the browser cookie stays well under 1 kB.
- **Price:** the match is a bell curve on log price. A home at twice or half the usual price scores about 0.6.
- **Mix:** price 35 %, type 25 %, area 25 %, sale or rent 15 %. Signals with no data are left out.
- **Combining profiles:** for signed-in users, the server profile (`user_preferences`: aggregates only, from saves and enquiries) is merged with the browser's affinity.
- **Deterministic:** no randomness, no clock.
