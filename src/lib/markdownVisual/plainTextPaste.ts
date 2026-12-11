import { Mark, type Node as ProseNode, type Slice } from "@milkdown/kit/prose/model";
import { isInTable } from "@milkdown/kit/prose/tables";
import type { EditorView } from "@milkdown/kit/prose/view";
import { insertPlainText } from "./clipboardFormats";

const proseVscodeModes = new Set(["markdown", "mdx", "plaintext", "text"]);

function isVscodeProseClipboard(raw: string): boolean {
  if (!raw) return false;
  try {
    const mode = String(JSON.parse(raw)?.mode ?? "").toLowerCase();
    return proseVscodeModes.has(mode);
  } catch {
    return false;
  }
}

/** Preserve whitespace in ordinary text and parse Markdown/URLs directly without lossy DOM roundtrips. */
export function pastePlainText(view: EditorView, event: ClipboardEvent, slice: Slice, parse: (source: string) => ProseNode) {
  const data = event.clipboardData, text = data?.getData("text/plain");
  if (!view.editable || view.composing || view.state.selection.$from.parent.type.spec.code || !text) return false;
  const vscodeData = data?.getData("vscode-editor-data") ?? "";
  if (vscodeData) {
    // VS Code marks plain text and Markdown tabs with vscode-editor-data; do not
    // let Milkdown wrap pasted prose or Markdown into a fenced code block.
    if (isVscodeProseClipboard(vscodeData)) return insertPlainText(view, text, parse);
    return false;
  }
  if (data?.getData("text/html")) return false;
  // Multi-line plain text inside a table cell should become single <br> breaks
  // rather than multiple paragraphs that serialize as <br><br>.
  if (isInTable(view.state) && /[\r\n]/.test(text)) return insertPlainText(view, text, parse);
  // Structured Markdown, references, entities, bare URLs and escaped syntax
  // insert the parsed ProseMirror slice directly so bare links and line breaks
  // survive without Milkdown's DOMSerializer -> DOMParser roundtrip.
  const parsed = parse(text);
  let plain = true;
  parsed.descendants(node => {
    if (!["paragraph", "text", "hardbreak"].includes(node.type.name) || node.marks.length) plain = false;
  });
  const normalized = (value: string) => value.replace(/\s+/g, " ").trim();
  if (!plain || normalized(parsed.textBetween(0, parsed.content.size, " ", " ")) !== normalized(text)) {
    return insertPlainText(view, text, parse);
  }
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
