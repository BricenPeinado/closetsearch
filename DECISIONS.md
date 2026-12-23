# Decisions

This file records durable product and architecture decisions. Keep entries short,
dated, and easy to revisit. Earlier entries preserve the state and rationale at
the time they were accepted; later decisions supersede production behavior where
they conflict with preview-era wording.

## 2026-12-23 · Guest search history on shared browsers

Only an explicit guest response from the initial session check enables
browser history for recent searches. Results may load before identity is
known. Record a query only after its own results succeed for that session.
An expired account or a failed check pauses history until login or reload.
Keep existing guest entries intact. This controls the app's recent searches,
not URLs retained by the browser itself.

## 2026-12-23 · Reusable account filters

Store new presets as keyword-free saved searches. Both database drivers
already store the full search parameters per account. This preserves sizes,
conditions, currency and decimal prices without a second schema for filters.
The profile groups keyword-free searches with older saved filters and uses
the original storage route for each deletion. Earlier presets retain only
the fields their storage supported.

## 2026-12-23 · Fastenings in model comparisons

Treat explicit fastening terms as part of a model's identity. Normalize
common spellings such as lace-up and lace up. Keep zip location and length
when supplied. A fastening alone cannot establish a model. A title missing
the fastening can miss a real match, but this keeps conflicting or unverified
versions out of the same comparison and resale median.

## 2026-12-23 · Designer and model checks

Keep the entire item query for provider ranking. For a recognized designer
and named model with a garment type, check the label and require all
normalized model, garment and edition terms within one title before
pagination. Accept original or translated titles. This can miss incomplete
titles. Discovery allows extra qualifiers while offer comparisons require
a matching model and compatible variants. Preserve explicit Brand filters
and leave broad queries and marked collaborations to the provider.

## 2026-12-23 · Ranking delivery destinations

Use the original quote's destination country as the comparison reference.
Never infer the shopper's address. Sort that country's USD subtotals first
and calculate savings only against the first matching quote. Keep offers
with other or missing destinations visible and identify them separately.

## 2026-12-23 · Comparing shipping quotes

Default to item prices and let shoppers opt into quoted shipping. Add in
the source currency and convert the combined amount once. Rank incomplete
quotes after USD subtotals. Show a savings figure only for two known
matching destination countries. The quote excludes duties, taxes and proxy
fees. Keep shipping out of market medians and the resale calculator's
purchase amount so shoppers can include it in their own expense estimates.

## 2026-12-22 · Archive discovery and free research

Prioritize brand search, continuous browsing and price comparison. Match
conservatively on transparent title evidence and keep size and price provenance
visible. A possible match does not certify an exact edition or authenticity.
During beta, authenticated accounts can access observed pricing research without
receiving a paid entitlement. No billing integration is active.

Translate one registered Brand filter into a text query on eBay and Grailed
when the adapter cannot scope a search by brand. Check normalized brand
evidence after retrieving the cached batch, before selecting a page. Keep
provider records intact and omit totals that include unrelated listings.
This trades some recall for precision when brand metadata is missing.

Resolve exact designer queries in the search bar before generating provider
requests and pagination keys. This prevents short aliases such as IM from
matching unrelated words such as denim. Keep the shopper's text in the URL
and response. Longer item queries still use free text.

Keep the next marketplace position after eight filtered or overlapping
pages. Pause automatic loading when a batch contributes nothing new. This
keeps request volume bounded while letting a shopper continue. Stop a source
that repeats a position within a scan and report degraded coverage.

Use the provider currency scale for ingestion, stored prices, filters and
display. Recompute a saved conversion from its original amount and rate
before using it. Reject a conflicting conversion while retaining the
original ask. Apply the same fallback to price ordering and display so an
outage cannot hide the USD amount that determined an offer's rank.

Verify availability and listing type when explicitly filtered, even if the
provider accepted the filter. Do this before pagination because a provider
can return a mixture of sold items, auctions and active fixed-price offers.

Sold status on a listing confirms availability changed. It does not confirm
what a buyer paid. Keep a listing visible with an unconfirmed amount and
exclude it from sales research. Only a separate final price can supply a
sale observation. Never use a generic update time as a transaction date.

