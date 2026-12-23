import type { ListingCondition, ListingMarketStatus, ListingType } from "./listing.js";

export interface PriceSnapshot {
  id: string;
  observationSequence: number;
  listingId: string;
  source: string;
  sourceListingId: string;
  brand?: string;
  category?: string;
  title?: string;
  imageUrl?: string;
  priceAmount: number;
  priceCurrency: string;
  normalizedPriceAmount: number;
  normalizedPriceCurrency: string;
  color?: string;
  material?: string;
  condition?: ListingCondition;
  size?: string;
  listingType: ListingType;
  marketStatus: ListingMarketStatus;
  sourceUrl: string;
  observedAt: string;
  lastSeenAt: string;
}

export interface ObservedMarketRange {
  averagePrice: number;
  count: number;
  currency: string;
  latestObservationAt: string;
  lowerQuartilePrice?: number;
  maxPrice: number;
  medianPrice: number;
  minPrice: number;
  upperQuartilePrice?: number;
}

export interface BrandMarketSummary {
  basis?: "confirmed_sold" | "observed_asking";
  brand: string;
  range: ObservedMarketRange;
}

export interface CategoryMarketSummary {
  basis?: "confirmed_sold" | "observed_asking";
  category: string;
  range: ObservedMarketRange;
}

export interface AnalyticsDataQuality {
  comparableListingCount: number;
  note: string;
  sampleSizeThreshold: number;
  status: "empty" | "limited" | "observed";
}

export interface AnalyticsDisclaimer {
  label: string;
  text: string;
}

export interface ListingPriceComparison {
  comparableCount: number;
  comparisonScope: string;
  currentCurrency: string;
  currentPrice: number;
  label: string;
  listingId: string;
  message: string;
  observedRange?: ObservedMarketRange;
  status: "currency_mismatch" | "limited_data" | "missing_price" | "observed";
}

export interface UnderpricedListingSignal {
  basis?: "confirmed_sold" | "observed_asking";
  brand?: string;
  category?: string;
  comparableCount: number;
  comparisonScope: string;
  currentCurrency: string;
  currentPrice: number;
  /** Range endpoints and middle observations, ordered by price in observedCurrency. */
  evidence?: Array<{
    listingId: string;
    listingTitle: string;
    source: string;
    price: number;
    observedAt: string;
    position: "low" | "middle" | "high";
  }>;
  id: string;
  imageUrl?: string;
  label: string;
  listingId: string;
  listingTitle: string;
  observedAt: string;
  observedCurrency: string;
  observedMaxPrice: number;
  observedMedianPrice: number;
  observedMinPrice: number;
  signalStrength: "below_observed_median" | "below_observed_range" | "near_observed_range";
  source: string;
  summary: string;
}

export interface PremiumAccess {
  userId: string;
  isPremium: boolean;
  planName: string;
  expiresAt?: string;
}

export interface AnalyticsOverview {
  dataQuality: AnalyticsDataQuality;
  disclaimers: AnalyticsDisclaimer[];
  latestObservationAt?: string;
  observedBrandCount: number;
  observedCategoryCount: number;
  observedListingCount: number;
  underMarketSignalCount: number;
}
