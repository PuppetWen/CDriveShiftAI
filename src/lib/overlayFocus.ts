import { useLayoutEffect, type KeyboardEvent, type RefObject } from "react";

const tabbableSelector = 'button, input, select, textarea, a[href], summary, [tabindex]';

export function useOverlayFocus(ref: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const overlay = ref.current;
    if (!overlay) return;
    const trigger = document.activeElement;
    (overlay.querySelector<HTMLElement>("[data-overlay-focus]") ?? overlay).focus();

    return () => {
      const active = document.activeElement;
      if (trigger instanceof HTMLElement && trigger.isConnected &&
          (overlay.contains(active) || active === document.body)) {
        trigger.focus({ preventScroll: true });
      }
    };
  }, [ref]);
}

export function handleDialogKey(event: KeyboardEvent<HTMLElement>, onClose?: () => void) {
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    onClose?.();
  }
  if (event.key !== "Tab") return;

  const dialog = event.currentTarget;
  const controls = Array.from(dialog.querySelectorAll<HTMLElement>(tabbableSelector)).filter(
    (control) => control.tabIndex >= 0 && !control.matches(":disabled") &&
      control.checkVisibility({ visibilityProperty: true })
  );
  const focused = document.activeElement;
  const first = controls[0];
  const last = controls.at(-1);
  if (focused === dialog || !controls.includes(focused as HTMLElement) ||
      focused === (event.shiftKey ? first : last)) {
    event.preventDefault();
    (event.shiftKey ? last ?? dialog : first ?? dialog).focus();
  }
}

export function handleMenuKey(event: KeyboardEvent<HTMLElement>, onClose: () => void) {
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    onClose();
    return;
  }
  if (event.key === "Tab") {
    onClose();
    return;
  }
  if (event.key === "Enter" && !event.ctrlKey && !event.altKey) event.stopPropagation();
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;

  const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
    '[role="menuitem"]:not(:disabled)'
  ));
  if (!items.length) return;
  const index = items.indexOf(document.activeElement as HTMLElement);
  const positions: Record<string, number> = {
    ArrowDown: (index + 1) % items.length,
    ArrowUp: index <= 0 ? items.length - 1 : index - 1,
    Home: 0,
    End: items.length - 1
  };
  event.preventDefault();
  event.stopPropagation();
  items[positions[event.key]].focus();
}

export function isContextMenuKey(event: KeyboardEvent<HTMLElement>) {
  return event.key === "ContextMenu" || (event.shiftKey && event.key === "F10");
}