Keep color and material evidence through normalization, search and pricing.
In the comparison view, allow missing attributes but reject conflicts. For
deal screening, separate unknown variants from known ones so unsupported
comparisons cannot lift an asking-price or sold-price median.

Use exact minor units for deal thresholds. Keep the sum of both middle
amounts until the comparison is complete, including half-cent medians.
Display whole percentage discounts rounded down.

Preserve the sizing system when reconciling a provider size with an explicit
size in the title. Treat EU 42 and 42 EU as equivalent, but leave a bare
42 separate unless the title supplies its system. Keep conflicting or
multiple tags visible in general browsing and out of same-size comparisons
and resale estimates. Never convert sizes across regions.

Show the range endpoints and the one or two observations behind the median
on each deal card. Use the same sorted group and exclude the candidate from
its own evidence. This keeps the payload bounded to four comparable rows
per card, even on widely traded models. Link to normalized catalog entries
and label the observation time so later price changes remain understandable.

Fetch listing details from the normalized catalog on every open. The search
grid can keep its scroll position and snapshot, but an older card cannot
establish current availability or the price used in a resale calculation.
Accept one catalog request per detail visit and offer a retry on temporary
failures. A catalog observation still needs confirmation at the marketplace.

Treat an active offer as stale at the provider's freshness deadline even
before the next background refresh. Keep the last price visible with a
warning, but omit projected savings and the resale calculator. Filter the
latest observation for each listing after selecting it so that an expired
offer never brings an older ask back into research. Historical sales remain
subject to their independent observation window.

Photo search runs on the device and ranks only the loaded sample. This avoids
storing private photos or paying for inference and limits coverage to readable
thumbnails. Prefer partial results to a long scan on slow networks. Keep
only ranked listing IDs, sample size and a limit flag alongside the search
results in the tab's short-lived history cache. This lets shoppers return
from a listing without keeping their photo, descriptors or similarity scores.
On a uniform backdrop, compare a second grid of foreground color and coverage
to handle a change in framing. Retain the full scene as a fallback for busy
backgrounds and clipped pieces. Include decoding in the deadline. A browser
may still finish decoding a canceled bitmap, so close it and ignore it.
Revisit catalogue indexing after image rights and retrieval benchmarks are
available.

## Template

### Decision Title

**Date:** YYYY-MM-DD  
**Status:** Proposed | Accepted | Superseded

#### Context

What problem or tradeoff prompted this decision?

#### Decision

What was chosen?

#### Alternatives Considered

What other options were considered?

#### Consequences

What becomes easier, harder, or intentionally deferred?

## Accepted Decisions

### Product Scope Is Phased

**Date:** 2026-04-23  
**Status:** Accepted

#### Context

The product vision includes feed discovery, search, brand browsing, personalization, premium analytics, and fake-risk intelligence. Building all of that at once would blur priorities and make early implementation hard to review.

#### Decision

The initial build will focus on the core discovery/search experience:

- home feed
- search
- brand browsing
- normalized listing cards
- modular provider foundations

Accounts, likes, personalization, premium analytics, and fake-risk intelligence are planned later.

#### Alternatives Considered

- Build accounts and personalization in V1.
- Build premium analytics early.
- Delay documenting future systems entirely.

#### Consequences

The first implementation passes stay focused and reviewable while the docs still preserve the long-term product direction.

### The Home Feed Is the Core Surface

**Date:** 2026-04-23  
**Status:** Accepted

#### Context

ClosetSearch should feel like a visual resale discovery product, not only a utility search box.

#### Decision

The home feed is the primary product surface. It should become a fast, visual, scrollable listing experience.

#### Alternatives Considered

- Prioritize search-only workflows first.
- Treat the homepage as a static landing page.

#### Consequences

Feed quality, listing card design, loading states, pagination, and ranking strategy are top-level product concerns.

### Search Is First-Class and Separate From Feed Logic

**Date:** 2026-04-23  
**Status:** Accepted

#### Context

Feed discovery and intentional search have different user intent, ranking needs, and product behavior.

#### Decision

Search will be implemented as a first-class workflow separate from feed logic, while sharing normalized listing models where appropriate.

