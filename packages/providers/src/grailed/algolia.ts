import {
  resolveCanonicalBrand,
  type Listing,
  type ListingCondition,
  type ListingMarketStatus,
  type ListingSeller,
  type SellerTrustTier,
} from "@closetsearch/shared";
import type { ProviderSearchQuery } from "../types.js";
import type { GrailedAlgoliaCredentials } from "./credentials.js";
import type { GrailedJsonClientResponse } from "./http-client.js";
import { createMoneyFromMinor } from "../money.js";
import { normalizeGrailedAlgoliaAppId, normalizeGrailedBaseUrl } from "./url-policy.js";

const activeListingsIndex = "Listing_production";
const soldListingsIndex = "Listing_sold_production";
const fallbackGrailedImageUrl = "https://closetsearch.dev/placeholders/grailed-listing.png";
export const GRAILED_ALGOLIA_HITS_PER_PAGE = 100;

type GrailedAlgoliaHit = Record<string, unknown>;

export interface GrailedAlgoliaResponse {
  hits?: GrailedAlgoliaHit[];
  hitsPerPage?: number;
  nbHits?: number;
  nbPages?: number;
  page?: number;
}

function asNumber(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === "string" && value.trim().length > 0) {
    const parsedValue = Number(value);
    return Number.isFinite(parsedValue) ? parsedValue : undefined;
  }

  return undefined;
}

