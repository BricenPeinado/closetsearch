const markets = [
  ["eBay", "https://www.ebay.com/sch/i.html", "_nkw"],
  ["Grailed", "https://www.grailed.com/shop", "query"],
  ["Depop", "https://www.depop.com/search/", "q"],
  ["Mercari Japan", "https://jp.mercari.com/search", "keyword"],
  ["Yahoo! Auctions Japan", "https://auctions.yahoo.co.jp/search/search", "p"],
] as const;

export function MarketLinks({ query, preview = false }: { query: string; preview?: boolean }) {
  const text = query.trim();
  if (!text) return null;
  return (
    <aside className="market-links" aria-label="Search marketplaces directly">
      <p>
        {preview ? "Preview inventory only. These examples aren’t for sale. " : ""}Open the same
        search on a marketplace
      </p>
      <div>
        {markets.map(([name, base, key]) => {
          const url = new URL(base);
          url.searchParams.set(key, text);
          return (
            <a key={name} href={url.toString()} target="_blank" rel="noopener noreferrer">
              {name} <span aria-hidden="true">↗</span>
            </a>
          );
        })}
      </div>
    </aside>
  );
}
