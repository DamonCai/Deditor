import { EditorView as CodeMirrorView } from "@codemirror/view";
import { $prose } from "@milkdown/kit/utils";
import { Plugin, PluginKey } from "@milkdown/kit/prose/state";
import { Decoration, DecorationSet, type EditorView } from "@milkdown/kit/prose/view";
import type { MarkdownMatch } from "./search";

type Highlights = { matches: MarkdownMatch[]; current: number };
type HighlightState = { search: DecorationSet; navigation: DecorationSet };
export const searchHighlightsKey = new PluginKey<HighlightState>("deditor-search-highlights");
export const navigationHighlightMeta = "deditor-search-navigation-highlight";

function decorations(doc: import("@milkdown/kit/prose/model").Node, update: Highlights) {
  const marks: Decoration[] = [];
  const code = new Map<number, { end: number; rawText: string; matches: { from: number; to: number; text: string; current: boolean }[] }>();
  update.matches.forEach((match, index) => {
    if (match.from < 0 || match.to > doc.content.size || match.from >= match.to) return;
    const pos = doc.resolve(match.from), current = index === update.current;
    if (["code_block", "deditor_raw"].includes(pos.parent.type.name)) {
      const from = pos.before(), item = code.get(from) ?? { end: pos.after(), rawText: pos.parent.textContent, matches: [] };
      const localFrom = match.from - pos.start(), localTo = match.to - pos.start();
      item.matches.push({ from: localFrom, to: localTo, text: item.rawText.slice(localFrom, localTo), current }); code.set(from, item);
    } else marks.push(Decoration.inline(match.from, match.to, { class: `preview-search-match${current ? " current" : ""}` }));
  });
  for (const [from, item] of code) marks.push(Decoration.node(from, item.end, {
    "data-search-ranges": JSON.stringify(item.matches.map(({ from: a, to: b, text, current }) => {
      // Convert CRLF offsets to LF offsets when painting into CodeMirror/DOM.
      if (!item.rawText.includes("\r")) return { from: a, to: b, text, current };
      const countCr = (limit: number) => {
        let cr = 0;
        for (let i = 0; i < limit; i++) if (item.rawText.charCodeAt(i) === 13 && item.rawText.charCodeAt(i + 1) === 10) cr++;
        return cr;
      };
      return { from: a - countCr(a), to: b - countCr(b), text: text.replace(/\r\n?/g, "\n"), current };
    })),
    ...(item.matches.some(match => match.current) ? { "data-search-current": "true" } : {}),
  }));
  return DecorationSet.create(doc, marks);
}

