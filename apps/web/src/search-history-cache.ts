import type { SearchResponse } from "@closetsearch/shared";
import type { PhotoOrder } from "./visual-search";

// Route keys distinguish two visits to the same query. Keep a short, tab-local
// window for Back navigation, separate from the user's persisted search history.
type Visit = { response: SearchResponse; expires: number; order?: PhotoOrder };
const saved = new Map<string, Visit>();
export function rememberResults(key: string, response: SearchResponse, options?: { append: true }) {
  const now = Date.now();
  const order = options?.append ? visit(key, now)?.order : undefined;
  saved.delete(key);
  if (response.listings.length > 480) return;
  if (saved.size >= 4) saved.delete(saved.keys().next().value!);
  saved.set(key, { response, expires: now + 5 * 60_000, order });
}
function visit(key: string, now = Date.now()) {
  const hit = saved.get(key);
  if (!hit) return;
  if (hit.expires <= now) {
    saved.delete(key);
    return;
  }
  return hit;
}
export function previousResults(key: string, now = Date.now()) {
  return visit(key, now)?.response;
}
export function previousPhotoOrder(key: string) {
  return visit(key)?.order;
}
export function rememberPhotoOrder(key: string, order?: PhotoOrder) {
  const hit = visit(key);
  if (hit) hit.order = order;
}
