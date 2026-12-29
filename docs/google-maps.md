# Google Maps

One key, visible to visitors, so it is limited to our websites and to the services below. It goes in Vercel (Production), never in chat or git. Redeploy after changing it.

| Vercel name | Used for | Google services | Price (checked 28 Dec 2026) |
| --- | --- | --- | --- |
| `GOOGLE_MAPS_BROWSER_KEY` | The Explore map and the booking map | Maps JavaScript API, Places API (New), Routes API | below |

Prices:

- Opening the Explore map, the ride chooser while booking, or a booking's page once its map is in sight (they show straight away since 29 Dec 2026): 10,000 free a month, then $7 per 1,000. Opening the ride chooser again is another map load.
- Gold, Day, Satellite and Terrain views: no extra charge; switching the view of an open map isn't another map load.
- Looking for places (each kind switched on, in view or around a home, and "Search this area"): 5,000 free a month, then $32 per 1,000. At most three kinds at once; changing the distance around a home isn't a new search.
- One tapped place's rating, hours, phone and website: 1,000 free a month, then $20 per 1,000. Asked once per place per visit, only while its panel is open.
- The road, distance and time on the booking map: 10,000 free a month, then $5 per 1,000. One request per pickup spot set. Until the Routes API is switched on the map works without the road line.

## Daily limits, so Google can't charge more than expected

Google Cloud → Google Maps Platform → Quotas:

- Maps JavaScript API → "Map loads per day": 300 (about 9,300 a month)
- Places API (New) → "SearchNearbyRequest per day": 150 (about 4,650 a month)
- Places API (New) → "GetPlaceRequest per day": 30 (about 930 a month)
- Routes API → "ComputeRoutes per day" (the exact name may differ): 300 (about 9,300 a month)

At these limits all four stay inside the free amounts. When the map limit is reached Explore may show Google's own error until the next day; when the places limit is reached the tabs say places couldn't load. Raise them as visits grow. Also set a budget alert under Billing → Budgets & alerts (an alert only warns; it doesn't stop charges).

## Website limits

`https://ochworld-h1qw.vercel.app/*`; add the custom domain to the key when there is one.