#### Alternatives Considered

- Use feed logic for all listing retrieval.
- Treat search as a thin UI filter over the feed.

#### Consequences

Search can support explicit queries, filters, sorting, and provider orchestration without distorting the home feed.

### Provider Integrations Must Be Modular and Normalized

**Date:** 2026-04-23  
**Status:** Accepted

#### Context

Resale marketplaces have different APIs, data shapes, reliability patterns, and listing semantics.

#### Decision

All marketplace integrations must sit behind provider contracts and normalize results into shared ClosetSearch domain models.

#### Alternatives Considered

- Let marketplace-specific response shapes leak into the API or UI.
- Build provider-specific UI paths.

#### Consequences

Provider work can grow incrementally, and the rest of the app can remain stable as providers are added or replaced.

### Premium Analytics Is Deferred Until Core Discovery Works

**Date:** 2026-04-23  
**Status:** Accepted

#### Context

Premium analytics may become valuable, but it depends on reliable listing data, search quality, and user trust.

#### Decision

Premium analytics will be planned in docs but not implemented in the initial build.

#### Alternatives Considered

- Add a premium analytics shell in the first app skeleton.
- Ignore analytics until much later.

#### Consequences

The repo avoids weak monetization scaffolding while preserving a clear future direction.

### Fake-Risk Intelligence Must Be Assistive, Not Definitive

**Date:** 2026-04-23  
**Status:** Accepted

#### Context

Authenticity and fake-risk signals are sensitive. Overconfident product language could mislead users.

#### Decision

Any future fake-risk feature must be framed as an assistive risk signal, not a definitive authenticity judgment.

#### Alternatives Considered

- Present binary fake/authentic labels.
- Avoid defining trust language until implementation.

#### Consequences

Future trust work has a safer product boundary, but no fake-risk scoring or UI should be built before the core product is stable.

### Trust Foundations Must Stay Isolated and Non-Blocking

**Date:** 2026-05-06  
**Status:** Accepted

#### Context

ClosetSearch needs a foundation for future trust work without weakening feed, search, or listing discovery behavior.

#### Decision

The trust foundation may add placeholder risk-signal contracts, mock service output, and subtle UI wording. It must stay optional, assistive, and isolated from ranking, filtering, blocking, analytics, and authenticity claims.

#### Alternatives Considered

- Hide trust work entirely until later milestones.
- Add stronger authenticity warnings during the foundation pass.
- Use trust signals to suppress or reorder listings.

#### Consequences

The repo can establish stable interfaces and wording now while deferring real detection logic, ML, scraping, and enforcement behavior.

### Move from Foundation Milestones to Functional Productization

**Date:** 2026-06-12  
**Status:** Accepted

#### Context

The initial milestones established the main product surfaces, shared models, mock provider flow, and placeholder systems for analytics and trust. The next biggest value is no longer more scaffolding. It is real provider data, persistence, QA, and a path toward beta readiness.

#### Decision

Future work will prioritize real provider data, persistence, QA, auth hardening, and beta readiness over additional placeholder-only systems.

#### Alternatives Considered

- Continue extending placeholder systems before real data work begins.
- Jump directly to advanced analytics or trust logic.
- Treat the current foundation as production-ready.

#### Consequences

The roadmap shifts away from placeholder architecture and toward user-visible functionality, reliability, and operational readiness.

### Mock Provider Remains as Development Fallback

**Date:** 2026-06-12  
**Status:** Accepted

#### Context

The current app uses mock and test data. Real providers will be added gradually and may fail, rate-limit, or require credentials that are not available in every development environment.

#### Decision

Keep the mock provider available for local development, tests, demos, and fallback while real providers are added one at a time.

#### Alternatives Considered

- Remove the mock provider as soon as the first real provider is added.
- Require all development work to depend on live provider access.

#### Consequences

Developers can keep shipping UI and contract changes without depending on external provider uptime, but production paths must clearly distinguish mock data from real data.

### Real Analytics Start with Simple Observed Pricing Signals

**Date:** 2026-06-12  
**Status:** Accepted

#### Context

