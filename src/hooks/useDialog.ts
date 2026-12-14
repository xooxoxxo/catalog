import { useLayoutEffect, useRef } from "react";
const layers: HTMLElement[] = [];
const controls =
  'button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex="0"]';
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
          !el.closest("[hidden],[inert]") &&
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
      const list = focusables(),
        first = list[0] ?? root!,
        last = list[list.length - 1] ?? root!;
      if (
        !root!.contains(document.activeElement) ||
        document.activeElement === root ||
        (e.shiftKey ? document.activeElement === first : document.activeElement === last)
      ) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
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
