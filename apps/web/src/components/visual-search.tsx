import { useState, useRef, useEffect, type ReactNode } from "react";
import type { Listing } from "@closetsearch/shared";
import { previousPhotoOrder, rememberPhotoOrder } from "../search-history-cache";
import { applyPhotoOrder, rankByImage, visualLimit, type PhotoOrder } from "../visual-search";

function comparisonMessage({ ids, total, limited }: PhotoOrder) {
  const count = "Compared " + ids.length + " of " + total + " photos. ";
  const limit = limited ? "Some photos hit the time or data limit. " : "";
  return count + limit + "Closest colors and shapes appear first. Unchecked pieces follow.";
}

export function VisualSearch({
  listings,
  resultsKey,
  children,
}: {
  listings: Listing[];
  resultsKey?: string;
  children: (rows: Listing[]) => ReactNode;
}) {
  const [order, setOrder] = useState(() => {
    if (resultsKey) return previousPhotoOrder(resultsKey);
  });
  const [message, setMessage] = useState("");
  const request = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => () => request.current?.abort(), []);
  function clear() {
    request.current?.abort();
    request.current = null;
    setOrder(undefined);
    if (resultsKey) rememberPhotoOrder(resultsKey);
    setBusy(false);
    setMessage("");
  }
  async function search(file: File) {
    clear();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setMessage("Comparing photos on this device…");
    try {
      const matches = await rankByImage(file, listings, controller.signal);
      if (controller.signal.aborted) return;
      if (matches.ids.length) {
        setOrder(matches);
        if (resultsKey) rememberPhotoOrder(resultsKey, matches);
        setMessage("");
      } else {
        setMessage(
          matches.limited
            ? "Photo search reached its time or data limit. Try narrowing your search."
            : "No readable photos. This marketplace may restrict image access.",
        );
      }
    } catch {
      if (!controller.signal.aborted)
        setMessage("Choose a readable JPG, PNG, WebP or AVIF under 8 MB.");
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  const status = order ? comparisonMessage(order) : message;
  return (
    <>
      <details className="visual-search">
        <summary>Search by photo</summary>
        <p>
          Choose a photo to reorder up to {visualLimit} loaded pieces by visual similarity. Your
          photo stays on this device. For best results, show the whole piece against a plain
          background.
        </p>
        <input
          type="file"
          aria-label="Choose a reference photo"
          accept="image/jpeg,image/png,image/webp,image/avif"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void search(file);
          }}
        />
        {status ? (
          <button type="button" className="secondary-button" onClick={clear}>
            {busy ? "Cancel" : "Clear photo search"}
          </button>
        ) : null}
        <p role="status">{status}</p>
      </details>
      {order ? (
        <button className="secondary-button" type="button" onClick={clear}>
          Restore original order
        </button>
      ) : null}
      {children(applyPhotoOrder(listings, order))}
    </>
  );
}