/** Workspace matches stay painted independently of native focus and the footer search. */
export const markdownSearchHighlights = $prose(() => new Plugin({
  key: searchHighlightsKey,
  state: {
    init: (): HighlightState => ({ search: DecorationSet.empty, navigation: DecorationSet.empty }),
    apply(tr, previous): HighlightState {
      const update = tr.getMeta(searchHighlightsKey) as Highlights | undefined;
      const navigation = tr.getMeta(navigationHighlightMeta) as MarkdownMatch | null | undefined;
      return {
        search: navigation ? DecorationSet.empty : update ? decorations(tr.doc, update) : previous.search.map(tr.mapping, tr.doc),
        navigation: navigation !== undefined
          ? navigation ? decorations(tr.doc, { matches: [navigation], current: 0 }) : DecorationSet.empty
          : tr.docChanged || update?.matches.length ? DecorationSet.empty : previous.navigation.map(tr.mapping, tr.doc),
      };
    },
  },
  props: { decorations: state => {
    const value = searchHighlightsKey.getState(state);
    return value?.search.add(state.doc, value.navigation.find());
  } },
  view(view) {
    // Custom code node views own their DOM, so paint their text without wrapping
    // Shiki spans or feeding DOM mutations back into the document model.
    const doc = view.dom.ownerDocument;
    const win = doc.defaultView as Window & { CSS?: typeof CSS; Highlight?: new (...ranges: Range[]) => Highlight };
    const registry = win.CSS?.highlights;
    const ranges: Range[] = [], current: Range[] = [];
    let frame = 0;
    const owner = {};
    const paint = () => {
      frame = 0; ranges.length = 0; current.length = 0;
      if (!registry || !win.Highlight) return;
      for (const block of view.dom.querySelectorAll<HTMLElement>("[data-search-ranges]")) {
        const matches = JSON.parse(block.dataset.searchRanges!) as {from: number; to: number; text?: string; current: boolean}[];
        const editor = block.querySelector<HTMLElement>(".cm-editor");
        const cm = editor?.getClientRects().length ? CodeMirrorView.findFromDOM(editor) : null;
        if (cm) {
          for (const match of matches) {
            if (match.from < 0 || match.to > cm.state.doc.length) continue;
            const from = cm.domAtPos(match.from), to = cm.domAtPos(match.to), range = doc.createRange();
            range.setStart(from.node, from.offset); range.setEnd(to.node, to.offset);
            ranges.push(range); if (match.current) current.push(range);
          }
          continue;
        }
        const codeContent = block.querySelector<HTMLElement>(".md-code-preview pre code");
        const content = codeContent?.getClientRects().length ? codeContent : block.querySelector<HTMLElement>(".md-raw-preview");
        if (!content || !content.getClientRects().length) continue;
        const texts: { node: Text; from: number; to: number }[] = [];
        const walker = doc.createTreeWalker(content, NodeFilter.SHOW_TEXT); let size = 0; let flat = "";
        while (walker.nextNode()) { const node = walker.currentNode as Text; texts.push({node, from: size, to: size + node.length}); size += node.length; if (!codeContent) flat += node.data; }
        let rawCursor = 0;
        for (const match of matches) {
          let mFrom = match.from, mTo = match.to;
          if (!codeContent) {
            const needle = match.text ?? "";
            if (!needle) continue;
            const foundAt = flat.indexOf(needle, rawCursor);
            if (foundAt < 0) continue;
            mFrom = foundAt; mTo = foundAt + needle.length; rawCursor = mTo;
          }
          const start = texts.find(text => text.to > mFrom), end = texts.find(text => text.to >= mTo);
          if (!start || !end) continue;
          const range = doc.createRange(); range.setStart(start.node, mFrom - start.from); range.setEnd(end.node, mTo - end.from);
          ranges.push(range); if (match.current) current.push(range);
        }
      }
      const owners = highlightOwners.get(doc) ?? new Map(); highlightOwners.set(doc, owners);
      owners.set(owner, { ranges: [...ranges], current: [...current] });
      registry.set("deditor-search", new win.Highlight(...Array.from(owners.values()).flatMap(value => value.ranges)));
      registry.set("deditor-search-current", new win.Highlight(...Array.from(owners.values()).flatMap(value => value.current)));
    };
    const schedule = () => { if (!frame) frame = win.requestAnimationFrame(paint); };
    const observer = new MutationObserver(schedule); observer.observe(view.dom, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "data-search-ranges"] });
    const clearNavigation = () => {
      if (searchHighlightsKey.getState(view.state)?.navigation.find().length) view.dispatch(view.state.tr.setMeta(navigationHighlightMeta, null));
    };
    view.dom.addEventListener("mousedown", clearNavigation, true);
    view.dom.addEventListener("keydown", clearNavigation, true);
    return { update: schedule, destroy() {
      view.dom.removeEventListener("mousedown", clearNavigation, true);
      view.dom.removeEventListener("keydown", clearNavigation, true);
      observer.disconnect(); win.cancelAnimationFrame(frame);
      const owners = highlightOwners.get(doc); owners?.delete(owner);
      if (registry && win.Highlight) {
        for (const [name, field] of [["deditor-search", "ranges"], ["deditor-search-current", "current"]] as const) {
          const remaining = Array.from(owners?.values() ?? []).flatMap(value => value[field]);
          if (remaining.length) registry.set(name, new win.Highlight(...remaining)); else registry.delete(name);
        }
      }
    } };
  },
}));
const highlightOwners = new WeakMap<Document, Map<object, { ranges: Range[]; current: Range[] }>>();

