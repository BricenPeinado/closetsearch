// Keep the sizing system on the tag. Never convert between regions or infer a
// size from an unmarked model number, season or price in a marketplace title.
const regional =
  /\b(eu|us|uk|it|fr|jp)\s*(?:size|sz)?\s*[:.-]?\s*(\d{1,3}(?:[.,]\d)?|x{0,3}[sml])\b/gi;
const trailingRegion = /\b(\d{1,3}(?:[.,]\d)?)\s*(eu|us|uk|it|fr|jp)\b/gi;
const marked = /\b(?:size|sz)\s*[:.-]?\s*(\d{1,3}(?:[.,]\d)?|x{0,3}[sml])\b/gi;

export function readTaggedSize(title: string, size?: string) {
  const systems = new Set<string>();
  const values = new Set<string>();
  function record(value: string, system?: string) {
    if (system) systems.add(system.toUpperCase());
    values.add(value.toUpperCase().replace(/(\d),(\d)/g, "$1.$2"));
    return " ";
  }
  function extract(text: string) {
    // Parse "EU 42" before "42 EU" so "Track 2 EU 42" retains generation 2.
    return text
      .normalize("NFKC")
      .replace(regional, (_, region, value) => record(value, region))
      .replace(trailingRegion, (_, value, region) => record(value, region))
      .replace(marked, (_, value) => record(value));
  }

  const structured = size?.normalize("NFKC").trim().replace(/\s+/g, " ");
  if (structured && !/^(?:unknown|not specified|n\/a)$/i.test(structured)) {
    const remainder = extract(structured)
      .replace(/^\s*(?:size|sz)\b\s*[:.-]?/i, "")
      .trim();
    // Retain opaque tags (including multi-part measurements) as a whole.
    if (remainder && !/^[,;/|\s-]+$/.test(remainder)) {
      systems.clear();
      values.clear();
      record(structured);
    }
  }
  const strippedTitle = extract(title);
  const conflict = systems.size > 1 || values.size > 1;
  const label = !conflict && values.size ? [...systems, ...values].join(" ") : undefined;
  return { strippedTitle, label, conflict };
}
