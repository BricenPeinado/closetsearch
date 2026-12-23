import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  listingStatus,
  pieceIdentity,
  pieceOffers,
  readTaggedSize,
  usdCents,
  usdPrice,
  type Listing,
  type SearchResponse,
} from "@closetsearch/shared";
import { fetchJson } from "../api-client";
import { mergeUniqueListings } from "../listing-pagination";
import { formatMinorMoney, formatMoney } from "../product-formatting";
import { compareShippingQuotes, quoteWithShipping } from "../offer-pricing";
import { ListingPhoto } from "./listing-photo";

// Move focus without a route change so Back still returns to the search.
function jumpToHeading(id: string) {
  const heading = document.getElementById(id);
  if (!heading) return;
  const target = heading.closest(".piece-compare") ?? heading;
  const headerBottom = document.querySelector(".topbar")?.getBoundingClientRect().bottom ?? 0;
  heading.focus({ preventScroll: true });
  window.scrollBy({
    top: target.getBoundingClientRect().top - Math.max(0, headerBottom) - 16,
    behavior: "instant",
  });
}

export function ListingJump({ to }: { to: "listing-title" | "compare-heading" }) {
  const compare = to === "compare-heading";
  return (
    <button
      type="button"
      className="listing-jump"
      aria-controls={to}
      onClick={() => jumpToHeading(to)}
    >
      {compare ? "Jump to price comparison" : "Back to listing"}
      <span aria-hidden="true">{compare ? "↓" : "↑"}</span>
    </button>
  );
}