Premium analytics is part of the product direction, but advanced forecasting or pricing intelligence would be weak without stable provider coverage and observed historical data.

#### Decision

Analytics V1 will start with observed market ranges, price snapshots, and simple under-market comparisons.

#### Alternatives Considered

- Add advanced predictions immediately.
- Delay all analytics until a much later phase.

#### Consequences

The product can create practical pricing context earlier without making unsupported predictions.

### Trust Signals Are Assistive, Not Authenticity Verdicts

**Date:** 2026-06-12  
**Status:** Accepted

#### Context

Fake-risk features are sensitive and can create user harm if they overstate certainty or imply a real authenticity verdict that the product cannot support.

#### Decision

Trust and risk UI must use careful language, remain probabilistic, and avoid fake/authentic certainty claims.

#### Alternatives Considered

- Present stronger authenticity claims for product differentiation.
- Hide trust signals entirely until a future advanced system exists.

#### Consequences

ClosetSearch can surface helpful review signals while reducing user harm, legal risk, and product overclaiming.

### SQLite Is the Initial Persistence Layer

**Date:** 2026-07-02  
**Status:** Accepted

#### Context

ClosetSearch needs persistence for core user state and listing cache behavior, but the project is still early enough that a local, reviewable database is a better fit than introducing Postgres infrastructure or a broader ORM layer immediately.

#### Decision

Milestone 14 uses SQLite inside `apps/api` as the initial persistence layer, configured through `CLOSETSEARCH_DB_PATH` and backed by explicit SQL migrations and seed support.

#### Alternatives Considered

- Keep in-memory and browser-only persistence longer.
- Introduce Postgres immediately.
- Add a larger abstraction or ORM before the persistence requirements are stable.

#### Consequences

Core user state can now survive API restarts with a small operational footprint, but production auth, deployment-grade database strategy, and a future Postgres swap remain later milestones.

### Cookie-Backed Server Sessions Replace Browser-Trusted Identity

**Date:** 2026-07-05  
**Status:** Accepted

#### Context

Milestone 14 introduced SQLite persistence, but the app was still trusting browser-local identity and lightweight password hashing. Protected routes could still accept arbitrary `userId` values, the browser could treat local storage as authenticated identity, and there was no server-side session revocation path.

#### Decision

Milestone 15 uses cookie-backed server sessions stored in SQLite instead of browser-trusted local identity or client-managed JWTs.

The auth foundation now includes:

- slow password hashing with `crypto.scrypt`
- server-side `auth_sessions` records
- hashed session tokens in storage
- `HttpOnly` session cookies
- authenticated route protection based on the current session instead of request-body or query-string `userId`

#### Alternatives Considered

- keep localStorage as the source of authenticated identity longer
- move directly to client-managed JWTs
- add OAuth before the local auth foundation is stable

#### Consequences

ClosetSearch now has a safer, reviewable auth baseline that:

- requires credentialed API requests from the web app
- requires tighter CORS rules for trusted local origins
- supports server-side logout and revocation
- keeps future migration to stronger auth and broader account features possible

OAuth, email verification, password reset, advanced recovery, and broader account-management features remain later milestones.

### Saved User Features Stop at Persistence, Not Delivery

**Date:** 2026-07-10  
**Status:** Accepted

#### Context

Milestone 16 needs to make the signed-in account surface genuinely useful without reopening the auth foundation or dragging in alerts, notifications, or deeper personalization logic too early.

#### Decision

Saved-user work in Milestone 16 stops at persisted account data and account UI:

- persistent liked items
- saved searches
- saved filters / presets
- watchlist shell records
- basic user settings and profile improvements

Watchlists are stored intent only for now. They do not trigger alerts, background jobs, email delivery, push notifications, or personalization V2 behavior yet.

#### Alternatives Considered

- bundle alerts and watchlists together in the same milestone
- delay all saved-user work until personalization and alerts are ready
- add a larger account-system redesign instead of a focused saved-features pass

#### Consequences

The account area becomes meaningfully useful now, core user data survives refreshes and restarts, and later milestones can build delivery and personalization on stable persisted user intent instead of reworking the storage model.

### Explainable Rule-Based Personalization Comes Before ML

