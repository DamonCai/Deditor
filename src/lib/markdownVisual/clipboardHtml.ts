import { Plugin } from "@milkdown/kit/prose/state";
import { $prose } from "@milkdown/kit/utils";
import { normalizeInlineColor } from "./inline";

const atomicSelector = "img,svg,hr,table,iframe,video,audio,canvas,input,textarea,select,math,object,embed";
const blockTags = new Set([
  "P", "DIV", "H1", "H2", "H3", "H4", "H5", "H6", "UL", "OL", "LI",
  "BLOCKQUOTE", "PRE", "TABLE", "HR", "SECTION", "ARTICLE", "HEADER",
  "FOOTER", "ASIDE", "MAIN", "FIGURE", "FIGCAPTION", "DL", "DT", "DD",
  "ADDRESS", "FORM",
]);
const protectedTags = new Set(["PRE", "CODE", "TABLE", "TD", "TH"]);
const blankText = /^[\s\u00a0\u200b\ufeff]*$/;

function isEmptySpacer(element: Element): boolean {
  return blankText.test(element.textContent ?? "") && !element.querySelector(atomicSelector);
}

function hasOtherContent(container: Element, excluded: Element): boolean {
  for (const node of Array.from(container.childNodes)) {
    if (node === excluded) continue;
    if (node.nodeType === 3 && !blankText.test(node.nodeValue ?? "")) return true;
    if (node.nodeType === 1) {
      const el = node as Element;
      if (el.tagName !== "BR" && !isEmptySpacer(el)) return true;
    }
  }
  return false;
}

function isBlockElement(node: ChildNode | null): boolean {
  return !!node && node.nodeType === 1 && blockTags.has((node as Element).tagName);
}

function isIgnorableBetweenBlocks(node: ChildNode): boolean {
  if (node.nodeType === 8) return true;
  if (node.nodeType === 3) return blankText.test(node.nodeValue ?? "");
  return node.nodeType === 1 && (node as Element).tagName === "BR";
}

function isBrowserDefaultThemeColor(raw: string): boolean {
  const normalized = normalizeInlineColor(raw);
  if (!normalized) return true;
  if (normalized.toLowerCase() === "black" || normalized.toLowerCase() === "white") return true;
  const match = normalized.match(/^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i);
  if (!match) return false;
  const r = parseInt(match[1], 16), g = parseInt(match[2], 16), b = parseInt(match[3], 16);
  const min = Math.min(r, g, b), max = Math.max(r, g, b);
  return max - min < 24 && (max <= 80 || min >= 200);
}

/** Remove spacer paragraphs, stray inter-block `<br>`, and default page theme colors from pasted HTML. */
export function normalizeClipboardHtml(html: string): string {
  if (!html || !/<(?:p|div|br|span)\b/i.test(html)) return html;
  const parsed = new DOMParser().parseFromString(html, "text/html");
  if (!parsed.body) return html;
  const internal = html.includes("data-pm-slice");
  let changed = false;

  if (!internal) {
    for (const span of Array.from(parsed.body.querySelectorAll<HTMLElement>("span[style]"))) {
      if (span.closest("pre,code")) continue;
      let touched = false;
      if (span.style.color && isBrowserDefaultThemeColor(span.style.color)) {
        span.style.removeProperty("color");
        touched = true;
      }
      if (span.style.backgroundColor && isBrowserDefaultThemeColor(span.style.backgroundColor)) {
        span.style.removeProperty("background-color");
        touched = true;
      }
      if (touched) {
        if (!span.style.length) span.removeAttribute("style");
        changed = true;
      }
    }
  }

  const clean = (container: Element) => {
    if (protectedTags.has(container.tagName)) return;
    const children = Array.from(container.children);
    for (const child of children) {
      if (protectedTags.has(child.tagName)) continue;
      if ((child.tagName === "P" || child.tagName === "DIV") && isEmptySpacer(child) && hasOtherContent(container, child)) {
        const sliceAttr = child.getAttribute("data-pm-slice");
        if (sliceAttr) {
          const target = Array.from(container.children).find(sibling => sibling !== child && !isEmptySpacer(sibling));
          if (!target) continue;
          if (!target.hasAttribute("data-pm-slice")) target.setAttribute("data-pm-slice", sliceAttr);
        }
        child.remove();
        changed = true;
      } else if (child.tagName !== "BR") {
        clean(child);
      }
    }

    if (!Array.from(container.children).some(child => blockTags.has(child.tagName))) return;
    for (const child of Array.from(container.children)) {
      if (child.tagName !== "BR") continue;
      let prev = child.previousSibling;
      while (prev && isIgnorableBetweenBlocks(prev)) prev = prev.previousSibling;
      let next = child.nextSibling;
      while (next && isIgnorableBetweenBlocks(next)) next = next.nextSibling;
      const prevOk = !prev || isBlockElement(prev);
      const nextOk = !next || isBlockElement(next);
      if (prevOk && nextOk && (isBlockElement(prev) || isBlockElement(next))) {
        child.remove();
        changed = true;
      }
    }
  };

  clean(parsed.body);
  if (!changed) return html;
  const styles = Array.from(parsed.head.querySelectorAll("style")).map(node => node.outerHTML).join("");
  return styles + parsed.body.innerHTML;
}

export const cleanPastedHtml = $prose(() => new Plugin({
  props: { transformPastedHTML: normalizeClipboardHtml },
}));
