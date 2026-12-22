import type { UnderpricedListingSignal } from "@closetsearch/shared";
import { Link } from "react-router-dom";
import { formatDateTime, formatMoney } from "../product-formatting";

const sources: Record<string, string> = {
  ebay: "eBay",
  grailed: "Grailed",
  depop: "Depop",
  "mercari-jp": "Mercari Japan",
  "yahoo-auctions-jp": "Yahoo! Auctions Japan",
};

export function PriceEvidence({ signal }: { signal: UnderpricedListingSignal }) {
  const { basis, comparableCount, evidence, observedCurrency } = signal;
  if (!evidence?.length || !basis) return null;
  const sold = basis === "confirmed_sold";
  return (
    <details className="price-evidence">
      <summary>{sold ? "Review confirmed sales" : "Review asking prices"}</summary>
      <p>
        Showing {evidence.length} of {comparableCount} {sold ? "sales" : "asks"} in{" "}
        {observedCurrency}.{" "}
        {comparableCount % 2 === 0
          ? "The median is the average of the two middle prices."
          : "The middle price is the median."}
      </p>
      <ol>
        {evidence.map((row) => (
          <li key={row.listingId}>
            <Link to={"/listings/" + encodeURIComponent(row.listingId)}>
              <span>
                <strong>{row.listingTitle}</strong>
                <small>
                  {Object.hasOwn(sources, row.source) ? sources[row.source] : row.source}
                  {" · "}Observed{" "}
                  <time dateTime={row.observedAt}>{formatDateTime(row.observedAt)}</time>
                </small>
              </span>
              <span className="price-evidence__amount">
                <strong>{formatMoney({ amount: row.price, currency: observedCurrency })}</strong>
                <small>{row.position}</small>
              </span>
            </Link>
          </li>
        ))}
      </ol>
      <p>Prices and availability may have changed since these observations.</p>
    </details>
  );
}