**Date:** 2026-07-14  
**Status:** Accepted

#### Context

Milestone 17 needs a noticeably better signed-in feed, but the product is still early: provider coverage is still growing, analytics are still placeholder, and saved-user data only recently became persistent. This is the wrong stage to add embeddings, vector search, or opaque recommendation models.

#### Decision

Personalization V2 uses explainable rules-based scoring before any ML-driven recommendation stack.

The feed now ranks signed-in listings using reviewable inputs such as:

- liked listing snapshots
- onboarding preferences
- saved searches
- saved filters
- watchlist shell intent as a weak signal
- preferred sources from user settings
- freshness, listing completeness, impression-count engagement, diversity, and repetition penalties

The API can also return debug score breakdowns on `GET /feed?debugPersonalization=1` so tests and development review can inspect why a listing ranked where it did without exposing sensitive account details.

#### Alternatives Considered

- jump directly to embeddings or vector search
- wait for real analytics or provider scale before improving the feed at all
- build a heavier recommendation service that would be difficult to inspect at this stage

#### Consequences

This approach is easier to test, easier to debug, and appropriate for the current product stage while keeping the future path to ML open. It also forces ranking behavior, diversity controls, and cold-start fallback rules to stay explicit instead of becoming implicit inside an opaque model too early.

### Observed Analytics Must Stay Cautious and Non-Predictive

**Date:** 2026-07-16  
**Status:** Accepted

#### Context

ClosetSearch now records real observed listing prices, which makes it possible to add more meaningful pricing context. That same capability creates pressure to overstate certainty with forecasting, investment framing, or guaranteed underpriced claims before the product has enough reliable history.

#### Decision

Analytics V1 will stay limited to observed price snapshots, brand/category ranges, same-currency similar-listing comparisons, and cautious labels such as below observed range or not enough observed data.

#### Alternatives Considered

- Add price predictions and trend forecasting immediately.
- Present stronger underpriced language to make analytics feel more actionable.
- Delay all analytics until a larger market-intelligence system exists.

#### Consequences

The analytics layer is safer, easier to test, and easier to explain to users. It also creates a durable snapshot foundation for later pricing intelligence without committing the product to unsupported financial or authenticity claims.

### Alert-Ready Watchlists Ship Before Notification Delivery

**Date:** 2026-07-16  
**Status:** Accepted

#### Context

Milestone 19 needs to let signed-in users save what they want to track next without implying that ClosetSearch already has a reliable notification system. The product has persistence, auth, saved-user features, personalization, and observed analytics foundations now, but it does not yet have trustworthy outbound delivery, monitoring workers, or suppression rules.

#### Decision

Milestone 19 ships alert-ready watchlists before real notification delivery.

The implementation now includes:

- authenticated watchlist CRUD scoped to the active session user
- watchlists for watched brands, searches, marketplaces, listing types, price ranges, size, and condition
- saved notification preference shell data
- a pure watchlist-to-listing matcher with explainable reasons
- an alert-match foundation table for future deduped candidate matches

The implementation does not yet include:

- email delivery
- push delivery
- SMS delivery
- real-time monitoring loops
- production background alert workers

#### Alternatives Considered

- delay watchlists until a full notification pipeline exists
- ship email or push alert delivery immediately with a thinner data foundation
- add background monitoring and delivery infrastructure in the same milestone

#### Consequences

Users can save intent now, the repo gets a clean data foundation for later alerting work, beta scope stays honest, and future delivery milestones can focus on matching cadence, suppression, and outbound channels without reworking account contracts again.

### Constrained Beta Comes Before Public Launch

**Date:** 2026-07-17  
**Status:** Accepted

#### Context

ClosetSearch now has enough feed, search, auth, saved-user, personalization, analytics, and watchlist functionality to start collecting real tester feedback. It still lacks the provider depth, operational maturity, account recovery, and observability expected of a public launch.

#### Decision

ClosetSearch will prepare for a constrained beta before any wider public launch.

This stage prioritizes:

- documented setup and deployment steps
- environment clarity
- honest privacy, data-use, and limitation copy
- manual QA readiness
- structured tester feedback collection

#### Alternatives Considered

