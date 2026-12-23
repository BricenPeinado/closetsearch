import { useLayoutEffect } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

const positions = new Map<string, number>();

export function ScrollPositionRestoration() {
  const { key } = useLocation();
  const back = useNavigationType() === "POP";
  useLayoutEffect(() => {
    const previous = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";
    const top = back ? (positions.get(key) ?? 0) : 0;
    let y = top;
    let restoring = top > 0;
    const record = () => {
      if (!restoring) y = window.scrollY;
    };
    const move = () => {
      window.scrollTo({ behavior: "instant", top });
      if (window.scrollY >= top - 1) stop();
    };
    // Wait for async results to supply enough document height. Yield instantly
    // to manual scrolling, including keyboard and touch navigation.
    const changes = new ResizeObserver(move);
    const timer = window.setTimeout(stop, 3500);
    function stop() {
      restoring = false;
      changes.disconnect();
      window.clearTimeout(timer);
      window.removeEventListener("wheel", stop);
      window.removeEventListener("touchstart", stop);
      window.removeEventListener("keydown", stop);
    }
    window.addEventListener("scroll", record, { passive: true });
    window.addEventListener("wheel", stop, { passive: true });
    window.addEventListener("touchstart", stop, { passive: true });
    window.addEventListener("keydown", stop);
    if (restoring) changes.observe(document.body);
    move();
    return () => {
      stop();
      window.removeEventListener("scroll", record);
      window.history.scrollRestoration = previous;
      positions.delete(key);
      if (positions.size >= 32) positions.delete(positions.keys().next().value!);
      positions.set(key, y);
    };
  }, [key, back]);
  return null;
}
