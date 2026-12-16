import { withBackground } from "./background";
import { inlineProjection } from "./inlineSource";
import { paragraphSchema } from "@milkdown/kit/preset/commonmark";
import { $prose } from "@milkdown/kit/utils";
import { Plugin } from "@milkdown/kit/prose/state";

/** A user-inserted terminal break must survive serialization before more typing. */
export const faithfulParagraph = paragraphSchema.extendSchema(previous => ctx => {
  const base = previous(ctx);
  return withBackground({ ...base, toMarkdown: { ...base.toMarkdown, runner: (state, node) => {
    if (node.lastChild?.type.name !== "hardbreak" || node.lastChild.attrs.isInline) {
      base.toMarkdown.runner(state, node); return;
    }
    // A Markdown backslash break needs following text; <br> also survives at EOF.
    state.openNode("paragraph");
    state.next(node.content.cut(0, node.content.size - 1));
    state.addNode("html", undefined, "<br>");
    state.closeNode();
  } } });
});

/** Soft breaks only join lines inside a paragraph; remove orphaned edge copies after splits/deletes. */
export const cleanOrphanSoftBreaks = $prose(() => new Plugin({
  appendTransaction(transactions, _oldState, state) {
    if (!transactions.some(tr => tr.docChanged && !tr.getMeta(inlineProjection) && tr.getMeta("addToHistory") !== false)) return null;
    const ranges: { from: number; to: number }[] = [];
    for (let t = 0; t < transactions.length; t++) {
      const tr = transactions[t];
      if (!tr.docChanged) continue;
      for (let s = 0; s < tr.mapping.maps.length; s++) {
        tr.mapping.maps[s].forEach((_oldStart, _oldEnd, newStart, newEnd) => {
          let from = newStart, to = newEnd;
          for (let r = s + 1; r < tr.mapping.maps.length; r++) {
            from = tr.mapping.maps[r].map(from, -1);
            to = tr.mapping.maps[r].map(to, 1);
          }
          for (let nt = t + 1; nt < transactions.length; nt++) {
            from = transactions[nt].mapping.map(from, -1);
            to = transactions[nt].mapping.map(to, 1);
          }
          ranges.push({ from: Math.max(0, Math.min(from, state.doc.content.size)), to: Math.max(0, Math.min(to, state.doc.content.size)) });
        });
      }
    }
    if (!ranges.length) return null;
    const seen = new Set<number>();
    const deletions: { from: number; to: number }[] = [];
    const isSoftBreak = (child: { type: { name: string }; attrs: Record<string, unknown> }) =>
      child.type.name === "hardbreak" && Boolean(child.attrs.isInline);
    for (const range of ranges) {
      state.doc.nodesBetween(range.from, range.to, (node, pos) => {
        if (!["paragraph", "heading"].includes(node.type.name)) return;
        if (seen.has(pos)) return false;
        seen.add(pos);
        if (!node.childCount) return false;
        let start = 0;
        let offset = pos + 1;
        while (start < node.childCount && isSoftBreak(node.child(start))) {
          const size = node.child(start).nodeSize;
          deletions.push({ from: offset, to: offset + size });
          offset += size;
          start++;
        }
        let end = node.childCount - 1;
        let tailOffset = pos + node.nodeSize - 1;
        while (end >= start && isSoftBreak(node.child(end))) {
          const size = node.child(end).nodeSize;
          deletions.push({ from: tailOffset - size, to: tailOffset });
          tailOffset -= size;
          end--;
        }
        return false;
      });
    }
    if (!deletions.length) return null;
    deletions.sort((a, b) => b.from - a.from);
    const tr = state.tr;
    for (const del of deletions) tr.delete(del.from, del.to);
    return tr;
  },
}));