export function PieceComparison({ listing, locale }: { listing: Listing; locale: string }) {
  const identity = pieceIdentity(
    listing.brand.name,
    listing.translatedTitle ?? listing.title,
    listing,
  );
  const query = identity?.query;
  const [result, setResult] = useState<SearchResponse>();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [cursor, setCursor] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const [sameSize, setSameSize] = useState(false);
  const [includeShipping, setIncludeShipping] = useState(false);
  useEffect(() => {
    if (!query) return;
    const controller = new AbortController();
    setFailed(false);
    setBusy(true);
    const params = new URLSearchParams({
      q: query,
      listingType: "buy_now",
      marketScope: "active",
      pageSize: "48",
    });
    if (cursor) params.set("cursor", cursor);
    void fetchJson<SearchResponse>("/search?" + params, controller.signal)
      .then((response) => {
        if (controller.signal.aborted) return;
        setResult((previous) => {
          if (!previous || !cursor) return response;
          const providers = new Map(previous.providers?.map((p) => [p.providerId, p]));
          for (const p of response.providers ?? []) {
            if (
              !providers.get(p.providerId)?.degraded &&
              providers.get(p.providerId)?.status !== "failure"
            )
              providers.set(p.providerId, p);
          }
          return {
            ...response,
            providers: [...providers.values()],
            listings: mergeUniqueListings(previous.listings, response.listings),
          };
        });
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [query, attempt, cursor]);
  const next = result?.pagination?.hasMore ? result.pagination.nextCursor : undefined;
  const matches = pieceOffers(listing, result?.listings ?? []).map((item) => ({
    item,
    quote: includeShipping ? quoteWithShipping(item) : undefined,
    size: readTaggedSize(item.translatedTitle ?? item.title, item.size),
  }));
  const currentQuote = includeShipping ? quoteWithShipping(listing) : undefined;
  const destination = currentQuote?.destination;
  if (includeShipping) {
    matches.sort((a, b) => compareShippingQuotes(a.quote, b.quote, destination));
  }
  const offers = sameSize
    ? matches.filter(({ size }) => size.label && size.label === identity?.taggedSize)
    : matches;
  const current = includeShipping
    ? currentQuote?.cents
    : listing.listingType === "buy_now" && listingStatus(listing) === "active"
      ? usdCents(listing)
      : undefined;
  const first = offers[0];
  const cheapest = includeShipping
    ? destination && first?.quote?.destination === destination
      ? first.quote.cents
      : undefined
    : first && usdCents(first.item);
  const savings = current && cheapest && current > cheapest ? current - cheapest : undefined;
  return (
    <section className="piece-compare" aria-labelledby="compare-heading">
      <div className="piece-compare__header">
        <div>
          <p className="eyebrow">Other listings</p>
          <h2 id="compare-heading" tabIndex={-1}>
            Compare prices
          </h2>
        </div>
        {identity?.taggedSize && matches.length > 0 ? (
          <button
            type="button"
            className="secondary-button"
            aria-pressed={sameSize}
            onClick={() => setSameSize(!sameSize)}
          >
            Size {identity.taggedSize} only
          </button>
        ) : null}
      </div>
      {matches.length > 0 ? (
        <div className="piece-compare__shipping">
          <label>
            <input
              type="checkbox"
              checked={includeShipping}
              onChange={(event) => setIncludeShipping(event.target.checked)}
            />
            Include quoted shipping
          </label>
          {currentQuote ? (
            <span>
              {currentQuote.cents !== undefined
                ? "This listing · " +
                  formatMinorMoney(currentQuote.cents, "USD", locale) +
                  (destination ? " to " + destination : " · Destination unknown")
                : "This listing · " + currentQuote.note}
            </span>
          ) : current !== undefined ? (
            <span>This listing · {formatMinorMoney(current, "USD", locale)} before shipping</span>
          ) : null}
        </div>
      ) : null}
      {identity?.sizeConflict ? (
        <p>Size labels differ on this listing. Check the seller’s measurements before comparing.</p>
      ) : null}
      {!query ? (
        <p>We need a more specific model name to compare this piece.</p>
      ) : failed && !result ? (
        <p role="alert">
          We couldn’t check other listings.{" "}
          <button
            type="button"
            className="secondary-button"
            onClick={() => setAttempt((n) => n + 1)}
          >
            Try again
          </button>
        </p>
      ) : !result ? (
        <p role="status">Checking for other listings…</p>
      ) : !offers.length ? (
        <p role="status">
          {sameSize
            ? "No matching offers in this tagged size."
            : "No other active offers matched this model in the results checked."}
        </p>
      ) : (
        <>
          <p role="status">
            {savings
              ? (includeShipping
                  ? "Lowest comparable subtotal is "
                  : "Lowest matching price checked is ") +
                formatMoney({ amount: savings / 100, currency: "USD" }, locale) +
                " less. "
              : ""}
            Likely matches based on the brand and model in each title. Check the edition, size and
            condition.{" "}
            {includeShipping ? (
              <>
                {destination
                  ? "Quotes to " + destination + " come first. "
                  : "No destination to compare against. "}
                Check delivery, taxes and import fees. Item-only prices follow quoted subtotals.
              </>
            ) : (
              "Prices exclude shipping and import fees."
            )}
          </p>
          <ul>
            {offers.map(({ item, size, quote }) => {
              const usd = usdPrice(item);
              const original = item.pricing?.original ?? item.price;
              return (
                <li key={item.id}>
                  <Link to={"/listings/" + encodeURIComponent(item.id)}>
                    <ListingPhoto listing={item} src={item.imageUrl} compact />
                    <span>
                      <strong>{item.title}</strong>
                      <small>
                        {[
                          item.source.name,
                          size.conflict
                            ? "Check size"
                            : size.label
                              ? "Size " + size.label
                              : "Size unknown",
                          item.condition?.replaceAll("_", " "),
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                      {quote ? (
                        <small>
                          {quote.cost
                            ? formatMoney(original, locale) +
                              (quote.cost.amount === 0
                                ? " · Free shipping"
                                : " + " + formatMoney(quote.cost, locale) + " shipping") +
                              (quote.destination
                                ? " to " + quote.destination
                                : " · Destination unknown") +
                              (quote.note ? " · " + quote.note : "")
                            : [
                                quote.note,
                                usd && original.currency !== "USD"
                                  ? formatMoney(original, locale)
                                  : undefined,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                        </small>
                      ) : null}
                      {destination && quote?.destination && destination !== quote.destination ? (
                        <small>Different destination</small>
                      ) : null}
                    </span>
                    <span className="piece-compare__amount">
                      <strong>
                        {quote?.cents !== undefined
                          ? formatMinorMoney(quote.cents, "USD", locale)
                          : formatMoney(usd ?? original, locale)}
                      </strong>
                      {quote ? (
                        <small>{quote.cents !== undefined ? "USD subtotal" : "Item only"}</small>
                      ) : original.currency !== "USD" ? (
                        <small>{usd ? formatMoney(original, locale) : "USD unavailable"}</small>
                      ) : (
                        <small>USD</small>
                      )}
                    </span>
                    <span aria-hidden="true">↗</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {result?.providers?.some((p) => p.status === "failure" || p.degraded) ? (
        <small>Some marketplaces couldn’t be checked.</small>
      ) : null}
      {result && failed ? (
        <p role="alert">Couldn’t check more listings. Your previous matches are still here.</p>
      ) : null}
      {next && (busy || failed || next !== cursor) ? (
        <div className="piece-compare__more">
          <button
            type="button"
            className="secondary-button"
            disabled={busy}
            onClick={() => {
              if (failed) setAttempt((n) => n + 1);
              else setCursor(next);
            }}
          >
            {busy ? "Checking listings…" : failed ? "Retry comparison" : "Check more listings"}
          </button>
        </div>
      ) : null}
      <div className="piece-compare__links">
        <Link
          className="piece-compare__all"
          to={"/search?" + new URLSearchParams({ q: query ?? listing.title })}
        >
          Search for this piece →
        </Link>
        <ListingJump to="listing-title" />
      </div>
    </section>
  );
}
