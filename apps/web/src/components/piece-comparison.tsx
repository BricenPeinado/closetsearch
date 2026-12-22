import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  pieceIdentity,
  pieceOffers,
  usdCents,
  usdPrice,
  type Listing,
  type SearchResponse,
} from "@closetsearch/shared";
import { fetchJson } from "../api-client";
import { formatMoney } from "../product-formatting";

export function PieceComparison({ listing, locale }: { listing: Listing; locale: string }) {
  const identity = pieceIdentity(listing.brand.name, listing.translatedTitle ?? listing.title);
  const query = identity?.query;
  const [result, setResult] = useState<SearchResponse>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [sameSize, setSameSize] = useState(false);
  useEffect(() => {
    if (!query) return;
    const controller = new AbortController();
    setFailed(false);
    setResult(undefined);
    const params = new URLSearchParams({
      q: query,
      listingType: "buy_now",
      marketScope: "active",
      pageSize: "48",
    });
    void fetchJson<SearchResponse>("/search?" + params, controller.signal)
      .then((response) => {
        if (!controller.signal.aborted) setResult(response);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [query, attempt]);
  const matches = pieceOffers(listing, result?.listings ?? []);
  const offers = sameSize
    ? matches.filter(
        (item) => item.size?.trim().toLowerCase() === listing.size?.trim().toLowerCase(),
      )
    : matches;
  const current =
    listing.listingType === "buy_now" &&
    (listing.lifecycle?.status ?? listing.market?.status) === "active"
      ? usdCents(listing)
      : undefined;
  const cheapest = offers[0] && usdCents(offers[0]);
  const savings = current && cheapest && current > cheapest ? current - cheapest : undefined;
  return (
    <section className="piece-compare" aria-labelledby="compare-heading">
      <div className="piece-compare__header">
        <div>
          <p className="eyebrow">Other listings</p>
          <h2 id="compare-heading">Compare prices</h2>
        </div>
        {listing.size && matches.length > 0 ? (
          <button
            type="button"
            className="secondary-button"
            aria-pressed={sameSize}
            onClick={() => setSameSize(!sameSize)}
          >
            Size {listing.size} only
          </button>
        ) : null}
      </div>
      {!query ? (
        <p>We need a more specific model name to compare this piece.</p>
      ) : failed ? (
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
              ? "Lowest matching ask is " +
                formatMoney({ amount: savings / 100, currency: "USD" }, locale) +
                " less. "
              : ""}
            Likely matches based on the brand and model in each title. Check the edition, size and
            condition. Prices exclude shipping and import fees.
          </p>
          <ul>
            {offers.map((item) => {
              const usd = usdPrice(item);
              const original = item.pricing?.original ?? item.price;
              return (
                <li key={item.id}>
                  <Link to={"/listings/" + encodeURIComponent(item.id)} state={{ listing: item }}>
                    <img
                      width="64"
                      height="72"
                      alt=""
                      loading="lazy"
                      src={item.imageUrl}
                      onError={(e) => {
                        e.currentTarget.src = "/listing-placeholder.svg";
                      }}
                    />
                    <span>
                      <strong>{item.title}</strong>
                      <small>
                        {[
                          item.source.name,
                          item.size ? "Size " + item.size : "Size unknown",
                          item.condition?.replaceAll("_", " "),
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                    </span>
                    <span className="piece-compare__amount">
                      <strong>{formatMoney(usd ?? original, locale)}</strong>
                      {original.currency !== "USD" ? (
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
      <Link
        className="piece-compare__all"
        to={"/search?" + new URLSearchParams({ q: query ?? listing.title })}
      >
        Search for this piece →
      </Link>
    </section>
  );
}
