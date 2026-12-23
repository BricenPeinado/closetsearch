import type { Listing } from "@closetsearch/shared";

function createListingClientDedupeKey(listing: Listing) {
  if (listing.providerId && listing.providerListingId) {
    return listing.providerId + ":" + listing.providerListingId;
  }

  if (listing.source.id && listing.sourceUrl) {
    return listing.source.id + ":" + listing.sourceUrl;
  }

  return listing.id;
}

export function mergeUniqueListings(current: Listing[], incoming: Listing[]) {
  const mergedListings = [...current];
  const seenKeys = new Set(current.map(createListingClientDedupeKey));

  for (const listing of incoming) {
    const dedupeKey = createListingClientDedupeKey(listing);

    if (seenKeys.has(dedupeKey)) {
      continue;
    }

    seenKeys.add(dedupeKey);
    mergedListings.push(listing);
  }

  return mergedListings;
}

// The API keeps only recent duplicate keys. A much older overlap can still
// yield an entirely familiar page in a long browser session.
export function appendListingPage(current: Listing[], incoming: Listing[]) {
  const listings = mergeUniqueListings(current, incoming);
  return { listings, manualLoad: listings.length === current.length };
}