- treat the current repo as public-launch ready
- delay beta until every deferred production concern is solved
- add large new features before documenting and stabilizing the current core flows

#### Consequences

The team can learn from real testers sooner while keeping scope honest. It also forces documentation, QA, and operational discipline to improve before more feature breadth is added.

### Beta Copy Must Stay Honest About Observed Analytics and Inactive Alerts

**Date:** 2026-07-17  
**Status:** Accepted

#### Context

Beta testers will see analytics, trust wording, and watchlist flows early enough that confusing or overconfident copy could damage trust even if the underlying code works.

#### Decision

Beta user-facing copy must continue to state that:

- analytics are based on observed listings only
- analytics are not financial advice or predictions
- trust signals are assistive only
- watchlists save intent only and do not provide live delivery yet

#### Alternatives Considered

- soften the disclaimers to make the beta feel more polished
- hide limitation copy from testers unless they ask for it
- promise future alert delivery too aggressively in the UI

#### Consequences

The beta remains easier to trust, easier to review, and less likely to create false expectations about pricing certainty, authenticity, or active alert delivery.

### Lightweight Structured Logging and Docs-First Operations Come Before Heavy Observability

**Date:** 2026-07-17  
**Status:** Accepted

#### Context

ClosetSearch needs safer request and provider-error visibility for beta, but this repo is still too early for a full logging platform, tracing stack, or heavy operational tooling rollout.

#### Decision

Milestone 20 uses lightweight structured logging, request IDs, deployment checklists, environment docs, QA docs, and limitation docs before introducing heavier observability systems.

#### Alternatives Considered

- add a large third-party logging or monitoring platform immediately
- keep ad hoc `console` logging with no documentation improvements
- defer operational work until after a beta starts failing

#### Consequences

The repo gets safer logs, clearer setup guidance, and better beta support now while keeping future observability options open.

### Beta Triage and Stability Come Before Feature Expansion

**Date:** 2026-07-22  
**Status:** Accepted

#### Context

ClosetSearch now has enough surface area that a real beta can generate many possible requests, rough edges, and future ideas. Reacting to every tester comment as immediate roadmap scope would make the product less stable, not more.

#### Decision

Milestone 21 prioritizes beta feedback structure, triage discipline, provider and auth recovery hardening, and small launch-blocking fixes before any broader feature expansion.

This means ClosetSearch should:

- collect beta issues in structured templates
- classify problems by severity and owner area
- fix launch-blocking and trust-damaging bugs first
- document post-beta work instead of widening scope in the middle of triage

#### Alternatives Considered

- treat all beta feedback as equal priority
- expand into new features while beta stability problems are still open
- delay triage process work until after the first beta wave becomes noisy

#### Consequences

The beta becomes more actionable, release decisions stay grounded in severity instead of volume, and the repo avoids turning early tester feedback into uncontrolled roadmap churn.

### Release-Candidate Hardening Comes Before Further Feature Expansion

**Date:** 2026-07-20  
**Status:** Accepted

#### Context

ClosetSearch has already completed a constrained beta-readiness pass and a beta stability pass. At this stage, the bigger risk is not missing feature breadth. It is mixing launch-candidate validation with new scope, which would make smoke testing, rollback, and release judgment less trustworthy.

#### Decision

Milestone 22 prioritizes release-candidate hardening before any further feature expansion.

This means the repo should focus on:

- freezing the preview release scope
- documenting release, rollback, and go / no-go steps
- keeping smoke tests repeatable
- separating true launch blockers from accepted deferred work
- preserving honest analytics, watchlist, and provider limitation copy

#### Alternatives Considered

- continue feature expansion while trying to prepare a release candidate
- cut a release candidate without explicit rollback or blocker tracking
- treat beta stability work as enough release discipline on its own

#### Consequences

Launch decisions stay focused, rollback remains practical, and user trust is better protected. The cost is that some otherwise appealing feature ideas remain intentionally deferred until after the launch-candidate cut.

### Production Provider Access Fails Closed

**Date:** 2026-07-24
**Status:** Accepted

#### Context

An implemented adapter, reachable endpoint, or recorded fixture is not proof
that ClosetSearch may collect, retain, analyze, or display marketplace data.
Silent mock fallback also makes an outage look like live inventory.

