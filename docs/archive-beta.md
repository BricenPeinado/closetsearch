# Archive discovery beta

## Local checks

Use Node 24 and the locked pnpm workspace. Run `corepack pnpm install --frozen-lockfile`
and `corepack pnpm build`. Follow the root README for local API and web startup.
Keep mock mode for deterministic testing. Search Balenciaga, open the EU 42
Alaska Snow Boots at $420, and compare two other examples. Filtering to 42
leaves the $345 example. With all sizes shown, enable **Include quoted shipping**.
The $345 offer ships free and moves ahead of the $310 offer with $48 shipping.
The $420 offer has a $432 subtotal, a difference of $87 from the $345 example.
The high variant should stay separate. No example is
a real offer. Run `corepack pnpm test:e2e` on a machine that can bind loopback
ports and run Chromium.

## Data boundaries

- Search and feed use the existing provider runtime, source cursors and filters.
  A disabled provider contributes no inventory. Direct marketplace links pass
  search text when clicked. Additional filters are local to Closet Search.
  The search cursor holds a rolling window of 96 duplicate keys and tracks
  consumed items separately on unfinished marketplace pages. The browser
  also deduplicates against all loaded listings. Earlier overlap can reappear
  for clients that use the API directly. An unavailable remaining source
  pauses pagination for a manual retry instead of looping.
  A request checks up to eight consecutive pages per provider for new
  matches. If more pages remain, an empty or duplicate-only batch pauses
  automatic scrolling and keeps Load more available. A repeated provider
  cursor within a scan stops that provider and flags reduced coverage.
- Enter a directory name, alias or slug in the search bar or Brand filter.
  Issey Miyake, IM and イッセイミヤケ resolve to the same label. Only an exact
  match in the search bar activates the filter. Try `Rick Owens Tractor boots`.
  The marketplace gets the full query. With a recognized designer prefix
  or a single matching Brand filter, named model searches require the
  model and garment type in one listing title or translation. For example,
  `Balenciaga Track 2 sneakers` allows High and Low editions but excludes
  Track 20 and a plain Track tagged EU 2. Adding `High` narrows the results.
  A listing with an incomplete title may be missed. Broad queries
  like `Rick Owens boots` and collaborations marked with `x` stay free text.
  Closet Search checks single-designer results even when a marketplace
  supports brand filters. eBay and Grailed use a text query. Closet Search trusts a
  structured brand first. If the brand is missing, a designer prefix can
  supply evidence. A title alone cannot verify authenticity. The unfiltered
  marketplace total is hidden. Multiple labels and unsupported filters stay
  subject to each provider's capabilities.
- Opening a listing from a card, a comparison or a shared link requests its
  latest catalog observation. This does not contact the seller or guarantee
  live inventory. Confirm availability on the marketplace. A temporary
  failure or ten-second timeout offers a retry. A missing catalog entry
  shows an unavailable page. Neither case displays a cached card price.
- Use **Jump to price comparison** below the title to skip the seller
  details. **Back to listing** returns focus to the title. Both controls
  preserve comparison settings and leave browser history unchanged.
  The panel shows the active fixed-price ask in USD when available.
- Comparisons request up to 48 candidates per page in a targeted search.
  Use Check more listings to include additional pages. A failed page can
  be retried without losing earlier offers or the selected size.
  Titles are normalized for designer aliases, size tokens and garment plurals.
  Match keys retain model and variant terms. For example, Tabi lace-up
  boots can match Tabi lace up boots. Zip boots and boots without a stated
  fastening stay out of that comparison and its price evidence.
  Listings may differ in fit, condition and unreported details. Review the
  source. Comparisons exclude auction bids, stale records, duplicate source
  identities and conflicting colors or materials. Structured color and
  material take priority. When a field is
  missing, recognized words in the title can supply evidence. Unknown variants
  remain possible matches in the shopping view.
  The same-size filter checks explicit tags in titles as well as provider
  size fields. EU 42, EU42 and 42 EU agree. US 42 and an unqualified 42
  stay separate. Conflicting labels do not qualify for a same-size filter
  or pricing evidence. Always confirm fit and measurements with the seller.
- Cards and detail pages show a USD subtotal for active fixed-price offers
  with confirmed shipping and a usable USD price. A conflicting free flag
  and paid fee produce **Shipping unconfirmed**. When conversion is missing,
  a valid fee stays visible in the original currency. A marketplace landed
  estimate cannot substitute for a verified subtotal.
