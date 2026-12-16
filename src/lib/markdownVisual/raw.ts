import { backgroundTree } from "../markdownBackground";
import { orderFootnoteTree } from "./footnoteOrder";
import { taskIndentTree } from "./taskIndent";
import { editableBlockTree } from "./blockTree";
import { sizedImages } from "./image";
import { tableListTree } from "./tableLists";
import { inlineHtmlMarks } from "./inline";
import { referenceLinks } from "./references";
import { $nodeSchema, $remark } from "@milkdown/kit/utils";
import { codeBlockSchema } from "@milkdown/kit/preset/commonmark";
import type { Node as ProseNode } from "@milkdown/kit/prose/model";
import remarkFrontmatter from "remark-frontmatter";
import { remarkCjkEmphasis } from "./cjkEmphasis";
import { remarkCurrencyMath } from "./currencyMath";
import { protectedTree, type SourceNode } from "./document";
export const frontmatter = $remark("deditorFrontmatter", () => remarkFrontmatter, ["yaml", "toml"]);
export const currencyMath = $remark("deditorCurrencyMath", () => remarkCurrencyMath);
export const cjkEmphasis = $remark("deditorCjkEmphasis", () => remarkCjkEmphasis);
export function isMathBlockNode(node: ProseNode): boolean {
  if (node.type.name !== "code_block") return false;
  if (node.attrs.mathBlock === true) return true;
  if (node.attrs.mathBlock === false) return false;
  return node.attrs.language === "LaTeX";
}
/** Preserve fenced ```latex code blocks distinct from $$...$$ display math blocks. */
export const faithfulCodeBlock = codeBlockSchema.extendSchema(previous => ctx => {
  const base = previous(ctx);
  return { ...base,
    attrs: { ...base.attrs, mathBlock: { default: null } },
    parseMarkdown: { ...base.parseMarkdown, runner: (state, node, type) => {
      // Crepe's remarkMathBlockPlugin rewrites $$ math AST nodes into synthetic
      // { type: "code", lang: "LaTeX", value } nodes without source positions.
      // Authored fenced code blocks always carry source positions.
      const mathBlock = !node.position && String(node.lang ?? "").toLowerCase() === "latex";
      state.openNode(type, { language: node.lang ?? "", mathBlock });
      if (node.value) state.addText(String(node.value));
      state.closeNode();
    } },
    toMarkdown: { ...base.toMarkdown, runner: (state, node) => {
      if (isMathBlockNode(node)) {
        state.addNode("math", undefined, node.content.firstChild?.text || "");
      } else {
        state.addNode("code", undefined, node.content.firstChild?.text || "", { lang: node.attrs.language || undefined });
      }
    } },
  };
});
export function rawRemark(mdx: boolean) {
  return $remark("deditorPreserve", () => () => (tree: unknown, file: { value: unknown }) => {
    editableBlockTree(tree as SourceNode, String(file.value));
    tableListTree(tree as SourceNode, String(file.value));
    taskIndentTree(tree as SourceNode);
    backgroundTree(tree as SourceNode);
    inlineHtmlMarks(tree as SourceNode);
    referenceLinks(tree as SourceNode);
    sizedImages(tree as SourceNode);
    if (!mdx) orderFootnoteTree(tree as SourceNode);
    protectedTree(tree as SourceNode, String(file.value), mdx);
  });
}
export const rawSchema = $nodeSchema("deditor_raw", () => ({
  group: "block", content: "text*", code: true, defining: true, isolating: true, marks: "",
  // Clipboard HTML must match this tagged block before the generic code <pre> rule.
  parseDOM: [{ tag: "pre[data-deditor-raw]", priority: 100, preserveWhitespace: "full" }],
  toDOM: () => ["pre", { "data-deditor-raw": "true" }, 0],
  parseMarkdown: {
    match: n => n.type === "deditorRaw",
    runner: (state, node, type) => { state.openNode(type); if (node.value) state.addText(String(node.value)); state.closeNode(); },
  },
  toMarkdown: { match: n => n.type.name === "deditor_raw", runner: (state, node) => { state.addNode("html", undefined, node.textContent); } },
}));