#### Decision

Production requires `real` provider mode, disables the mock provider and mock
fallback, and refuses a provider that lacks its credentials or authorization
gate. Official/partner APIs are preferred. Grailed additionally requires a
retained written-authorization reference covering the exact access profile.
Normal tests never call live marketplaces.

#### Alternatives Considered

- treat technical access as authorization
- scrape providers until they block the service
- serve fixtures when all real providers fail

#### Consequences

Development remains deterministic, partial failures stay visible, and production
may intentionally return no inventory until external approval exists. Provider
fixtures cannot satisfy a live-provider completion criterion.

### PostgreSQL Is the Production System of Record

**Date:** 2026-07-24
**Status:** Accepted

#### Context

The single synchronous SQLite connection cannot provide a credible production
concurrency, pooling, backup, or recovery model.

#### Decision

Production startup requires PostgreSQL. The API request path and worker share
repository interfaces over a pooled PostgreSQL data plane. SQLite remains an
explicit local/test compatibility path. PostgreSQL migrations are forward-only,
transactional, advisory-locked, checksummed, and inspected by readiness.

#### Alternatives Considered

- keep SQLite in production with operational caveats
- rewrite every repository in a single unreviewable change
- let every API replica migrate independently

#### Consequences

Migrations can land incrementally behind repository boundaries, production
request state survives replica restarts, and schema drift fails closed. A
dedicated one-shot migration job precedes API/worker rollout.

### Price History Uses a Monotonic Database Version

**Date:** 2026-07-24
**Status:** Accepted

#### Context

Two price changes can share a timestamp, making “latest by timestamp” ambiguous
and causing nondeterministic analytics.

#### Decision

Every changed observation receives a database-generated monotonic observation
version. Latest and history queries order explicitly by this version; timestamps
remain event metadata.

#### Alternatives Considered

- increase clock precision
- add sleeps in tests
- use a UUID as an ordering tie-break

#### Consequences

Repeated same-timestamp transitions are deterministic in both SQLite
compatibility and PostgreSQL, without depending on wall-clock resolution.

### Engagement Represents Client-Observed Actions

**Date:** 2026-07-24
**Status:** Accepted

#### Context

Counting every listing returned by the server as an impression records delivery,
not attention, and process-local counts disappear on restart.

#### Decision

The client emits opaque, event-ID-deduped events. An impression requires at
least 50% visibility for one second. PostgreSQL stores raw events and worker jobs
produce daily aggregate features. User identity, when available, comes only from
the authenticated session.

#### Alternatives Considered

- keep response-count impressions
- scan all raw events during every feed request
- attach arbitrary client-supplied user IDs

#### Consequences

Recommendation inputs survive restarts and better represent actual behavior,
with a clear privacy/retention boundary and no browser authority over identity.

### Models Are Guarded Additions, Not Required Dependencies

**Date:** 2026-07-24
**Status:** Accepted

#### Context

A model that trains successfully can still leak future data, concentrate a feed,
perform poorly on cold start, miss latency budgets, or produce badly calibrated
market estimates.

#### Decision

Offline training uses temporal snapshots, versioned schemas/artifacts,
deterministic seeds, and executable promotion gates. Recommendation inference
supports disabled/shadow/guarded-active modes and always keeps the rules ranker.
Fair-value analysis always keeps observed comparable ranges. No artifact becomes
active without a promoted lifecycle and explicit deployment approval.

#### Alternatives Considered

- replace the rules ranker as soon as a model trains
- train or mutate artifacts in the request process
- expose a low-confidence fair-value estimate as authoritative

#### Consequences

The current synthetic recommendation and fair-value candidates remain
unpromoted. Failures, staleness, drift, schema mismatch, and timeouts degrade to
honest deterministic behavior.

### Premium and Alerts Must Reflect Durable State

**Date:** 2026-07-24
**Status:** Accepted

#### Context

Username-based premium access and watchlist “coming later” records cannot support
authorization or a trustworthy alert lifecycle.

#### Decision

