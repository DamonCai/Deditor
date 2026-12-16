import { isInputElement } from "./dom";
import { markdownSession } from "../markdownSession";
import { useEditorStore } from "../../store/editor";
import { imageBlockSchema } from "@milkdown/kit/component/image-block";
import { imageSchema } from "@milkdown/kit/preset/commonmark";
import type { NodeViewConstructor } from "@milkdown/kit/prose/view";
import type { SourceNode } from "./document";
import { markdownLabels } from "../markdownPreferences";
import { t } from "../i18n";
const escapeAttribute = (s: string) => s.replace(/[&<>"\n\r]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "\n": "&#10;", "\r": "&#13;" })[c]!);

/** Markdown omits optional titles as null; the upstream schema requires strings. */
export const faithfulInlineImage = imageSchema.extendSchema(previous => ctx => {
  const base = previous(ctx);
  return { ...base,
    attrs: { ...base.attrs, reference: { default: null } },
    parseMarkdown: { ...base.parseMarkdown,
      runner: (state, node, type) => state.addNode(type, {
        src: node.url, alt: node.alt ?? "", title: node.title ?? "", reference: node.reference ?? null,
      }),
    },
    toMarkdown: { ...base.toMarkdown,
      runner: (state, node) => {
        const reference = node.attrs.reference;
        if (reference && reference.href === node.attrs.src && (reference.title ?? "") === (node.attrs.title ?? "")) {
          state.addNode("imageReference", undefined, undefined, { identifier: reference.identifier, label: reference.label, referenceType: "full", alt: node.attrs.alt ?? "" });
        } else {
          base.toMarkdown.runner(state, node);
        }
      },
    },
  };
});

/** A metadata change need not change the image node or its authored URL. */
export function rootAwareImageView(original: NodeViewConstructor): NodeViewConstructor {
  return (node, view, getPos, decorations, innerDecorations) => {
    const result = original(node, view, getPos, decorations, innerDecorations);
    const dom = result.dom as HTMLElement;
    const syncEditable = () => {
      dom.querySelectorAll<HTMLInputElement>("input").forEach(input => { input.disabled = !view.editable; });
    };
    const refresh = () => { result.update?.(node, decorations, innerDecorations); syncEditable(); };
    view.dom.addEventListener("deditor-image-root-change", refresh);
    view.dom.addEventListener("deditor-editable-change", syncEditable);
    syncEditable();
    return { ...result,
      stopEvent(event) { return isInputElement(event.target) || (result.stopEvent?.(event) ?? false); },
      update(next, deco, inner) {
        const accepted = result.update?.(next, deco, inner) ?? false;
        if (accepted) { node = next; decorations = deco; innerDecorations = inner; syncEditable(); }
        return accepted;
      },
      destroy() { view.dom.removeEventListener("deditor-image-root-change", refresh); view.dom.removeEventListener("deditor-editable-change", syncEditable); result.destroy?.(); },
    };
  };
}

/** Only promote simple standalone images; arbitrary authored HTML stays lossless. */
export function sizedImages(tree: SourceNode) {
  tree.children = tree.children?.map(block => {
    const node = block.type === "paragraph" && block.children?.length === 1 ? block.children[0] : block;
    if (node.type !== "html" || !/^\s*<img\s[^>]*\/?>\s*$/i.test(node.value ?? "")) return block;
    const parsed = new DOMParser().parseFromString(node.value!, "text/html"), img = parsed.body.firstElementChild;
    if (!img || img.tagName !== "IMG" || [...img.attributes].some(a => !["src", "alt", "title", "width"].includes(a.name))) return block;
    const width = img.getAttribute("width") ?? "";
    if (!/^\d{1,5}$/.test(width) || +width < 1 || +width > 10000 || !img.getAttribute("src")) return block;
    return { type: "image-block", url: img.getAttribute("src"), alt: img.getAttribute("alt") ?? "", title: img.getAttribute("title") ?? "", width: +width, position: block.position } as SourceNode;
  });
}
export const faithfulImage = imageBlockSchema.extendSchema(previous => ctx => {
  const base = previous(ctx);
  return { ...base, attrs: { ...base.attrs, alt: { default: "", validate: "string" }, width: { default: null }, reference: { default: null } },
    parseDOM: [{ tag: 'img[data-type="image-block"]', getAttrs: dom => ({ src: dom.getAttribute("src") ?? "", caption: dom.getAttribute("caption") ?? "", alt: dom.getAttribute("alt") ?? "", width: Number(dom.getAttribute("width")) || null, ratio: 1, reference: null }) }],
    parseMarkdown: { ...base.parseMarkdown, runner: (state, node, type) => state.addNode(type, { src: node.url, caption: node.title ?? "", alt: node.alt ?? "", width: node.width ?? null, ratio: 1, reference: node.reference ?? null }) },
    toMarkdown: { ...base.toMarkdown, runner: (state, node) => {
      const { src, alt, caption, width, reference } = node.attrs;
      if (width) state.addNode("html", undefined, `<img src="${escapeAttribute(src)}" alt="${escapeAttribute(alt)}" width="${Math.round(width)}"${caption ? ` title="${escapeAttribute(caption)}"` : ""}>`);
      else if (reference && reference.href === src && (reference.title ?? "") === (caption ?? "")) state.openNode("paragraph").addNode("imageReference", undefined, undefined, { identifier: reference.identifier, label: reference.label, referenceType: "full", alt }).closeNode();
      else state.openNode("paragraph").addNode("image", undefined, undefined, { title: caption || null, url: src, alt }).closeNode();
    } },
  };
});

export function accessibleImageView(original: NodeViewConstructor, language: "zh" | "en" = "en", tabId?: string): NodeViewConstructor {
  return (initial, view, getPos, decorations, innerDecorations) => {
    let node = initial;
    const result = original(initial, view, getPos, decorations, innerDecorations);
    const dom = result.dom as HTMLElement;
    const fieldBoundary = (event: FocusEvent) => {
      if (!view.editable || !(isInputElement(event.target))) return;
      const state = useEditorStore.getState();
      const tab = state.tabs.find(tab => tab.id === (tabId ?? state.activeId));
      if (tab) markdownSession(tab.id, tab.content).breakGroup();
    };
    dom.addEventListener("focusin", fieldBoundary);
    dom.addEventListener("focusout", fieldBoundary);
    const label = document.createElement("div"); label.className = "md-image-width"; label.contentEditable = "false";
    const input = document.createElement("input"); input.type = "number"; input.min = "1"; input.max = "10000"; input.step = "1";
    const labels = markdownLabels[language];
    const widthLabel = document.createElement("label"); widthLabel.append(document.createTextNode(labels.width + " "), input);
    input.setAttribute("aria-label", labels.width); input.placeholder = labels.auto;
    const altLabel = document.createElement("label"); altLabel.className = "md-image-alt";
    const altInput = document.createElement("input"); altInput.type = "text"; altInput.setAttribute("aria-label", t("md.imageAltLabel", language));
    altLabel.append(document.createTextNode(t("md.imageAltLabel", language) + " "), altInput); label.append(widthLabel, altLabel);
    dom.append(label);
    let displayedWidth = node.attrs.width, displayedAlt = node.attrs.alt, displayedCaption = node.attrs.caption;
    const update = () => {
      const fluidSvg = !node.attrs.width && /\.svg(?:[?#].*)?$/i.test(node.attrs.src);
      dom.classList.toggle("md-svg-image", fluidSvg);
      label.hidden = !view.editable;
      // An actual metadata change (including undo/redo) supersedes the field's
      // last committed value. Unrelated renders still preserve a focused draft.
      if (dom.ownerDocument.activeElement !== input || displayedWidth !== node.attrs.width) input.value = node.attrs.width ? String(node.attrs.width) : "";
      if (dom.ownerDocument.activeElement !== altInput || displayedAlt !== node.attrs.alt) altInput.value = node.attrs.alt;
      const caption = dom.querySelector<HTMLInputElement>(".caption-input");
      if (caption && (dom.ownerDocument.activeElement !== caption || displayedCaption !== node.attrs.caption)) caption.value = node.attrs.caption ?? "";
      displayedWidth = node.attrs.width; displayedAlt = node.attrs.alt; displayedCaption = node.attrs.caption;
      dom.querySelectorAll("img").forEach(img => {
        if (img.alt !== node.attrs.alt) img.alt = node.attrs.alt;
        img.style.setProperty("width", node.attrs.width ? `${node.attrs.width}px` : fluidSvg ? "100%" : "auto", "important");
        img.style.setProperty("max-width", "100%");
      });
    };
    const captionInput = (event: Event) => {
      const field = event.target;
      if (!(isInputElement(field)) || !field.classList.contains("caption-input")) return;
      // The upstream one-second timer can commit stale text after undo or
      // deletion. Caption edits share the same immediate history as alt/width.
      event.stopImmediatePropagation();
      const pos = getPos(); if (!view.editable || pos === undefined) return;
      if (field.value !== node.attrs.caption) view.dispatch(view.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, caption: field.value }));
    };
    dom.addEventListener("input", captionInput, true);
    dom.addEventListener("blur", captionInput, true);
    const commitWidth = () => {
      const pos = getPos(); if (!view.editable || pos === undefined) return;
      const width = input.value === "" ? null : Math.max(1, Math.min(10000, Math.round(Number(input.value))));
      if (width !== null && !Number.isFinite(width)) { input.value = node.attrs.width ?? ""; return; }
      input.value = width === null ? "" : String(width);
      if (width !== node.attrs.width) view.dispatch(view.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, width }));
    };
    input.onchange = commitWidth; input.onblur = commitWidth;
    const commitAlt = () => {
      const pos = getPos(); if (!view.editable || pos === undefined) return;
      if (altInput.value !== node.attrs.alt) view.dispatch(view.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, alt: altInput.value }));
    };
    altInput.onchange = commitAlt; altInput.onblur = commitAlt;
    const flushInputs = () => { commitWidth(); commitAlt(); };
    view.dom.addEventListener("deditor-flush-inputs", flushInputs);
    // Resizing is explicit and persisted. Hide upstream ratio-only drag handles.
    dom.classList.add("md-persisted-image");
    // The upstream caption view also writes img.alt after its asynchronous
    // render. Restore the independently authored alt when that attribute changes.
    const observer = new MutationObserver(update); observer.observe(dom, { childList: true, subtree: true, attributes: true, attributeFilter: ["alt"] });
    const modeChanged = () => { result.update?.(node, decorations, innerDecorations); update(); };
    view.dom.addEventListener("deditor-editable-change", modeChanged); update();
    view.dom.addEventListener("deditor-image-root-change", modeChanged);
    return { ...result, stopEvent(event) { return label.contains(event.target as Node) || (result.stopEvent?.(event) ?? false); }, update(next, deco, inner) {
      const accepted = result.update?.(next, deco, inner) ?? false;
      if (accepted) { node = next; decorations = deco; innerDecorations = inner; update(); }
      return accepted;
    }, destroy() { dom.removeEventListener("input", captionInput, true); dom.removeEventListener("blur", captionInput, true); dom.removeEventListener("focusin", fieldBoundary); dom.removeEventListener("focusout", fieldBoundary); observer.disconnect(); view.dom.removeEventListener("deditor-flush-inputs", flushInputs); view.dom.removeEventListener("deditor-editable-change", modeChanged); view.dom.removeEventListener("deditor-image-root-change", modeChanged); result.destroy?.(); } };
  };
}
