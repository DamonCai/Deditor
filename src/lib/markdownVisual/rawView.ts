import { exitBlockSource } from "./blockExit";
import { openUrl } from "@tauri-apps/plugin-opener";
import { decodeAnchor, openMarkdownFileLink } from "../markdownLinks";
import { isLocalRef } from "../pathUtil";
import { markdownDisplayHtml, hydrateMarkdownDisplay } from "../markdownDisplay";
import { useEditorStore } from "../../store/editor";
import { orderFootnoteTree } from "./footnoteOrder";
import { sourceTree, range, type SourceNode, type MarkdownSourceContext } from "./document";
import type { Node as ProseNode } from "@milkdown/kit/prose/model";
import type { EditorView as ProseView, NodeView } from "@milkdown/kit/prose/view";
import { EditorView, keymap } from "@codemirror/view";
import { EditorState, Prec } from "@codemirror/state";
import { basicSetup } from "codemirror";
import { indentWithTab } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { cjkMarkdownExtension } from "../markdownEmphasis";
import { clearMarkdownFragmentContext, needsMarkdownFragmentContext, readMarkdownTocFragment, renderMarkdownFragment } from "../markdownFragments";
import { MarkdownTocView } from "./tocView";
import { hydrateLocalImages } from "../localImgHydrate";
import { documentImageRoot } from "../markdownImageSettings";
import { tStatic } from "../i18n";
import { markdownHistory } from "../markdownHistory";
import { markdownSession, sourceChange } from "../markdownSession";
import { activeEditorElement } from "../editorFrame";
import { isDomElement } from "./dom";

function rawToLfOffset(raw: string, offset: number, lfLength: number): number {
  const clamped = Math.max(0, Math.min(offset, raw.length));
  if (!raw.includes("\r")) return Math.min(clamped, lfLength);
  let cr = 0;
  for (let i = 0; i < clamped; i++) if (raw.charCodeAt(i) === 13 && raw.charCodeAt(i + 1) === 10) cr++;
  return Math.max(0, Math.min(lfLength, clamped - cr));
}
function lfToRawOffset(raw: string, lfOffset: number): number {
  if (!raw.includes("\r\n")) return Math.max(0, Math.min(lfOffset, raw.length));
  let lf = 0, i = 0;
  while (i < raw.length && lf < lfOffset) {
    if (raw.charCodeAt(i) === 13 && raw.charCodeAt(i + 1) === 10) { i += 2; lf++; }
    else { i++; lf++; }
  }
  return i;
}
import { logError } from "../logger";
import { NodeSelection, TextSelection } from "@milkdown/kit/prose/state";

// All preserved blocks in one view use the same immutable source context.
// Keep only its latest version, and release it together with the editor view.
const sourceContexts = new WeakMap<ProseView, { source: string; ast: SourceNode[]; definitions: string }>();
function sourceContext(view: ProseView, source: string) {
  const previous = sourceContexts.get(view);
  if (previous?.source === source) return previous;
  const tree = sourceTree(source); orderFootnoteTree(tree);
  const ast = tree.children ?? [];
  const definitions = ast.filter(n => n.type === "definition").map(n => source.slice(...range(n))).join("\n");
  const context = { source, ast, definitions };
  sourceContexts.set(view, context);
  return context;
}

