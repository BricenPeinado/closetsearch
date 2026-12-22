import type { SearchResponse } from "@closetsearch/shared";

// Route keys distinguish two visits to the same query. Keep a short, tab-local
// window for Back navigation, separate from the user's persisted search history.
const saved = new Map<string, { response: SearchResponse; expires: number }>();
export function rememberResults(key: string, response: SearchResponse, now = Date.now()) {
  saved.delete(key);
  if (response.listings.length > 480) return;
  if (saved.size >= 4) saved.delete(saved.keys().next().value!);
  saved.set(key, { response, expires: now + 5 * 60_000 });
}
export function previousResults(key: string, now = Date.now()) {
  const hit = saved.get(key);
  if (!hit) return;
  if (hit.expires <= now) {
    saved.delete(key);
    return;
  }
  return hit.response;
}
