import type { Listing } from "@closetsearch/shared";
import { useState } from "react";

// The local boot examples have no licensed product photos. Show a sample
// inventory label without contacting the placeholder domain.
export function ListingPhoto({
  listing,
  src,
  className,
  compact = false,
  priority = false,
}: {
  listing: Listing;
  src: string;
  className?: string;
  compact?: boolean;
  priority?: boolean;
}) {
  const [failedSource, setFailedSource] = useState<string>();
  if (src?.startsWith("https://mock.closetsearch.dev/")) {
    const number = listing.providerListingId?.split("-").at(-1);
    return (
      <div
        className={"sample-label" + (compact ? " sample-label--small" : "")}
        role="img"
        aria-label="Sample listing without a product photo"
      >
        <div aria-hidden="true">
          <span>Sample {number}</span>
          {!compact && <strong>{listing.brand.name}</strong>}
          <em>{compact ? listing.size : "EU " + listing.size}</em>
          {!compact && (
            <span>
              {listing.category} · {listing.condition?.replaceAll("_", " ")}
            </span>
          )}
        </div>
      </div>
    );
  }
  return (
    <img
      alt={compact ? "" : listing.title}
      className={className}
      decoding="async"
      width={compact ? 64 : undefined}
      height={compact ? 72 : undefined}
      loading={priority ? "eager" : "lazy"}
      onError={() => setFailedSource(src)}
      src={src && failedSource !== src ? src : "/listing-placeholder.svg"}
    />
  );
}
