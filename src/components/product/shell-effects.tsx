"use client";

import { useEffect } from "react";

function pointerOutside(event: PointerEvent, dialog: HTMLDialogElement): boolean {
  const rect = dialog.getBoundingClientRect();
  return (
    event.clientX < rect.left ||
    event.clientX > rect.right ||
    event.clientY < rect.top ||
    event.clientY > rect.bottom
  );
}

/** Light-dismiss and menu fallbacks. Native dialog and popover stay in charge when present. */
export function ShellEffects() {
  useEffect(() => {
    if ("closedBy" in HTMLDialogElement.prototype) return;
    let down: { dialog: HTMLDialogElement; outside: boolean } | null = null;
    const onDown = (event: PointerEvent) => {
      const node = event.target instanceof Element ? event.target.closest("dialog") : null;
      if (!(node instanceof HTMLDialogElement) || !node.open || node.dataset.dismiss !== "any") {
        down = null;
        return;
      }
      down = { dialog: node, outside: pointerOutside(event, node) };
    };
    const onUp = (event: PointerEvent) => {
      if (!down) return;
      const current = down;
      down = null;
      if (current.outside && pointerOutside(event, current.dialog)) current.dialog.close();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("pointerup", onUp);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("pointerup", onUp);
    };
  }, []);

  useEffect(() => {
    if ("popover" in HTMLElement.prototype) return;
    const onClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const button = target.closest("[data-menu-button]");
      if (button instanceof HTMLButtonElement) {
        const id = button.getAttribute("popovertarget");
        const menu = id ? document.getElementById(id) : null;
        if (!menu) return;
        const open = menu.getAttribute("data-open") === "true";
        document.querySelectorAll(".menu[data-open='true']").forEach((node) => node.removeAttribute("data-open"));
        if (!open) menu.setAttribute("data-open", "true");
        event.preventDefault();
        return;
      }
      if (!target.closest(".menu")) {
        document.querySelectorAll(".menu[data-open='true']").forEach((node) => node.removeAttribute("data-open"));
      }
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  return null;
}

export function closeMenu(id: string): void {
  const menu = document.getElementById(id);
  if (!menu) return;
  if ("hidePopover" in menu && typeof menu.hidePopover === "function") {
    try {
      menu.hidePopover();
    } catch {
      /* already closed */
    }
  }
  menu.removeAttribute("data-open");
}
