import { useState, useRef, useEffect, type ReactNode } from "react";
import type { Listing } from "@closetsearch/shared";
import { rankByImage, visualLimit } from "../visual-search";

export function VisualSearch({
  listings,
  children,
}: {
  listings: Listing[];
  children: (rows: Listing[]) => ReactNode;
}) {
  const [scores, setScores] = useState<Map<string, number>>();
  const [message, setMessage] = useState("");
  const request = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => () => request.current?.abort(), []);
  function clear() {
    request.current?.abort();
    request.current = null;
    setScores(undefined);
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
      setScores(matches.size ? matches : undefined);
      setMessage(
        matches.size
          ? "Compared " +
              matches.size +
              " of " +
              Math.min(visualLimit, listings.length) +
              " photos. Closest colors and shapes appear first. Unchecked pieces follow."
          : "No readable photos. This marketplace may restrict image access.",
      );
    } catch {
      if (!controller.signal.aborted)
        setMessage("Choose a readable JPG, PNG, WebP or AVIF under 8 MB.");
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  const ranked = scores
    ? [...listings].sort((a, b) => (scores.get(a.id) ?? Infinity) - (scores.get(b.id) ?? Infinity))
    : listings;
  return (
    <>
      <details className="visual-search">
        <summary>Search by photo</summary>
        <p>
          Choose a photo to reorder up to {visualLimit} loaded pieces by visual similarity. Your
          photo stays on this device. This works best with a single piece against a plain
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
        {message ? (
          <button type="button" className="secondary-button" onClick={clear}>
            {busy ? "Cancel" : "Clear photo search"}
          </button>
        ) : null}
        <p role="status">{message}</p>
      </details>
      {scores ? (
        <button className="secondary-button" type="button" onClick={clear}>
          Restore original order
        </button>
      ) : null}
      {children(ranked)}
    </>
  );
}
