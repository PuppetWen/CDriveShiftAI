import { useEffect } from "react";
import { isMonoGallery } from "../lib/effects";

const interactiveSurfaces = ".glass-card, .effect-card, .settings-module-nav > button, .primary-button, .secondary-button, [data-compact-controls] button";
const glassSurfaces = `${interactiveSurfaces}, .path-input, .search-input-wrap, .ownership-search, .sidebar, .topbar, .quick-search-titlebar, .path-properties-dialog, .force-delete-dialog`;

/** One event-driven reflection for the surface under the pointer. No idle
 * animation, React renders, or individual listeners on large file lists. */
export function GlassReflection() {
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce), (prefers-reduced-transparency: reduce), (forced-colors: active), (prefers-contrast: more)");
    const precisePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
    const root = document.documentElement;
    let active: HTMLElement | null = null;
    let frame = 0;
    let resizeTimer = 0;
    let pointer: { target: EventTarget | null; x: number; y: number } | null = null;

    const clear = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      if (active) {
        delete active.dataset.glassLit;
        active.style.removeProperty("--glass-pointer-x");
        active.style.removeProperty("--glass-pointer-y");
        active = null;
      }
    };

    const paint = () => {
      frame = 0;
      if (!pointer || reduced.matches || document.hidden) return clear();
      const target = pointer.target instanceof Element
        ? pointer.target.closest<HTMLElement>(isMonoGallery(root.dataset.effect) ? interactiveSurfaces : glassSurfaces)
        : null;
      if (target?.matches(":disabled")) return clear();
      if (target !== active) {
        clear();
        active = target;
      }
      if (!active?.isConnected) return clear();
      const bounds = active.getBoundingClientRect();
      active.style.setProperty("--glass-pointer-x", `${Math.round(pointer.x - bounds.left)}px`);
      active.style.setProperty("--glass-pointer-y", `${Math.round(pointer.y - bounds.top)}px`);
      active.dataset.glassLit = "true";
    };

    const move = (event: PointerEvent) => {
      if (resizeTimer || reduced.matches || !precisePointer.matches || event.pointerType === "touch" || event.buttons) return clear();
      pointer = { target: event.target, x: event.clientX, y: event.clientY };
      if (!frame) frame = requestAnimationFrame(paint);
    };

    const endResize = () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = 0;
      root.classList.remove("layout-resizing");
    };
    const resize = () => {
      if (document.hidden) return;
      if (resizeTimer) window.clearTimeout(resizeTimer);
      else {
        root.classList.add("layout-resizing");
        clear();
      }
      resizeTimer = window.setTimeout(endResize, 160);
    };
    const visibility = () => {
      root.classList.toggle("background-suspended", document.hidden);
      if (document.hidden) {
        endResize();
        clear();
        pointer = null;
      }
    };
    document.addEventListener("pointermove", move, { passive: true });
    document.addEventListener("pointerleave", clear);
    document.addEventListener("pointerdown", clear, { passive: true });
    document.addEventListener("scroll", clear, { capture: true, passive: true });
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("blur", clear);
    window.addEventListener("resize", resize, { passive: true });
    reduced.addEventListener("change", clear);
    precisePointer.addEventListener("change", clear);
    visibility();
    return () => {
      clear();
      endResize();
      root.classList.remove("background-suspended");
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerleave", clear);
      document.removeEventListener("pointerdown", clear);
      document.removeEventListener("scroll", clear, true);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("blur", clear);
      window.removeEventListener("resize", resize);
      reduced.removeEventListener("change", clear);
      precisePointer.removeEventListener("change", clear);
    };
  }, []);

  return null;
}