- Price comparisons start with item asks. The optional shipping view adds an
  explicit buyer quote in the source currency before rounding to USD. Unknown,
  restricted or conflicting quotes stay visible as item-only prices. Savings
  require the same known destination country. Quotes for the original
  listing's destination come first, followed by other countries, unknown
  destinations and item-only prices. Check delivery eligibility,
  taxes, import duties and proxy fees with the marketplace.
  Supported non-USD prices can use [ECB rates via Frankfurter](https://frankfurter.dev/).
  Only currency codes are sent. Set `FX_ENABLED=false` to opt out of lookups.
  When a lookup fails, a saved conversion can be used if its source and date
  are present and the rate reproduces the price from the current original
  amount. Otherwise only the original price appears. Quotes are indicative daily
  reference rates, not checkout rates.
  Price sorting applies conversions before selecting a page from the current
  marketplace batches. Unconverted currencies follow in separate groups.
  Listings and rates may change between requests.
  When a provider marks an offer stale or its freshness deadline passes,
  the detail page labels the last price and continues to show available
  alternatives. It suppresses savings and resale estimates for that offer.
  Expired asks are excluded from current pricing research.
- While signed in, search for boots and set a brand, size and price range.
  **Save search** keeps the keywords and filters. **Save filters** keeps
  just the filters. Use **Profile → Saved filters → Apply filters** to
  check the size and prices, then try a different keyword. Save older
  presets again if they were missing fields.
- Open a piece and choose **Save to likes**. If signed out, log in first.
  Accounts with completed onboarding return to the piece for confirmation.
  The saved listing appears in **Profile → Liked items**. Open it from
  there to compare current offers or remove it. Saving does not reserve
  the piece or guarantee that the listing stays available.
- Account research screens for active fixed-price listings at least 15% below
  the comparison median. Compare the same inferred model, color, material,
  condition, tagged size and currency. A missing attribute cannot match a known
  one for a deal estimate. Require four distinct other listings.
  Prefer recent confirmed sales (90 days). The current Depop and Mercari
  Japan formats supply listing prices only. Sold items from these sources
  show an unconfirmed sale price and do not count as sales evidence. Grailed
  requires a positive explicit sold amount. If one to three sales exist,
  withhold the deal. With no sales, show a separately labeled comparison to
  other asks from the past seven days. Expand the price evidence to review
  the low, middle and high observations. For an even sample the two middle
  prices determine the median. Each record links to its catalog entry, which
  may have changed. Timestamps indicate when Closet Search observed a price.
  Recheck source availability. Price gaps
  cannot establish profit. The resale calculator on fixed-price listings
  and research cards subtracts the purchase price, a percentage selling fee
  and extra costs from an assumed sale price. Enter amounts in the displayed
  currency. For the $420 example, selling at $510 with a 10% fee and $20 in
  other costs would leave $19. The calculator also shows losses.
- Photo search compares coarse spatial color and edge patterns for up to
  96 loaded images. On a plain background, the matcher also compares the
  silhouette and colors inside the piece, allowing for shifts in position,
  scale and horizontal mirroring. A busy scene, a clipped subject or low
  contrast can prevent that extra comparison. Use a single, fully visible piece.
  It does not identify models, infer authenticity or index entire marketplaces.
  Requests omit credentials and skip unavailable or cross-origin-restricted
  photos. The user's reference photo is processed locally, never uploaded.
  Each distinct thumbnail URL is requested once per scan. Four workers share
  a 12-second scan deadline and a 24 MiB budget for streamed image data.
  The deadline includes waiting for reference and thumbnail decoding.
  Browser decodes can finish later. Late images are closed and ignored.
  Individual requests have a 4.5-second timeout and an 8 MiB size limit.
  Some data may already be in flight when a limit is reached. Completed
  matches appear first, followed by unchecked listings in their original order.
  To check Back navigation, open a ranked search result and return within
  five minutes. The same order should appear without another scan. Restore
  the original order and repeat. The tab keeps at most four search visits
  with up to 480 listings each. Reloading the tab discards the photo order.

## Live activation

Start with the official eBay integration in an authorized environment.
Configure the existing server-side credentials and authorization reference
using [provider configuration](runbooks/PROVIDER_CONFIGURATION.md).
Keep credentials out of commits, chat and client builds. A developer account
alone does not establish production access. Confirm the returned provider IDs,
real attribution, a second page without duplicates and a real listing detail.
Check other marketplaces independently against the acquisition matrix. Keep
mock inventory disabled in production. Validate the PostgreSQL migration and
restore procedure and inspect the browser suite before release.
