import { type Node as ProseNode, type Slice } from "@milkdown/kit/prose/model";
import { isInTable } from "@milkdown/kit/prose/tables";
import type { EditorView } from "@milkdown/kit/prose/view";
import { destinationHtmlMarks, insertPlainText } from "./clipboardFormats";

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
  const { tr } = view.state;
  // The clipboard slice may drop the source-backed HTML mark. When replacing
  // or inserting wholly inside one marked run, retain the destination formatting.
  const preservedMarks = !/[\r\n]/.test(text) ? destinationHtmlMarks(view.state) : null;
  if (preservedMarks) {
    tr.replaceSelectionWith(view.state.schema.text(text, preservedMarks), false);
  } else tr.replaceSelection(slice);
  view.dispatch(tr.setMeta("paste", true).setMeta("uiEvent", "paste").scrollIntoView());
  return true;
}
