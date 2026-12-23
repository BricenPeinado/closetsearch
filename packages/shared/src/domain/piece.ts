import { brandFromTitle, resolveCanonicalBrand } from "./brand-registry.js";
import { exactMinorUnits, listedConversion } from "./currency.js";
import { listingStatus, type Listing, type Money } from "./listing.js";
import { readTaggedSize } from "./tagged-size.js";

const categories = new Set(
  "boot shoe sneaker mule heel sandal loafer derby trainer runner jacket coat pant jean trouser denim blazer shirt tee hoodie sweater cardigan knit dress skirt bag backpack wallet belt scarf hat cap sunglass ring necklace vest short sweatshirt parka outerwear top suit".split(
    " ",
  ),
);
const noise = new Set(
  "new nwt nwot bnwt preowned used vintage authentic genuine original rare grail archive runway unisex men mens women womens s size sz eu us uk it fr excellent good condition with tags in the and of a an pair for".split(
    " ",
  ),
);
const colors = new Set(
  "black white offwhite grey gray brown tan beige silver blue red green navy pink yellow orange purple khaki cream indigo burgundy ivory".split(
    " ",
  ),
);
const materials = new Set(
  "leather cotton wool silk suede rubber nylon polyester canvas".split(" "),
);
// A fastening distinguishes editions of a known model. On its own it is
// too generic to identify a model or justify a price comparison.
const fastenings = new Set([
  "laceup",
  "slipon",
  "pullon",
  "zip",
  "sidezip",
  "backzip",
  "frontzip",
  "doublezip",
  "halfzip",
  "fullzip",
  "quarterzip",
]);
const generic = new Set([
  ...fastenings,
  ...materials,
  ..."distressed oversized cropped long sleeve logo graphic cargo high low wide leg up lace winter snow quilted chunky classic basic sole platform slim fit straight double breasted padded bomber biker military puffer short hooded down".split(
    " ",
  ),
]);

function words(text: string) {
  return (
    text
      .normalize("NFKD")
      .replace(/\p{Mark}/gu, "")
      .toLowerCase()
      .replace(/['’]/g, "")
      .match(/[\p{Letter}\p{Number}]+/gu) ?? []
  );
}

function titleWords(text: string) {
  return words(text)
    .join(" ")
    .replace(/\blace ?up\b/g, "laceup")
    .replace(/\b(slip|pull) on\b/g, "$1on")
    .replace(/\bzip(?:ped|per| ?up)?\b/g, "zip")
    .replace(/\b(side|back|front|double|half|full|quarter) zip\b/g, "$1zip")
    .split(" ");
}

function singular(token: string) {
  const stem = token.replace(/s$/, "");
  return categories.has(stem) ? stem : token;
}

/** A conservative title fingerprint. A brand and garment type by themselves
 * are never evidence of the same model. Keep season and variant tokens. */
export function pieceIdentity(
  brandName?: string,
  title?: string,
  attributes: Pick<Listing, "color" | "material" | "size"> = {},
) {
  if (!title) return;
  let brand = resolveCanonicalBrand(brandName);
  // When search summaries omit brand aspects, use an unambiguous designer
  // prefix only for candidate matching. Never rewrite the marketplace record.
  if (["unknown", "unknown-brand"].includes(brand.slug)) {
    const inferred = brandFromTitle(title);
    if (!inferred) return;
    brand = inferred;
  }
  if (["unknown", "unknown-brand", "unbranded", "other", "no-brand"].includes(brand.slug)) return;
  const aliases = new Set([brand.name, brand.slug, ...(brand.aliases ?? [])].flatMap(words));
  const size = readTaggedSize(title, attributes.size);
  const tokens = titleWords(size.strippedTitle);
  const terms = [
    ...new Set(
      tokens.filter((t) => !aliases.has(t) && !noise.has(t) && !colors.has(t)).map(singular),
    ),
  ];
  const kinds = terms.filter((t) => categories.has(t));
  const model = terms.filter((t) => !categories.has(t) && !generic.has(t));
  if (!kinds.length || !model.some((t) => t.length >= 3 && /\p{Letter}/u.test(t))) return;
  const qualifiers = terms.filter(
    (t) =>
      !generic.has(t) ||
      fastenings.has(t) ||
      ["high", "low", "mini", "platform", "cropped", "short", "long", "wide", "slim"].includes(t),
  );
  const signature = qualifiers.sort().join(" ");
  return {
    key: brand.slug + "|" + signature,
    searchTerms: qualifiers,
    query: [brand.name, ...model, ...kinds].join(" "),
    taggedSize: size.label,
    sizeConflict: size.conflict,
    color: normalized(attributes.color) ?? titleVariant(tokens, colors),
    material: normalized(attributes.material) ?? titleVariant(tokens, materials),
  };
}

function titleVariant(tokens: string[], vocabulary: Set<string>) {
  const values = tokens.filter((token) => vocabulary.has(token));
  return normalized([...new Set(values)].sort().join(" "));
}

function normalized(value?: string) {
  return (
    value
      ?.trim()
      .toLowerCase()
      .replace(/\bgray\b/g, "grey") || undefined
  );
}

export function pieceOffers(target: Listing, candidates: Listing[]) {
  const title = target.translatedTitle ?? target.title;
  const identity = pieceIdentity(target.brand.name, title, target);
  if (!identity) return [];
  const seen = new Set([
    target.id,
    target.sourceUrl,
    target.providerId + ":" + target.providerListingId,
  ]);
  const mock = (l: Listing) =>
    l.providerId === "mock" || l.source.isMock === true || l.source.dataOrigin === "mock";
  return candidates
    .filter((item) => {
      const sourceKey = item.providerId + ":" + item.providerListingId;
      if (
        seen.has(item.id) ||
        seen.has(item.sourceUrl) ||
        seen.has(sourceKey) ||
        mock(item) !== mock(target) ||
        item.listingType !== "buy_now" ||
        listingStatus(item) !== "active" ||
        !(item.price.amount > 0)
      )
        return false;
      const other = pieceIdentity(item.brand.name, item.translatedTitle ?? item.title, item);
      if (other?.key !== identity.key) return false;
      if (identity.color && other.color && identity.color !== other.color) return false;
      if (identity.material && other.material && identity.material !== other.material) {
        return false;
      }
      seen.add(item.id);
      seen.add(sourceKey);
      seen.add(item.sourceUrl);
      return true;
    })
    .sort(
      (a, b) => (usdCents(a) ?? Infinity) - (usdCents(b) ?? Infinity) || a.id.localeCompare(b.id),
    );
}

export function usdPrice(item: Listing): Money | undefined {
  const original = item.pricing?.original ?? item.price;
  if (original.currency === "USD") return original;
  return listedConversion(item, "USD");
}

export function usdCents(item: Listing) {
  const money = usdPrice(item);
  if (!money) return;
  const cents = exactMinorUnits(money);
  return cents !== undefined && cents > 0 ? cents : undefined;
}
