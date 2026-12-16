import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { observeEditorFrameDocuments } from "../../lib/editorFrame";
import { appViewportOffset, isDomElement, isDomNode } from "../../lib/markdownVisual/dom";

/** One overlay for HTML controls and SVG indicators, with no native title delay.
 * Delegation keeps large mind maps free of per-icon state and listeners. */
export default function Tooltip() {
  const id = useId();
  const [target, setTarget] = useState<Element | null>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let keyboard = true;
    const show = (event: Event) => {
      const pointer = event as PointerEvent;
      if (pointer.pointerType === "touch" || pointer.buttons || (event.type === "focusin" && !keyboard)) return;
      const element = isDomElement(event.target)
        ? event.target.closest("[data-tooltip]") : null;
      setTarget(element?.getAttribute("data-tooltip") ? element : null);
    };
    const leave = (event: PointerEvent | FocusEvent) => {
      const element = isDomElement(event.target)
        ? event.target.closest("[data-tooltip]") : null;
      if (element && isDomNode(event.relatedTarget) && element.contains(event.relatedTarget)) return;
      setTarget(null);
    };
    const hide = () => setTarget(null);
    const pointerDown = () => { keyboard = false; hide(); };
    const keyDown = () => { keyboard = true; hide(); };
    const attach = (doc: Document) => {
      doc.addEventListener("pointerover", show, true);
      doc.addEventListener("pointerout", leave, true);
      doc.addEventListener("focusin", show, true);
      doc.addEventListener("focusout", leave, true);
      doc.addEventListener("pointerdown", pointerDown, true);
      doc.addEventListener("keydown", keyDown, true);
      doc.addEventListener("scroll", hide, true);
      doc.addEventListener("wheel", hide, { passive: true });
      return () => {
        doc.removeEventListener("pointerover", show, true);
        doc.removeEventListener("pointerout", leave, true);
        doc.removeEventListener("focusin", show, true);
        doc.removeEventListener("focusout", leave, true);
        doc.removeEventListener("pointerdown", pointerDown, true);
        doc.removeEventListener("keydown", keyDown, true);
        doc.removeEventListener("scroll", hide, true);
        doc.removeEventListener("wheel", hide);
      };
    };
    const stopHost = attach(document);
    const stopFrames = observeEditorFrameDocuments((doc) => attach(doc));
    window.addEventListener("blur", hide);
    window.addEventListener("resize", hide);
    return () => {
      stopHost();
      stopFrames();
      window.removeEventListener("blur", hide);
      window.removeEventListener("resize", hide);
    };
  }, []);

  useLayoutEffect(() => {
    const tooltip = panel.current;
    if (!target || !tooltip) return;
    const anchor = target.getBoundingClientRect();
    const offset = appViewportOffset(target);
    const left = anchor.left + offset.x;
    const top = anchor.top + offset.y;
    const bottom = anchor.bottom + offset.y;
    const box = tooltip.getBoundingClientRect();
    tooltip.style.left = `${Math.max(8, Math.min(left + (anchor.width - box.width) / 2, window.innerWidth - box.width - 8))}px`;
    tooltip.style.top = `${Math.max(8, bottom + 6 + box.height <= window.innerHeight - 8
      ? bottom + 6 : top - box.height - 6)}px`;
    const description = target.getAttribute("aria-describedby");
    target.setAttribute("aria-describedby", [description, id].filter(Boolean).join(" "));
    // A keyboard command or an async document update can remove the hovered icon.
    const observer = new MutationObserver(() => {
      if (!target.isConnected || target.closest('[hidden], [aria-hidden="true"]') || !target.getClientRects().length ||
        target.getAttribute("data-tooltip") !== tooltip.textContent)
        setTarget(null);
    });
    const observeRoot = target.ownerDocument?.body ?? document.body;
    observer.observe(observeRoot, { childList: true, subtree: true, attributes: true,
      attributeFilter: ["hidden", "aria-hidden", "style", "class", "data-tooltip"] });
    return () => {
      observer.disconnect();
      const remaining = (target.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(value => value && value !== id).join(" ");
      if (remaining) target.setAttribute("aria-describedby", remaining);
      else target.removeAttribute("aria-describedby");
    };
  }, [target, id]);

  return target ? createPortal(
    <div ref={panel} id={id} role="tooltip" className="deditor-tooltip">
      {target.getAttribute("data-tooltip")}
    </div>, document.body,
  ) : null;
}
