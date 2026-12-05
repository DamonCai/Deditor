import { Mark, type Node as ProseNode, type Slice } from "@milkdown/kit/prose/model";
import type { EditorView } from "@milkdown/kit/prose/view";

/** Preserve whitespace in ordinary text before the Markdown clipboard roundtrip trims it. */
export function pastePlainText(view: EditorView, event: ClipboardEvent, slice: Slice, parse: (source: string) => ProseNode) {
  const data = event.clipboardData, text = data?.getData("text/plain");
  if (!view.editable || view.composing || view.state.selection.$from.parent.type.spec.code || !text ||
      data?.getData("text/html") || data?.getData("vscode-editor-data")) return false;
  // Structured Markdown, references, entities and escaped syntax keep the
  // Markdown paste path. Only unformatted text uses the browser's text slice.
  const parsed = parse(text);
  let plain = true;
  parsed.descendants(node => {
    if (!["paragraph", "text", "hardbreak"].includes(node.type.name) || node.marks.length) plain = false;
  });
  const normalized = (value: string) => value.replace(/\s+/g, " ").trim();
  if (!plain || normalized(parsed.textBetween(0, parsed.content.size, " ", " ")) !== normalized(text)) return false;
  const { selection, tr } = view.state;
  const { $from, $to } = selection;
  const htmlMark = view.state.schema.marks.deditor_html;
  // The clipboard slice may drop the source-backed HTML mark. When replacing
  // text wholly inside one marked run, retain the destination formatting.
  const run = $from.nodeAfter;
  if (!selection.empty && !/[\r\n]/.test(text) && $from.sameParent($to) && run?.isText
      && run.nodeSize >= selection.to - selection.from && run.marks.some(mark => mark.type === htmlMark)) {
    const marks = $from.marksAcross($to) ?? Mark.none;
    tr.replaceSelectionWith(view.state.schema.text(text, marks), false);
  } else tr.replaceSelection(slice);
  view.dispatch(tr.setMeta("paste", true).setMeta("uiEvent", "paste").scrollIntoView());
  return true;
}