export function rawView(filePath: string | null, tabId: string, documentContext?: () => MarkdownSourceContext | undefined, currentTheme?: () => "light" | "dark") {
  return (initial: ProseNode, view: ProseView, getPos: () => number | undefined): NodeView => {
    let node = initial, cm: EditorView | null = null, updating = false, generation = 0, destroyed = false;
    let controllers: AbortController[] = [];
    let tocView: MarkdownTocView | undefined;
    let theme: "light" | "dark" = currentTheme?.() ?? (document.documentElement.classList.contains("dark") ? "dark" : "light");
    const dom = document.createElement("section"); dom.className = "md-raw-block"; dom.contentEditable = "false";
    const preview = document.createElement("div"); preview.className = "markdown-body md-raw-preview";
    const button = document.createElement("button"); button.className = "deditor-btn md-raw-edit"; button.dataset.variant = "ghost";
    button.type = "button"; button.textContent = tStatic("md.editSourceBlock");
    const editor = document.createElement("div"); editor.className = "md-raw-source";
    dom.append(preview, button, editor);
    const render = () => {
      const version = ++generation;
      controllers.forEach(controller => controller.abort()); controllers = [];
      button.hidden = !view.editable;
      preview.hidden = !!cm;
      preview.title = view.editable ? tStatic("md.editSourceBlock") : "";
      if (cm) return;
      const source = useEditorStore.getState().tabs.find(t => t.id === tabId)?.content ?? "";
      const indexed = documentContext?.();
      const { ast, definitions } = indexed?.source === source ? indexed : sourceContext(view, source);
      const raw = node.textContent + "\n\n" + definitions;
      const line = () => {
        const doc = view.state.doc, pos = getPos();
        // Only context-dependent fragments need a source line. getPos itself
        // walks preceding view siblings, and splitting the source prefix
        // once per ordinary raw block scales poorly in long documents.
        const resolved = pos !== undefined && pos >= 0 && pos < doc.content.size ? doc.resolve(pos) : null;
        const index = resolved?.depth === 0 ? resolved.index() : 0;
        const start = ast[index] ? range(ast[index])[0] : 0;
        return source.slice(0, start).split("\n").length;
      };
      const tocSource = /^\s*\[(?:toc|\[toc\])\]\s*$/i.test(node.textContent);
      const sourceLine = tocSource || needsMarkdownFragmentContext(raw) ? line() : 0;
      const options = { theme };
      const renderPreview = async () => {
        if (tocSource) {
          const toc = await readMarkdownTocFragment(source, sourceLine, options, view);
          if (destroyed || version !== generation) return;
          if (toc) {
            tocView ??= new MarkdownTocView(); tocView.update(toc);
            if (preview.firstChild !== tocView.dom) preview.replaceChildren(tocView.dom);
            return;
          }
        }
        const html = await renderMarkdownFragment(raw, source, sourceLine, options, view);
        if (destroyed || version !== generation) return;
        tocView = undefined;
        preview.innerHTML = markdownDisplayHtml(html);
        const currentSource = useEditorStore.getState().tabs.find(t => t.id === tabId)?.content ?? source;
        controllers = [hydrateMarkdownDisplay(preview, {
          theme: options.theme,
          filePath, imageRoot: documentImageRoot(currentSource, filePath),
        })];
      };
      void renderPreview().catch(error => { logError("Markdown preserved block render failed", error); if (!destroyed && version === generation) { tocView = undefined; preview.textContent = node.textContent; } });
    };
    const breakHistory = () => {
      const tab = useEditorStore.getState().tabs.find(tab => tab.id === tabId);
      if (tab) markdownSession(tabId, tab.content).breakGroup();
    };
    const close = (focus = true, boundary = true) => {
      if (boundary) breakHistory();
      cm?.destroy(); cm = null; editor.replaceChildren(); dom.style.minHeight = ""; button.textContent = tStatic("md.editSourceBlock"); render();
      const pos = getPos();
      if (focus && pos !== undefined) { view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, pos))); view.focus(); }
      return true;
    };
    const open = (anchor = 0, head = anchor) => {
      if (!view.editable) return;
      if (cm) return;
      breakHistory();
      dom.style.minHeight = `${dom.getBoundingClientRect().height}px`;
      generation++; controllers.forEach(controller => controller.abort()); controllers = []; preview.hidden = true;
      button.textContent = tStatic("common.confirm");
      const rawText = node.textContent;
      const lfText = rawText.includes("\r") ? rawText.replace(/\r\n?/g, "\n") : rawText;
      const lfAnchor = rawToLfOffset(rawText, anchor, lfText.length);
      const lfHead = rawToLfOffset(rawText, head, lfText.length);
      const preserveCrlf = rawText.includes("\r\n");
      cm = new EditorView({ parent: editor, state: EditorState.create({ doc: lfText, selection: { anchor: lfAnchor, head: lfHead }, extensions: [
        basicSetup, markdown({ base: markdownLanguage, extensions: [cjkMarkdownExtension] }), EditorView.lineWrapping,
        Prec.highest(keymap.of([indentWithTab, ...([-1, 1] as const).map(direction => ({ key: direction < 0 ? "ArrowUp" : "ArrowDown", run: () => {
          const selection = cm!.state.selection.main;
          if (!selection.empty || selection.head !== (direction < 0 ? 0 : cm!.state.doc.length)) return false;
          if (!exitBlockSource(view, node, getPos(), direction)) return false;
          close(false, false); return true;
        } })), { key: "Mod-Enter", run: () => {
          if (!exitBlockSource(view, node, getPos(), 1)) return false;
          close(false, false); return true;
        } }, { key: "Escape", run: () => close() }, { key: "Mod-z", run: () => markdownHistory(false, tabId) }, { key: "Mod-Shift-z", run: () => markdownHistory(true, tabId) }])),
        EditorView.updateListener.of(update => {
          if (updating || !(update.docChanged || update.view.hasFocus && (update.selectionSet || update.focusChanged))) return;
          const pos = getPos(); if (pos === undefined) return;
          const lfOut = update.state.doc.toString();
          const text = preserveCrlf ? lfOut.replace(/\n/g, "\r\n") : lfOut;
          const tr = view.state.tr;
          if (update.docChanged) tr.replaceWith(pos + 1, pos + 1 + node.content.size, text ? view.state.schema.text(text) : []);
          const selection = update.state.selection.main;
          const rawAnchor = lfToRawOffset(text, selection.anchor);
          const rawHead = lfToRawOffset(text, selection.head);
          tr.setSelection(TextSelection.create(tr.doc, pos + 1 + rawAnchor, pos + 1 + rawHead));
          view.dispatch(tr);
        }),
      ] }) }); cm.focus();
    };
    const blur = () => {
      const active = cm;
      // Let the destination receive focus and the current CM update finish
      // before destroying its DOM; never steal focus back from neighboring prose
      // or destroy the editor while its right-click context menu is open.
      queueMicrotask(() => {
        if (destroyed || !active || cm !== active) return;
        const focused = activeEditorElement();
        if (dom.contains(dom.ownerDocument.activeElement) || (isDomElement(focused) && focused.closest(".md-editor-menu"))) return;
        close(false);
      });
    };
    const menuClosed = () => queueMicrotask(() => {
      if (!destroyed && cm && !dom.contains(dom.ownerDocument.activeElement)) close(false);
    });
    view.dom.addEventListener("deditor-contextmenu-close", menuClosed);
    dom.addEventListener("focusout", blur);
    button.onclick = () => { if (view.editable) { if (cm) close(); else open(); } };
    preview.addEventListener("click", e => {
      const link = (e.target as HTMLElement).closest("a");
      if (link) {
        e.preventDefault();
        const href = link.getAttribute("href") ?? "";
        if (!view.editable || e.metaKey || e.ctrlKey) {
          if (href.startsWith("#")) {
            Array.from(view.dom.querySelectorAll<HTMLElement>("[id]")).find(element => decodeAnchor(element.id) === decodeAnchor(href.slice(1)))?.scrollIntoView({block:"nearest"});
          } else if (/^(https?:|mailto:)/i.test(href)) void openUrl(href).catch(error => logError("Markdown link open failed", error));
          else if (isLocalRef(href)) void openMarkdownFileLink(href,filePath).catch(error => logError("Markdown local link open failed", error));
          return;
        }
      }
      if (view.editable && !(e.target as HTMLElement).closest("summary,button,input,select,textarea,audio,video,iframe")) open();
    });
    const modeChanged = () => { if (!view.editable) close(false); render(); };
    const themeChanged = (event: Event) => {
      const next = (event as CustomEvent<"light" | "dark">).detail;
      if (next !== "light" && next !== "dark" || next === theme) return;
      theme = next; render();
    };
    view.dom.addEventListener("deditor-editable-change", modeChanged);
    view.dom.addEventListener("deditor-theme-change", themeChanged);
    const imageRootChanged = () => hydrateLocalImages(preview, filePath, documentImageRoot(useEditorStore.getState().tabs.find(t => t.id === tabId)?.content ?? "", filePath));
    view.dom.addEventListener("deditor-image-root-change", imageRootChanged);
    // A TOC depends on headings, not every body keystroke. Keep node identities
    // so ordinary edits do not parse/render the entire document in a microtask.
    // Raw nodes can contain headings, reference definitions or footnotes.
    const contextNodes = () => {
      const nodes: ProseNode[] = [];
      const footnotes = /\[\^/.test(node.textContent);
      view.state.doc.descendants(child => {
        if (child.type.name === "heading" || child.type.name === "deditor_raw" ||
          footnotes && ["footnote_reference", "footnote_definition"].includes(child.type.name)) {
          nodes.push(child); return false;
        }
      });
      return nodes;
    };
    const watchesContext = () => /\[\^|^\s*\[(?:toc|\[toc\])\]/im.test(node.textContent);
    let context = watchesContext() ? contextNodes() : [], refreshQueued = false;
    const documentChanged = () => {
      if (!watchesContext()) return;
      const next = contextNodes();
      const unchanged = next.length === context.length && next.every((child, index) => child.eq(context[index]));
      context = next;
      if (unchanged || refreshQueued) return;
      refreshQueued = true;
      queueMicrotask(() => { refreshQueued = false; if (!destroyed) render(); });
    };
    view.dom.addEventListener("deditor-document-change", documentChanged);
    render();
    return { dom, stopEvent: () => true,
      ignoreMutation: () => true,
      setSelection(anchor, head) {
        if (!view.editable) return;
        open(anchor, head);
        if (cm) {
          const lfAnchor = rawToLfOffset(node.textContent, anchor, cm.state.doc.length);
          const lfHead = rawToLfOffset(node.textContent, head, cm.state.doc.length);
          updating = true; cm.dispatch({ selection: { anchor: lfAnchor, head: lfHead } }); updating = false; cm.focus();
        }
      },
      update(next) {
        if (next.type !== node.type) return false;
        const changed = node.textContent !== next.textContent;
        node = next;
        const nextLf = next.textContent.includes("\r") ? next.textContent.replace(/\r\n?/g, "\n") : next.textContent;
        if (cm && cm.state.doc.toString() !== nextLf) {
          const diff = sourceChange(cm.state.doc.toString(), nextLf);
          updating = true; cm.dispatch({ changes: { from: diff.from, to: diff.from + diff.removed.length, insert: diff.inserted } }); updating = false;
        }
        if (changed) render(); return true;
      }, destroy() { dom.removeEventListener("focusout", blur); view.dom.removeEventListener("deditor-contextmenu-close", menuClosed); controllers.forEach(controller => controller.abort()); view.dom.removeEventListener("deditor-document-change", documentChanged); view.dom.removeEventListener("deditor-editable-change", modeChanged); view.dom.removeEventListener("deditor-theme-change", themeChanged); view.dom.removeEventListener("deditor-image-root-change", imageRootChanged); clearMarkdownFragmentContext(view); destroyed = true; generation++; cm?.destroy(); },
    };
  };
}