function asRecord(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function asStringArray(value: unknown) {
  if (!Array.isArray(value)) {
    return undefined;
  }

  const values = value
    .map((entry) => (typeof entry === "string" ? entry.trim() : ""))
    .filter(Boolean);

  return values.length > 0 ? values : undefined;
}

function firstString(...values: unknown[]) {
  for (const value of values) {
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
  }

  return undefined;
}

function firstNumber(...values: unknown[]) {
  for (const value of values) {
    const normalizedValue = asNumber(value);

    if (normalizedValue !== undefined) {
      return normalizedValue;
    }
  }

  return undefined;
}

function normalizePath(pathOrUrl: string | undefined, providerListingId: string, baseUrl: string) {
  const value = firstString(pathOrUrl);
  const normalizedBaseUrl = normalizeGrailedBaseUrl(baseUrl);
  const normalizedPath = value || `/listings/${providerListingId}`;

  try {
    const url = new URL(normalizedPath, normalizedBaseUrl);

    return url.protocol === "https:" && url.origin === normalizedBaseUrl
      ? url.toString()
      : undefined;
  } catch {
    return undefined;
  }
}

function normalizeImageUrl(value: unknown) {
  const rawUrl = firstString(value);

  if (!rawUrl) {
    return fallbackGrailedImageUrl;
  }

  try {
    const url = new URL(rawUrl);
    return url.protocol === "https:" ? url.toString() : fallbackGrailedImageUrl;
  } catch {
    return fallbackGrailedImageUrl;
  }
}

function normalizeListingType(value: unknown) {
  switch (firstString(value)?.toLowerCase()) {
    case "auction":
      return "auction" as const;
    case "buy_now":
    case "fixed_price":
    case "instant":
      return "buy_now" as const;
    default:
      return "unknown" as const;
  }
}

function normalizeCondition(value: unknown): ListingCondition | undefined {
  switch (firstString(value)?.toLowerCase()) {
    case "new":
    case "new_with_tags":
    case "nwt":
      return "new_with_tags";
    case "new_without_tags":
    case "nwot":
      return "new_without_tags";
    case "excellent":
      return "excellent";
    case "good":
      return "good";
    case "fair":
      return "fair";
    case "unknown":
      return "unknown";
    default:
      return undefined;
  }
}

function normalizeSellerTrustTier(
  feedbackScore: number | undefined,
  feedbackCount: number | undefined,
): SellerTrustTier {
  if (feedbackScore === undefined && feedbackCount === undefined) {
    return "unknown";
  }

  if ((feedbackScore ?? 0) >= 4.8 && (feedbackCount ?? 0) >= 25) {
    return "trusted";
  }

  if ((feedbackScore ?? 0) >= 4 && (feedbackCount ?? 0) >= 5) {
    return "established";
  }

  return "unverified";
}

function normalizeSeller(hit: GrailedAlgoliaHit): ListingSeller | undefined {
  const seller = asRecord(hit.seller);
  const feedbackScore = firstNumber(
    seller?.feedback_score,
    seller?.feedbackScore,
    hit.seller_feedback_score,
    hit.sellerFeedbackScore,
  );
  const feedbackCount = firstNumber(
    seller?.feedback_count,
    seller?.feedbackCount,
    seller?.transactions_count,
    hit.seller_feedback_count,
    hit.sellerFeedbackCount,
  );
  const username = firstString(seller?.username, seller?.name, hit.seller_username, hit.sellerName);
  const trustTier = normalizeSellerTrustTier(feedbackScore, feedbackCount);

  if (
    !username &&
    feedbackScore === undefined &&
    feedbackCount === undefined &&
    trustTier === "unknown"
  ) {
    return undefined;
  }

  return {
    username,
    feedbackScore,
    feedbackCount,
    trustTier,
  };
}

export function getGrailedIndexName(marketScope: ListingMarketStatus | undefined) {
  return marketScope === "sold" ? soldListingsIndex : activeListingsIndex;
}

function createGrailedAlgoliaRequestUrl(credentials: GrailedAlgoliaCredentials, indexName: string) {
  const appId = normalizeGrailedAlgoliaAppId(credentials.appId);
  return `https://${appId}-dsn.algolia.net/1/indexes/${indexName}/query`;
}

function createGrailedAlgoliaRequestHeaders(
  baseUrl: string,
  credentials: GrailedAlgoliaCredentials,
) {
  const normalizedBaseUrl = normalizeGrailedBaseUrl(baseUrl);

  return {
    origin: normalizedBaseUrl,
    referer: `${normalizedBaseUrl}/`,
    "x-algolia-agent": "ClosetSearch Grailed Provider",
    "x-algolia-api-key": credentials.apiKey,
    "x-algolia-application-id": credentials.appId,
  };
}

export function createGrailedAlgoliaQueryPayload(query: ProviderSearchQuery, page: number) {
  const params = new URLSearchParams({
    hitsPerPage: String(GRAILED_ALGOLIA_HITS_PER_PAGE),
    page: String(Math.max(0, page - 1)),
    query: query.text,
  });

  if (query.marketScope === "sold") {
    params.set("analytics", "false");
  }

  return {
    params: params.toString(),
  };
}

export function createGrailedAlgoliaCredentialValidationPayload(queryText = "") {
  return {
    params: new URLSearchParams({
      hitsPerPage: "1",
      page: "0",
      query: queryText,
    }).toString(),
  };
}

export async function queryGrailedAlgolia(
  client: {
    postJson<T>(
      url: string,
      body: unknown,
      headers?: Record<string, string>,
    ): Promise<GrailedJsonClientResponse<T>>;
  },
  options: {
    baseUrl: string;
    credentials: GrailedAlgoliaCredentials;
    marketScope?: ListingMarketStatus;
    page: number;
    query: ProviderSearchQuery;
  },
) {
  const indexName = getGrailedIndexName(options.marketScope);

  return client.postJson<GrailedAlgoliaResponse>(
    createGrailedAlgoliaRequestUrl(options.credentials, indexName),
    createGrailedAlgoliaQueryPayload(options.query, options.page),
    createGrailedAlgoliaRequestHeaders(options.baseUrl, options.credentials),
  );
}

export async function validateGrailedAlgoliaCredentials(
  client: {
    postJson<T>(
      url: string,
      body: unknown,
      headers?: Record<string, string>,
    ): Promise<GrailedJsonClientResponse<T>>;
  },
  options: {
    baseUrl: string;
    credentials: GrailedAlgoliaCredentials;
    queryText?: string;
  },
) {
  return client.postJson<GrailedAlgoliaResponse>(
    createGrailedAlgoliaRequestUrl(options.credentials, activeListingsIndex),
    createGrailedAlgoliaCredentialValidationPayload(options.queryText ?? ""),
    createGrailedAlgoliaRequestHeaders(options.baseUrl, options.credentials),
  );
}

export function normalizeGrailedAlgoliaHit(
  hit: GrailedAlgoliaHit,
  options: {
    baseUrl: string;
    fetchedAt: string;
    marketScope?: ListingMarketStatus;
  },
): Listing | undefined {
  const providerListingId = firstString(hit.objectID, hit.id, hit.slug);
  const title = firstString(hit.title, hit.full_title, hit.name);

  if (
    !providerListingId ||
    providerListingId.length > 256 ||
    !/^[A-Za-z0-9][A-Za-z0-9._|:-]*$/.test(providerListingId) ||
    !title
  ) {
    return undefined;
  }

  const designer = asRecord(hit.designer) ?? asRecord(hit.brand);
  const firstDesigner = Array.isArray(hit.designers) ? asRecord(hit.designers[0]) : undefined;
  const brandName =
    firstString(designer?.name, firstDesigner?.name, hit.brand_name, hit.brand) ?? "Unknown Brand";
  const providerBrandSlug = firstString(designer?.slug, firstDesigner?.slug, hit.brand_slug);
  const marketStatus = options.marketScope ?? "active";
  const sale = marketStatus === "sold" ? asNumber(hit.sold_price_in_cents) : undefined;
  const soldMinor = sale !== undefined && Number.isSafeInteger(sale) && sale > 0 ? sale : undefined;
  const priceInCents =
    soldMinor ?? firstNumber(hit.price_in_cents, hit.priceInCents, asRecord(hit.price)?.amount);
  const currency = firstString(hit.currency, asRecord(hit.price)?.currency);
  const seller = normalizeSeller(hit);
  const trustTier = seller?.trustTier ?? "unknown";
  const exclusions: string[] = [];
  if (trustTier === "unverified") exclusions.push("seller_metadata_below_provider_confidence_gate");
  if (marketStatus === "sold" && soldMinor === undefined) exclusions.push("unconfirmed_sold_price");
  const tags = asStringArray(hit.tags) ?? asStringArray(hit.metadata_tags);
  const priceDropsCount = firstNumber(hit.price_drops_count, hit.priceDropsCount);
  const price =
    priceInCents !== undefined &&
    Number.isSafeInteger(priceInCents) &&
    priceInCents >= 0 &&
    currency
      ? createMoneyFromMinor(priceInCents, currency)
      : undefined;

  if (!price) {
    return undefined;
  }

  const sourceUpdatedAt = firstString(hit.updated_at, hit.created_at) ?? options.fetchedAt;
  const listedAt = firstString(hit.created_at);
  const imageUrl = normalizeImageUrl(
    firstString(
      hit.image_url,
      hit.photo_url,
      asRecord(hit.cover_photo)?.url,
      asRecord(hit.photo)?.url,
    ),
  );
  const sourceUrl = normalizePath(
    firstString(hit.url, hit.path, hit.canonical_path),
    providerListingId,
    options.baseUrl,
  );

  if (!sourceUrl) {
    return undefined;
  }

  return {
    id: `grailed:${providerListingId}`,
    providerId: "grailed",
    providerListingId,
    source: {
      id: "grailed",
      name: "Grailed",
      dataOrigin: "authorized_scraping",
      isMock: false,
    },
    sourceUrl,
    title,
    brand: resolveCanonicalBrand(brandName, providerBrandSlug),
    imageUrl,
    images: [
      {
        url: imageUrl,
        role: "primary",
        alt: title,
      },
    ],
    price,
    pricing: {
      original: price,
    },
    category: firstString(hit.category, hit.category_name),
    size: firstString(hit.size, hit.size_label, hit.size_name),
    condition: normalizeCondition(hit.condition),
    listingType: normalizeListingType(hit.listing_type ?? hit.sale_type),
    fetchedAt: options.fetchedAt,
    analyticsEligibility: {
      eligible: !exclusions.length,
      exclusionReasons: exclusions.length ? exclusions : undefined,
    },
    attribution: {
      destinationUrl: sourceUrl,
      displayText: "View on Grailed",
      marketplaceName: "Grailed",
      required: true,
    },
    freshness: {
      observedAt: options.fetchedAt,
      sourceUpdatedAt,
      status: "fresh",
    },
    lifecycle: {
      lastSeenAt: options.fetchedAt,
      listedAt,
      observedAt: options.fetchedAt,
      soldAt: marketStatus === "sold" ? firstString(hit.sold_at) : undefined,
      sourceUpdatedAt,
      status: marketStatus,
    },
    seller,
    market: {
      status: marketStatus,
      askingPrice: marketStatus === "active" ? price : undefined,
      soldPrice: soldMinor !== undefined ? price : undefined,
      tags,
      priceDropsCount,
      isExcludedFromAnalytics: exclusions.length > 0,
    },
  };
}

export function createGrailedPagination(response: GrailedAlgoliaResponse, providerPage: number) {
  const totalCount = firstNumber(response.nbHits);
  const totalPages = firstNumber(response.nbPages);
  const hasMore = totalPages !== undefined ? providerPage < totalPages : false;

  return {
    page: providerPage,
    pageSize:
      firstNumber(response.hitsPerPage, GRAILED_ALGOLIA_HITS_PER_PAGE) ??
      GRAILED_ALGOLIA_HITS_PER_PAGE,
    hasMore,
    nextPage: hasMore ? providerPage + 1 : undefined,
    totalCount,
  };
}
