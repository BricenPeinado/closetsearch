import { useEffect, useMemo, useState } from "react";
import { listingStatus, readTaggedSize, type Listing } from "@closetsearch/shared";
import { Link, useParams } from "react-router-dom";
import { ApiClientError, fetchJson } from "../api-client";
import { isListingEngagementEligible, recordEngagementEvent } from "../engagement-client";
import { normalizeListingDetailPayload, type ListingWithContext } from "../listing-detail-data";
import { offerShippingSummary } from "../offer-pricing";
import {
  containsJapaneseText,
  formatDateTime,
  formatLanguageName,
  formatMoney,
  formatRelativeEndTime,
  getPreferredLocale,
  getPreferredTimeZone,
} from "../product-formatting";
import { PriceTrendPanel } from "./price-trend-panel";
import { ListingJump, PieceComparison } from "./piece-comparison";
import { ResaleCalculator } from "./resale-calculator";
import { MarketLinks } from "./market-links";
import { ListingPhoto } from "./listing-photo";

const fallbackImageUrl = "/listing-placeholder.svg";

function safeDecodeListingId(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function isJapaneseMarketplace(listing: Listing) {
  const identifiers = [
    listing.providerId,
    listing.source.id,
    listing.source.marketplaceId,
    listing.source.name,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return (
    identifiers.includes("yahoo") ||
    identifiers.includes("mercari-jp") ||
    identifiers.includes("mercari japan")
  );
}

function MetadataItem({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="listing-detail__metadata-item">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function PricingItem({ label, note, value }: { label: string; note?: string; value: string }) {
  return (
    <article className="listing-detail__price-item">
      <span>{label}</span>
      <strong>{value}</strong>
      {note ? <small>{note}</small> : null}
    </article>
  );
}

function ListingGallery({ listing }: { listing: ListingWithContext }) {
  const images = useMemo(() => {
    const candidates = [
      ...(listing.images ?? []),
      ...(listing.imageUrl
        ? [{ alt: listing.title, role: "primary" as const, url: listing.imageUrl }]
        : []),
    ];
    return Array.from(
      new Map(
        candidates
          .filter((image) => typeof image.url === "string" && image.url.trim().length > 0)
          .map((image) => [image.url, image]),
      ).values(),
    );
  }, [listing.imageUrl, listing.images, listing.title]);
  const [selectedImage, setSelectedImage] = useState(images[0]?.url ?? fallbackImageUrl);

  useEffect(() => {
    setSelectedImage(images[0]?.url ?? fallbackImageUrl);
  }, [images]);

  return (
    <section aria-label="Listing images" className="listing-gallery">
      <div className="listing-gallery__hero">
        <ListingPhoto
          priority
          listing={listing}
          className="listing-gallery__hero-image"
          src={selectedImage}
        />
      </div>
      {images.length > 1 ? (
        <div aria-label="Choose listing image" className="listing-gallery__thumbnails" role="group">
          {images.map((image, index) => (
            <button
              aria-label={`Show image ${index + 1} of ${images.length}`}
              aria-pressed={selectedImage === image.url}
              className={
                selectedImage === image.url
                  ? "listing-gallery__thumbnail listing-gallery__thumbnail--active"
                  : "listing-gallery__thumbnail"
              }
              key={image.url}
              onClick={() => setSelectedImage(image.url)}
              type="button"
            >
              <img
                alt={image.alt?.trim() || ""}
                loading="lazy"
                onError={(event) => {
                  event.currentTarget.src = fallbackImageUrl;
                }}
                src={image.url}
              />
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}

function ListingDetail({
  listing,
  locale,
  saveAction,
  timeZone,
}: {
  listing: ListingWithContext;
  locale: string;
  saveAction?: React.ReactNode;
  timeZone: string;
}) {
  const originalTitle = listing.originalTitle ?? listing.title;
  const translatedTitle =
    listing.translatedTitle && listing.translatedTitle !== originalTitle
      ? listing.translatedTitle
      : undefined;
  const titleIsJapanese =
    containsJapaneseText(originalTitle) || listing.originalLanguage?.toLowerCase().startsWith("ja");
  const displayTitle = translatedTitle ?? listing.title;
  const taggedSize = readTaggedSize(displayTitle, listing.size);
  const originalDescription = listing.originalDescription ?? listing.description;
  const translatedDescription =
    listing.translatedDescription && listing.translatedDescription !== originalDescription
      ? listing.translatedDescription
      : undefined;
  const pricing = listing.pricing;
  const originalPrice = pricing?.original ?? listing.price;
  const displayPrice = pricing?.display;
  const shippingPrice = pricing?.shipping ?? listing.shipping?.cost;
  const landedPrice = pricing?.landed;
  const shipping = offerShippingSummary(listing, locale);
  const auction = listing.auction;
  const status = listingStatus(listing);
  const sellerName = listing.seller?.displayName ?? listing.seller?.username;
  const japaneseMarketplace = isJapaneseMarketplace(listing);
  const proxyNote =
    listing.proxyBuyingNote ??
    (japaneseMarketplace
      ? "This marketplace may require a third-party proxy and domestic Japanese delivery. ClosetSearch is not the seller, purchasing agent, or shipping provider."
      : undefined);
  const externalLabel =
    listing.attribution?.displayText?.trim() || `Continue to ${listing.source.name}`;
  const externalUrl = listing.attribution?.destinationUrl || listing.sourceUrl;

  function recordOutboundOpen() {
    if (!isListingEngagementEligible(listing)) {
      return;
    }

    void recordEngagementEvent({
      eventType: "conversion",
      listingId: listing.id,
      properties: {
        providerId: listing.providerId,
        surface: "listing_detail",
      },
    });
  }

  return (
    <article className="listing-detail">
      <div className="listing-detail__breadcrumbs">
        <Link to="/search">Search</Link>
        <span aria-hidden="true">/</span>
        <span>{listing.brand.name || listing.source.name}</span>
      </div>

      <div className="listing-detail__layout">
        <ListingGallery listing={listing} />

        <div className="listing-detail__summary">
          <div className="listing-detail__edition-line">
            <span>ClosetSearch market view</span>
            <span>Observed listing / {listing.providerId}</span>
          </div>
          <div className="chip-row">
            <span className="info-chip info-chip--accent">{listing.source.name}</span>
            {listing.listingType === "auction" ? <span className="info-chip">Auction</span> : null}
            {listing.listingType === "buy_now" ? (
              <span className="info-chip">Fixed price</span>
            ) : null}
            <span className={`info-chip listing-detail__status listing-detail__status--${status}`}>
              {status}
            </span>
          </div>

          <div className="listing-detail__title-group">
            <p className="eyebrow">{listing.brand.name || "Unknown brand"}</p>
            <h1 id="listing-title" tabIndex={-1}>
              {displayTitle}
            </h1>
            {translatedTitle || titleIsJapanese ? (
              <div className="original-language-copy" lang={titleIsJapanese ? "ja" : undefined}>
                <span>
                  {titleIsJapanese
                    ? "Original Japanese title"
                    : `Original ${formatLanguageName(listing.originalLanguage, locale) ?? "language"} title`}
                </span>
                <p>{originalTitle}</p>
              </div>
            ) : null}
            {translatedTitle ? (
              <p className="translation-note">
                Translated display text ·{" "}
                {formatLanguageName(listing.translatedLanguage ?? "en", locale) ?? "English"}
              </p>
            ) : null}
          </div>

          <ListingJump to="compare-heading" />
          {status === "stale" ? (
            <p className="translation-note">
              This offer may have changed. Verify the last recorded price and availability with the
              seller.
            </p>
          ) : null}
          <div className="listing-detail__pricing">
            {status === "sold" && listing.listingType !== "auction" && listing.market?.soldPrice ? (
              <PricingItem
                label="Confirmed sale price"
                value={formatMoney(listing.market.soldPrice, locale)}
              />
            ) : null}
            <PricingItem
              label="Original price"
              note={
                status === "sold" && listing.listingType !== "auction" && !listing.market?.soldPrice
                  ? "The marketplace marked this piece sold. The final sale price is unconfirmed."
                  : undefined
              }
              value={formatMoney(originalPrice, locale)}
            />
            {displayPrice ? (
              <PricingItem
                label="Converted display price"
                note={`Rate ${displayPrice.exchangeRate} from ${displayPrice.exchangeRateSource} · ${formatDateTime(displayPrice.exchangeRateTimestamp, { locale, timeZone })}`}
                value={formatMoney(displayPrice, locale)}
              />
            ) : originalPrice.currency !== "USD" ? (
              <PricingItem
                label="Converted display price"
                note="No sourced exchange rate is available."
                value="Not available"
              />
            ) : null}
            {shipping ? (
              <>
                <PricingItem
                  label="Delivery"
                  value={shipping.delivery}
                  note={shipping.destination ? "Quoted to " + shipping.destination : undefined}
                />
                <PricingItem
                  label="USD subtotal"
                  value={shipping.subtotal ?? "Unavailable"}
                  note={
                    shipping.subtotal
                      ? "Item plus shipping. Excludes taxes, duties and proxy fees."
                      : "Check the full cost with the seller."
                  }
                />
              </>
            ) : (
              <>
                <PricingItem
                  label="Shipping"
                  note={
                    listing.shipping?.isFree
                      ? "Marketplace reports free shipping."
                      : listing.shipping?.type
                  }
                  value={
                    listing.shipping?.isFree
                      ? "Free"
                      : shippingPrice
                        ? formatMoney(shippingPrice, locale)
                        : "Not supplied"
                  }
                />
                <PricingItem
                  label="Estimated landed price"
                  note="Includes sourced costs only. Duties and proxy fees may be excluded."
                  value={landedPrice ? formatMoney(landedPrice, locale) : "Not available"}
                />
              </>
            )}
          </div>

          {saveAction}
          {listing.listingType === "auction" ? (
            <section aria-labelledby="auction-state-heading" className="auction-state">
              <div className="section-heading">
                <div>
                  <p className="eyebrow">Auction state</p>
                  <h2 id="auction-state-heading">
                    {status === "sold" ? "Completed auction" : "Live auction"}
                  </h2>
                </div>
              </div>
              <div className="auction-state__grid">
                <PricingItem
                  label={status === "sold" ? "Completed price" : "Current bid"}
                  note={
                    status === "sold"
                      ? "Shown as completed only when the marketplace confirms the outcome."
                      : "An unfinished bid is not a completed sale price."
                  }
                  value={
                    status === "sold" && auction?.endedPrice
                      ? formatMoney(auction.endedPrice, locale)
                      : auction?.currentBid
                        ? formatMoney(auction.currentBid, locale)
                        : "Not supplied"
                  }
                />
                <PricingItem
                  label="Buy-now price"
                  value={
                    auction?.buyNowPrice ? formatMoney(auction.buyNowPrice, locale) : "Not offered"
                  }
                />
                <PricingItem
                  label="Bid count"
                  value={
                    auction?.bidCount !== undefined ? String(auction.bidCount) : "Not supplied"
                  }
                />
                <PricingItem
                  label={status === "sold" ? "Ended" : "Ends"}
                  value={
                    auction?.endsAt
                      ? formatRelativeEndTime(auction.endsAt, { locale, timeZone })
                      : "Not supplied"
                  }
                />
              </div>
            </section>
          ) : null}

          <dl className="listing-detail__metadata">
            <MetadataItem label="Condition" value={listing.condition ?? "Not supplied"} />
            <MetadataItem
              label="Size"
              value={
                taggedSize.conflict
                  ? "Check seller’s measurements"
                  : taggedSize.label
                    ? taggedSize.label + (listing.size ? "" : " (from title)")
                    : "Not supplied"
              }
            />
            <MetadataItem label="Category" value={listing.category ?? "Not supplied"} />
            <MetadataItem
              label="Freshness"
              value={
                listing.freshness?.observedAt || listing.lifecycle?.observedAt
                  ? `${status === "stale" ? "stale" : (listing.freshness?.status ?? "observed")} · ${formatDateTime(
                      listing.freshness?.observedAt ??
                        listing.lifecycle?.observedAt ??
                        listing.fetchedAt,
                      { locale, timeZone },
                    )}`
                  : formatDateTime(listing.fetchedAt, { locale, timeZone })
              }
            />
          </dl>

          {sellerName ? (
            <section className="listing-detail__seller">
              <p className="eyebrow">Marketplace seller</p>
              <h2>{sellerName}</h2>
              <p>
                {listing.seller?.feedbackPercentage !== undefined
                  ? `${listing.seller.feedbackPercentage}% positive feedback`
                  : listing.seller?.feedbackCount !== undefined
                    ? `${listing.seller.feedbackCount} marketplace feedback entries`
                    : "Seller details are supplied by the marketplace."}
              </p>
            </section>
          ) : null}

          {listing.providerId === "mock" || listing.source.isMock ? (
            <MarketLinks query={displayTitle} preview />
          ) : (
            <div className="listing-detail__handoff">
              <a
                className="external-cta"
                href={externalUrl}
                onClick={recordOutboundOpen}
                rel={listing.attribution?.affiliate ? "noreferrer sponsored" : "noreferrer"}
                target="_blank"
              >
                {externalLabel} <span aria-hidden="true">↗</span>
              </a>
              <p>
                You are leaving ClosetSearch. Confirm availability, total cost, seller terms, and
                marketplace protections before purchasing.
              </p>
            </div>
          )}
        </div>
      </div>

      <PieceComparison key={listing.id} listing={listing} locale={locale} />
      {status === "active" && listing.listingType === "buy_now" ? (
        <ResaleCalculator
          key={"resale:" + listing.id}
          amount={(displayPrice ?? originalPrice).amount}
          currency={(displayPrice ?? originalPrice).currency}
        />
      ) : null}
      {translatedDescription || originalDescription ? (
        <section aria-labelledby="listing-description-heading" className="listing-description">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Marketplace copy</p>
              <h2 id="listing-description-heading">Description</h2>
            </div>
          </div>
          {translatedDescription ? (
            <div>
              <span className="translation-note">Translated description</span>
              <p>{translatedDescription}</p>
            </div>
          ) : null}
          {originalDescription ? (
            <details open={!translatedDescription}>
              <summary>
                {translatedDescription ? "Show original description" : "Original description"}
              </summary>
              <p lang={containsJapaneseText(originalDescription) ? "ja" : undefined}>
                {originalDescription}
              </p>
            </details>
          ) : null}
        </section>
      ) : null}

      <section aria-labelledby="shipping-limitations-heading" className="shipping-limitations">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Delivery context</p>
            <h2 id="shipping-limitations-heading">Shipping and marketplace limitations</h2>
          </div>
        </div>
        <div className="shipping-limitations__grid">
          <article>
            <h3>Marketplace shipping</h3>
            <p>
              {listing.shipping?.available === false
                ? "The marketplace does not report shipping as available to your destination."
                : listing.shipping?.originCountry || listing.shipping?.destinationCountry
                  ? `Reported route: ${listing.shipping.originCountry ?? "origin not supplied"} to ${listing.shipping.destinationCountry ?? "destination not supplied"}.`
                  : "Origin, destination, duties, and delivery timing are not fully supplied."}
            </p>
          </article>
          <article>
            <h3>{japaneseMarketplace ? "Japan-market handoff" : "International purchase"}</h3>
            <p>
              {proxyNote ??
                "International delivery and import fees depend on the marketplace and seller. ClosetSearch does not purchase or ship the item."}
            </p>
          </article>
        </div>
      </section>

      <PriceTrendPanel listingId={listing.id} locale={locale} timeZone={timeZone} />
    </article>
  );
}

interface DetailActions {
  renderSave?: (listing: Listing) => React.ReactNode;
}

export function ListingDetailRoutePage({ renderSave }: DetailActions) {
  const { listingId = "" } = useParams();
  return (
    <CatalogListing
      key={listingId}
      listingId={safeDecodeListingId(listingId)}
      renderSave={renderSave}
    />
  );
}

function CatalogListing({ listingId, renderSave }: DetailActions & { listingId: string }) {
  const locale = getPreferredLocale();
  const timeZone = getPreferredTimeZone();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{
    errorMessage?: string;
    listing?: ListingWithContext;
    retryable?: boolean;
    status: "loading" | "success" | "error";
  }>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    const timeout = AbortSignal.timeout(10_000);
    const signal = AbortSignal.any([controller.signal, timeout]);
    setState({ status: "loading" });
    // A card, a price comparison or a restored tab may predate a sale or price change.
    void fetchJson<unknown>(`/listings/${encodeURIComponent(listingId)}`, signal, "no-store")
      .then((response) => {
        signal.throwIfAborted();
        const listing = normalizeListingDetailPayload(response);
        if (!listing || listing.id !== listingId) {
          throw new Error("The listing response was incomplete.");
        }
        setState({ listing, status: "success" });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }

        const unavailable =
          error instanceof ApiClientError &&
          (error.status === 404 || error.code === "listing_not_found");
        setState({
          errorMessage: unavailable
            ? "This listing is no longer in the Closet Search catalog."
            : "We couldn’t verify this listing’s price and availability. Please try again.",
          retryable: !unavailable,
          status: "error",
        });
      });

    return () => controller.abort();
  }, [listingId, attempt]);

  if (state.status === "loading") {
    return (
      <section aria-live="polite" className="page-shell listing-detail-loading" role="status">
        <span className="skeleton-line skeleton-line--short" />
        <span className="skeleton-line" />
        <span className="skeleton-line skeleton-line--price" />
        Loading listing context…
      </section>
    );
  }

  if (state.status === "error" || !state.listing) {
    return (
      <section className="page-shell">
        <div className="state-card">
          <h1>Listing unavailable</h1>
          <p>{state.errorMessage ?? "The listing could not be loaded."}</p>
          <div className="state-card__action">
            {state.retryable ? (
              <button
                type="button"
                className="secondary-button"
                onClick={() => setAttempt((count) => count + 1)}
              >
                Retry listing
              </button>
            ) : null}
            <Link className="secondary-button link-button" to="/search">
              Return to search
            </Link>
          </div>
        </div>
      </section>
    );
  }

  return (
    <ListingDetail
      listing={state.listing}
      locale={locale}
      saveAction={renderSave?.(state.listing)}
      timeZone={timeZone}
    />
  );
}
