# OCHWORLD design system

The live reference is the **`/design-system`** page (run `npm run dev` and open
http://localhost:3000/design-system). It is hidden in production unless
`NEXT_PUBLIC_SHOW_DESIGN_SYSTEM=true`.

## 1. Brand colours

Gold and black. (The site was teal from 26 to 29 November 2026; the owner chose
gold again. The teal history is in git.)

| Token | Value | Use |
|---|---|---|
| `brand-gold` / `primary` | `#D4A537` (HSL 42 65% 52%) since 10 Dec 2026; logo artwork stays `#C38C25` | Logo, primary buttons (black text), deals, accents, active states |
| `brand-black` / Tailwind `black` | `#1A150E` warm near-black since 10 Dec 2026 | Text, strong banners (ads, "List your property"), tints over photos |

Layout: the 9 Dec 2026 layout (restored in Phase 5) with the 10 Dec colours below.

Rules:

- **`primary-ink`** (HSL 36 80% 28%): darker gold for small gold text on white or cream, e.g. eyebrows and "View all" links.
- **No other golds.** Softer gold is made with opacity (`bg-primary/10`, `border-primary/30`), never a new hex value.
- **No gradients** on surfaces, text or buttons.
- Logo files `public/ochworld-mark.png` and `public/ochworld-logo.png` are flat `#C38C25`; copies are kept in `docs/brand/`.
- **Gold is an accent (11 Dec 2026).** Roughly a tenth of any screen: one main
  button per view (Search, Book inspection, the hero call to action), the
  current menu item (gold on black), the logo, prices, section-title bars,
  score bars and stars. Secondary buttons, icon tiles, "Featured" badges and
  pills are black (gold text or icon); promo cards are cream or white. No gold
  page tints.
- **Glass, sparingly (11 Dec 2026).** `.glass` (frosted white) for layers that
  sit over scrolling content: header, phone bottom bar, phone menu, account
  menu. `.glass-dark` (frosted black) for things on photos: hero search tabs,
  the Explore Abuja title panel and pill. Never for cards, prices, forms or
  long text. Browsers without blur get the solid colour.
- **Moving row (11 Dec 2026).** Only the homepage "Hot deals" moves: a
  carousel that slides one card every 3 seconds and loops (`AutoSlider` +
  `repeatForSlider`). It pauses on hover, focus, touch or off screen, stays
  swipeable with arrow buttons on laptops, and is still for reduced-motion
  users. Other rows stay still.
- Colours live in two places: `tailwind.config.ts` (`brand.gold`) and `globals.css` (`--primary`, `--ring`).

### Contrast (WCAG AA needs 4.5:1 for text)

| Pair | Ratio | Allowed use |
|---|---|---|
| Gold on black | 7.1:1 | Text, links, icons |
| Black on gold | 7.1:1 | Primary button label, deal strips |
| Gold on white | 3.0:1 | Fills, icons, underlines, logo, large bold headings. **Not small text or links.** |

That is why `.link` and "See all" links are dark text with a gold underline or
chevron on light pages.

### Homepage pattern (Jumia-style, 29 Nov 2026)

- The homepage canvas is light grey (`bg-muted`); every section sits on its own white card (`rounded-xl bg-card shadow-card`) made by `HomeSection` in `frontend/components/home/section-frame.tsx` (each homepage section has its own file in `frontend/components/home/`).
- Section titles have a short gold bar on the left and a "See all ›" link on the right.
- Three colours carry the page: white cards, gold for the brand and deals (the Hot deals header strip, packages, category tiles at 10% gold), black for strong banners.
- Order: compact hero card, Your dream home, offer banners, price packages, categories, hot deals, district ratings, legal & property support, popular areas, landmarks, premium partners, list a property.

## 2. Themes and the "one dominant colour" rule

Light (white) is the default. Add the `dark` class to any wrapper to switch that
subtree to the black theme; components don't need to know which theme they are in.

One light theme everywhere: white header, white or light-grey pages. Black
appears only behind photos (homepage hero, district pages, sign-in photo
panel), always as an even tint, never a gradient.

| Page | Dominant | Gold used for |
|---|---|---|
| Homepage | Photo hero (tinted), white sections on cream | Search button, gold accent line, prices |
| Search & listings | White | Active filters, primary action |
| Property detail | White | Enquire button |
| Explore Abuja | White; photo hero on district pages | Rating bars, active tab |
| Legal services | White with light-grey sections | Icon tiles, primary action |
| Sign in & sign up | White; photo panel on large screens | Main button, links |
| Dashboards | White on light-grey canvas | Primary actions, active tab |

Neutrals are pure greys (`background`, `surface`, `muted`, `border`,
`muted-foreground`, `foreground`). Status colours are limited to `destructive`
and `success`.

## 3. Typography

- **Montserrat** (600–800) for headings and prices: geometric, closest to the logo lettering.
- **Inter** for everything else.
- **Display headline** (`DisplayHeading`): Montserrat ExtraBold, two short lines, tight leading, gold accent line only, e.g. "Buy. Rent. Invest. / In Abuja.". The one headline style for heroes and page intros (homepage, Explore Abuja, Legal services, sign-in panel). Once per page. (Phase 5 replaced the earlier light uppercase/italic style so every page matches the homepage.)
- Scale: display 44–96px, H1 36px, H2 24px, H3 18px, body 16px, small 14px, eyebrow 12px uppercase.

## 4. Shape, spacing, elevation

- Radius: `--radius` 10px (cards `rounded-lg`), controls 8px (`rounded-md`), badges 6px (`rounded-sm`).
- Spacing: Tailwind's 4px scale. Page gutters 16px (mobile) / 24px; content max width 1200px (`max-w-content`).
- Shadows: only `shadow-card` (resting cards) and `shadow-elevated` (menus, popovers).

## 5. Components

| Component | File | Notes |
|---|---|---|
| Button | `frontend/components/ui/button.tsx` | `primary` (gold, one per view), `secondary`, `outline`, `ghost`, `destructive`, `link` |
| Input, Select | `frontend/components/ui/input.tsx`, `select.tsx` | Select takes native `<select>` props and options. A real `<select>` stays underneath (forms, no-JS); the visible button opens a gold-trimmed panel on laptops and a bottom sheet on phones, with search above 10 choices. Don't use a bare `<select>` |
| Checkbox, Label, Separator | `frontend/components/ui/*` | Radix primitives |
| Badge | `frontend/components/ui/badge.tsx` | `solid` for listing type, `brand` for Featured |
| Card | `frontend/components/ui/card.tsx` | `CardTitle` is `h3` by default; pass `as="h1"` for page-level cards |
| Site header | `frontend/components/layout/site-header.tsx` | Rendered once in the `(site)` and dashboard layouts; guests see Sign in, signed-in users the initials avatar + account menu (`account-menu.tsx`) |
| Dashboard look | `dashboard/page-header.tsx`, `.dashboard` in `app/globals.css` | Owner, 28 Dec 2026 ("overly white"). Dark tabs and a dark title band (`DashboardPageHeader`, or `DashboardBand`) with a gold line; deeper cream page, white cards, darker edges. All through tokens scoped to `.dashboard`, so cards keep `bg-background`. The band must be the first thing on the page |
| Property card | `frontend/components/property/property-card.tsx` | Takes a `PropertyCardData` view-model; save button passed in as a slot |
| Skeletons | `frontend/components/ui/skeleton.tsx`, `property/property-card-skeleton.tsx` | Same footprint as the real card |
| Empty / error states | `frontend/components/feedback/*` | Always offer a next step; 404 and error pages keep a header |
| Legal service card | `frontend/components/legal/legal-service-card.tsx` | Gold icon tile, black icon; carousel in `legal-services-carousel.tsx` |
| Location rating | `frontend/components/explore/district-ratings.tsx` | 1–5 bars per category, "Not yet rated" when empty |
| Sliding row | `frontend/components/legal/legal-services-carousel.tsx` | Legal services on the homepage, like an app banner slider: one step every 4.5 s, next item peeking, position dots (current = pill), loops; swipe on phones; holds while hovered and for 8 s after a swipe or dot tap; no movement for reduced motion |

## 6. Loading strategy

| Situation | What to show |
|---|---|
| First visit in a browser session | `InitialLoader`: black screen with `BrandLoader`, shown for at least 0.7s and removed as soon as the page has loaded (fades over 0.4s). Not shown again in the same session; a CSS fail-safe hides it after 6s if scripts fail. |
| Page navigation | Header and footer stay; `BrandLoader` with the wordmark in the content area (`app/(site)/loading.tsx`); dashboard shows a skeleton (`app/dashboard/loading.tsx`). |
| Data loading inside a page (lists, cards) | Skeletons with the same layout as the content (`PropertyGridSkeleton`). |
| A button's action in progress | Spinner inside the button and the button disabled. No overlays. |
| Nothing to show | `EmptyState` with a way forward. |
| Failure | `ErrorState` with "Try again"; `app/error.tsx` catches unexpected errors. |

The previous splash screen, Dynamic-Island loader and animated wordmark were
removed in Phase 2 at the client's request.