Premium access is a persisted entitlement lookup. Development grants are
non-production-only and require a verified admin identity. Provider ingestion
matches watchlists into a durable in-app inbox with unseen/seen/dismissed state
and delivery attempt scheduling. Email, push, SMS, and billing stay disabled
until their real providers and verification/webhook controls exist.

#### Alternatives Considered

- keep reserved usernames
- imply a subscription exists without billing
- imply outbound delivery from saved preferences alone

#### Consequences

Authorization and in-app alert state survive restarts. Missing external
providers remain explicit activation blockers instead of hidden placeholders.

### Application Rollback Preserves Forward-Compatible Schema

**Date:** 2026-07-24
**Status:** Accepted

#### Context

Automatic down migrations and routine database restores can turn an application
regression into destructive data loss.

#### Decision

Deploy migrations once, canary immutable application images, and prefer rolling
API/web/worker images back while retaining a forward-compatible schema. Correct
schema defects with a new forward migration. Restore only for confirmed
corruption/data loss after isolated validation and incident approval.

#### Alternatives Considered

- ship down migrations for every deploy
- restore the last backup as the default rollback
- edit applied migration files

#### Consequences

Application and data recovery remain separate decisions. Backups, checksums,
restore drills, image digests, and schema versions are required release evidence.

### Five-Marketplace Access Requires Provider-Specific Evidence

**Date:** 2026-07-26
**Status:** Accepted

#### Context

The operator has asserted permission to build Grailed, Depop, Yahoo! Auctions
Japan, and Mercari Japan integrations, while eBay has an official API path.
That assertion authorizes implementation work but does not supply deployable
credentials or a durable reference that an on-call engineer can audit.

#### Decision

ClosetSearch implements all five adapters behind independent activation gates.
Every real provider requires a non-secret provider-specific authorization
reference. The four authorized collection adapters additionally require an
explicit scraping switch; eBay requires official credentials and a reviewed
production origin. CI uses fixtures, and live staging smoke runs only when
`LIVE_PROVIDER_SMOKE_TESTS=true`.

#### Alternatives Considered

- treat the implementation brief itself as a runtime credential
- use one global permission flag for all marketplaces
- let CI probe live marketplaces opportunistically

#### Consequences

The complete provider contract can be developed and tested without concealing
missing external inputs. Production intentionally remains unready until each
marketplace's evidence and secrets are configured and live-verified.

### Japanese Marketplace Semantics Stay First-Class

**Date:** 2026-07-26
**Status:** Accepted

#### Context

Flattening Japanese resale records into a US fixed-price model would lose
original-language evidence, auction outcomes, JPY precision, shipping payer
rules, and domestic/proxy limitations.

#### Decision

Normalized listings preserve original and separately labeled translated text,
exact original currency, auction bid/buy-now/completed amounts, bid count/end
time, shipping payer, relist linkage, and discovery/proxy limitations. A Yahoo!
auction contributes a sold comparable only after the completed price is
confirmed. Cross-marketplace price ordering never silently mixes currencies.

#### Alternatives Considered

- overwrite Japanese text with a translation
- treat an ended auction's last visible bid as a confirmed sale
- hide domestic-only shipping behind a generic marketplace link

#### Consequences

The UI and analytics carry more explicit states, but users can distinguish
source facts, translations, and purchasing constraints. Price intelligence
does not gain false precision from incomplete auction outcomes.

### Operational Surfaces Are Private in Production

**Date:** 2026-07-26
**Status:** Accepted

#### Context

Metrics and provider/job health avoid raw secrets, but public access still
reveals deployment topology, provider activation, failure timing, and capacity
signals that are useful to an attacker.

#### Decision

`/metrics`, `/operations/status`, and `/providers/health` require a constant-time
compared bearer token in production. Startup requires a secret of at least 32
characters. Development may use the endpoints without a token when none is
configured. Smoke and runbook commands pass the token without printing it.

#### Alternatives Considered

- rely on sanitized response fields alone
- leave protection entirely to an undocumented network perimeter
- use a query-string credential

#### Consequences

Production orchestration must inject `OPERATIONS_BEARER_TOKEN`, monitoring must
send an authorization header, and public health remains limited to
`/health/live` and `/health/ready`.
