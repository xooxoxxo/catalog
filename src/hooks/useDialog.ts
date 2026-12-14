import { useLayoutEffect, useRef } from "react";
const layers: HTMLElement[] = [];
const controls =
  'button:not([disabled]),a[href],summary,input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex="0"]';
export function useDialog(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const cb = useRef(close);
  cb.current = close;
  useLayoutEffect(() => {
    const root = ref.current;
    if (!open || !root) return;
    const previous = document.activeElement;
    const lower = layers[layers.length - 1];
    if (lower) lower.inert = true;
    layers.push(root);
    function focusables() {
      return Array.from(root!.querySelectorAll<HTMLElement>(controls)).filter(
        (el) =>
          !el.matches(':disabled,[tabindex="-1"],input[type=hidden]') &&
          !el.closest("[hidden],[inert],[aria-hidden=true]") &&
          (!el.closest("details:not([open])") || el.matches("details:not([open]) > summary")) &&
          (!root!.getClientRects().length || el.getClientRects().length > 0) &&
          getComputedStyle(el).visibility !== "hidden" &&
          getComputedStyle(el).display !== "none",
      );
    }
    function key(e: KeyboardEvent) {
      if (layers[layers.length - 1] !== root || e.defaultPrevented) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        cb.current();
        return;
      }
      if (e.key !== "Tab") return;
      const list = focusables();
      // WebKit can skip controls in native tab order. Cycle within the active layer.
      const current = list.findIndex((el) => el === document.activeElement);
      const next =
        current < 0
          ? e.shiftKey
            ? list.length - 1
            : 0
          : (current + (e.shiftKey ? -1 : 1) + list.length) % list.length;
      e.preventDefault();
      (list[next] ?? root!).focus();
    }
    const focus = () => {
      if (layers[layers.length - 1] === root && !root.contains(document.activeElement))
        (focusables()[0] ?? root).focus();
    };
    window.addEventListener("keydown", key);
    document.addEventListener("focusin", focus);
    focus();
    return () => {
      const top = layers[layers.length - 1] === root;
      layers.splice(layers.indexOf(root), 1);
      window.removeEventListener("keydown", key);
      document.removeEventListener("focusin", focus);
      if (top) {
        const next = layers[layers.length - 1];
        if (next) next.inert = false;
        if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
        if (next && !next.contains(document.activeElement)) next.focus();
      }
    };
  }, [open]);
  return ref;
}
