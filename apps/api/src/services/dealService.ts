import {
  exactMinorUnits,
  getCurrencyFractionDigits,
  pieceIdentity,
  type PriceSnapshot,
  type UnderpricedListingSignal,
} from "@closetsearch/shared";
import { getMinimumComparableSampleSize } from "./marketRangeService.js";

interface Observation {
  row: PriceSnapshot;
  minor: number;
}
interface Segment {
  size?: string;
  sold: Observation[];
  active: Observation[];
}
const day = 86400000;
function priceOrder(a: Observation, b: Observation) {
  return a.minor - b.minor || a.row.listingId.localeCompare(b.row.listingId);
}

/** Compare the latest distinct offers per model. Never mix asking and sold
 * evidence. Index once and use order statistics so a popular model doesn't
 * create one full catalogue scan for every candidate. */
export function findDeals(
  observations: PriceSnapshot[],
  now = Date.now(),
): UnderpricedListingSignal[] {
  const groups = new Map<string, Segment>();
  const latest = new Map<string, PriceSnapshot>();
  for (const row of observations) {
    const key = JSON.stringify([row.source, row.sourceListingId]);
    const previous = latest.get(key);
    if (!previous || previous.observationSequence < row.observationSequence) latest.set(key, row);
  }
  for (const row of latest.values()) {
    const age = now - Date.parse(row.marketStatus === "sold" ? row.observedAt : row.lastSeenAt);
    if (
      !Number.isFinite(age) ||
      age < 0 ||
      age > (row.marketStatus === "sold" ? 90 : 7) * day ||
      row.source === "mock" ||
      row.listingType !== "buy_now" ||
      !row.condition ||
      row.condition === "unknown" ||
      !Number.isFinite(row.normalizedPriceAmount) ||
      row.normalizedPriceAmount <= 0 ||
      !/^[A-Z]{3}$/.test(row.normalizedPriceCurrency)
    )
      continue;
    const minor = exactMinorUnits({
      currency: row.normalizedPriceCurrency,
      amount: row.normalizedPriceAmount,
    });
    if (minor === undefined) continue;
    const model = pieceIdentity(row.brand, row.title, row);
    if (!model || model.sizeConflict) continue;
    const key = JSON.stringify([
      model.key,
      model.color,
      model.material,
      row.condition,
      model.taggedSize,
      row.normalizedPriceCurrency,
    ]);
    const segment = groups.get(key) ?? { active: [], sold: [], size: model.taggedSize };
    segment[row.marketStatus].push({ row, minor });
    groups.set(key, segment);
  }
  const deals: UnderpricedListingSignal[] = [];
  const threshold = getMinimumComparableSampleSize();
  for (const { active, sold, size } of groups.values()) {
    const useSold = sold.length >= threshold;
    // A small set of actual sales should never be masked by optimistic asking prices.
    if (!useSold && (sold.length || active.length <= threshold)) continue;
    const pool = (useSold ? sold : active).sort(priceOrder);
    const n = pool.length - (useSold ? 0 : 1);
    // The endpoints and median are auditable without exposing the whole pool
    // or rescanning a large group for every candidate.
    const lower = Math.floor((n - 1) / 2);
    const upper = Math.floor(n / 2);
    const positions = [...new Set([0, lower, upper, n - 1])];
    for (const [index, { row: item, minor }] of active.entries()) {
      const peerAt = (i: number) => pool[i + (!useSold && i >= index ? 1 : 0)];
      const valueAt = (i: number) => peerAt(i).row.normalizedPriceAmount;
      // Twice the median preserves half-cent and half-yen midpoints.
      const twiceMedian = BigInt(peerAt(lower).minor) + BigInt(peerAt(upper).minor);
      const discount = Number(((twiceMedian - 2n * BigInt(minor)) * 100n) / twiceMedian);
      if (discount < 15) continue;
      const scale = 10 ** getCurrencyFractionDigits(item.normalizedPriceCurrency);
      const median = Number(twiceMedian) / (2 * scale);
      const price = item.normalizedPriceAmount;
      const belowRange = price < valueAt(0);
      const basis = useSold ? "confirmed_sold" : "observed_asking";
      const evidence = useSold ? "confirmed sales" : "other asking prices";
      deals.push({
        id: item.listingId + ":" + basis,
        listingId: item.listingId,
        listingTitle: item.title!,
        brand: item.brand,
        category: item.category,
        source: item.source,
        imageUrl: item.imageUrl,
        observedAt: item.lastSeenAt,
        currentPrice: price,
        currentCurrency: item.normalizedPriceCurrency,
        comparableCount: n,
        evidence: positions.map((position) => {
          const peer = peerAt(position).row;
          return {
            listingId: peer.listingId,
            listingTitle: peer.title!,
            source: peer.source,
            price: peer.normalizedPriceAmount,
            observedAt: useSold ? peer.observedAt : peer.lastSeenAt,
            position: position === 0 ? "low" : position === n - 1 ? "high" : "middle",
          };
        }),
        comparisonScope: "Model, condition" + (size ? ", size " + size : " (size unknown)"),
        basis,
        label: discount + "% below " + (useSold ? "sold" : "asking") + " median",
        observedCurrency: item.normalizedPriceCurrency,
        observedMedianPrice: median,
        observedMinPrice: valueAt(0),
        observedMaxPrice: valueAt(n - 1),
        signalStrength: belowRange ? "below_observed_range" : "below_observed_median",
        summary:
          "Compared with " +
          n +
          " " +
          evidence +
          " for this model in " +
          item.condition!.replaceAll("_", " ") +
          " condition. " +
          (useSold
            ? "Sales observed in the last 90 days."
            : "Asking prices observed in the last 7 days. Sale prices are unavailable."),
      });
    }
  }
  return deals.sort(
    (a, b) =>
      Number(b.basis === "confirmed_sold") - Number(a.basis === "confirmed_sold") ||
      a.currentPrice / a.observedMedianPrice - b.currentPrice / b.observedMedianPrice ||
      a.id.localeCompare(b.id),
  );
}