function blockMatchRect(block: HTMLElement): DOMRect | null {
  const raw = block.dataset.searchRanges;
  if (!raw) return null;
  let matches: { from: number; to: number; text?: string; current: boolean }[];
  try { matches = JSON.parse(raw); } catch { return null; }
  const active = matches.find(m => m.current);
  if (!active) return null;
  const doc = block.ownerDocument;
  const editor = block.querySelector<HTMLElement>(".cm-editor");
  const cm = editor?.getClientRects().length ? CodeMirrorView.findFromDOM(editor) : null;
  if (cm && active.from >= 0 && active.to <= cm.state.doc.length) {
    try {
      const from = cm.domAtPos(active.from), to = cm.domAtPos(active.to), range = doc.createRange();
      range.setStart(from.node, from.offset); range.setEnd(to.node, to.offset);
      const rect = range.getBoundingClientRect();
      if (rect.height || rect.width) return rect;
    } catch { /* fall through */ }
  }
  const codeContent = block.querySelector<HTMLElement>(".md-code-preview pre code");
  const content = codeContent?.getClientRects().length ? codeContent : block.querySelector<HTMLElement>(".md-raw-preview");
  if (!content || !content.getClientRects().length) return null;
  const texts: { node: Text; from: number; to: number }[] = [];
  const walker = doc.createTreeWalker(content, NodeFilter.SHOW_TEXT); let size = 0; let flat = "";
  while (walker.nextNode()) { const node = walker.currentNode as Text; texts.push({ node, from: size, to: size + node.length }); size += node.length; if (!codeContent) flat += node.data; }
  let mFrom = active.from, mTo = active.to;
  if (!codeContent) {
    const needle = active.text ?? "";
    const foundAt = needle ? flat.indexOf(needle) : -1;
    if (foundAt < 0) return null;
    mFrom = foundAt; mTo = foundAt + needle.length;
  }
  const start = texts.find(t => t.to > mFrom), end = texts.find(t => t.to >= mTo);
  if (!start || !end) return null;
  const range = doc.createRange();
  range.setStart(start.node, mFrom - start.from);
  range.setEnd(end.node, mTo - end.from);
  const rect = range.getBoundingClientRect();
  return rect.height || rect.width ? rect : null;
}

/** ProseMirror's native scroll path is skipped when focus is in the search input. */
export function scrollSearchMatch(view: EditorView, scroller: HTMLElement, match: MarkdownMatch, useHighlight = true) {
  if (view.isDestroyed || match.from < 0 || match.from > view.state.doc.content.size) return;
  const target = useHighlight ? view.dom.querySelector<HTMLElement>(".preview-search-match.current, [data-search-current]") : null;
  // Source navigation can focus an embedded CodeMirror. ProseMirror only knows
  // the outer code block's box, whereas the DOM range locates the actual match.
  const selection = !useHighlight ? view.dom.ownerDocument.getSelection() : null;
  const selectedRect = selection?.rangeCount && view.dom.contains(selection.anchorNode)
    ? selection.getRangeAt(0).getBoundingClientRect() : null;
  const targetRect = target ? (target.hasAttribute("data-search-current") ? blockMatchRect(target) ?? target.getBoundingClientRect() : target.getBoundingClientRect()) : null;
  let rect: { top: number; bottom: number } | null = targetRect ?? (selectedRect?.height ? selectedRect : null);
  if (!rect) {
    try { rect = view.coordsAtPos(match.from); } catch { return; }
  }
  if (!rect) return;
  const viewport = scroller.getBoundingClientRect();
  const top = Math.max(0, scroller.scrollTop + rect.top - viewport.top - scroller.clientHeight / 2 + (rect.bottom - rect.top) / 2);
  if (typeof scroller.scrollTo === "function") scroller.scrollTo({ top, behavior: "auto" });
  else scroller.scrollTop = top;
}
