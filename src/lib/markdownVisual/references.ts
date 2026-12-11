import { linkSchema } from "@milkdown/kit/preset/commonmark";
import type { SourceNode } from "./document";

type ReferenceNode = SourceNode & { identifier?: string; label?: string; referenceType?: string; url?: string; title?: string; reference?: unknown; bare?: boolean };

function isBareLinkPair(text: string, href: string): boolean {
  return /^https?:\/\//i.test(href) && text === href
    || /^www\./i.test(text) && href === `http://${text}`
    || /^mailto:/i.test(href) && text === href.slice(7) && text.includes("@");
}

/** Resolve link references for editing, retaining their original Markdown identity. */
export function referenceLinks(tree: SourceNode) {
  const definitions = new Map<string, ReferenceNode>();
  const key = (value = "") => value.replace(/\s+/g, " ").trim().toUpperCase();
  tree.children?.forEach((node: ReferenceNode) => {
    if (node.type === "definition" && !definitions.has(key(node.identifier))) definitions.set(key(node.identifier), node);
  });
  const visit = (node: ReferenceNode) => {
    if (node.type === "linkReference" || node.type === "imageReference") {
      const definition = definitions.get(key(node.identifier));
      if (definition) {
        node.reference = { identifier: node.identifier, label: node.label, referenceType: "full", href: definition.url, title: definition.title ?? null };
        node.type = node.type === "linkReference" ? "link" : "image"; node.url = definition.url; node.title = definition.title;
      }
    } else if (node.type === "link" && !node.title && node.children?.length === 1 && node.children[0].type === "text") {
      const child = node.children[0];
      const start = node.position?.start.offset, end = node.position?.end.offset;
      if (start !== undefined && end !== undefined && start === child.position?.start.offset && end === child.position?.end.offset
          && isBareLinkPair(child.value ?? "", node.url ?? "")) {
        node.bare = true;
      }
    }
    node.children?.forEach(visit);
  };
  visit(tree);
}

export const faithfulLink = linkSchema.extendSchema(previous => ctx => {
  const base = previous(ctx);
  return { ...base, attrs: { ...base.attrs, reference: { default: null }, bare: { default: false } },
    parseDOM: base.parseDOM?.map(rule => !("tag" in rule) || !rule.tag ? rule : { ...rule, getAttrs: (dom: HTMLElement) => {
      const href = dom.getAttribute("href") ?? "";
      const title = dom.getAttribute("title");
      const text = (dom.textContent ?? "").trim();
      return { href, title, reference: null, bare: !title && isBareLinkPair(text, href) };
    } }),
    // Do not leak reference or bare-autolink bookkeeping into HTML attributes.
    toDOM: mark => {
      const spec = base.toDOM!(Object.assign(Object.create(mark), { attrs: { href: mark.attrs.href, title: mark.attrs.title } }), false);
      // Milkdown strips file: by default; DEditor intercepts these anchors to
      // open local documents. Keep its sanitization for all other protocols.
      if (Array.isArray(spec) && spec[1] && typeof spec[1] === "object" && /^file:/i.test(mark.attrs.href)) {
        (spec[1] as Record<string, unknown>).href = mark.attrs.href;
      }
      return spec;
    },
    parseMarkdown: { ...base.parseMarkdown, runner: (state, node, type) => {
      state.openMark(type, { href: node.url, title: node.title ?? null, reference: node.reference ?? null, bare: Boolean(node.bare) });
      state.next(node.children); state.closeMark(type);
    } },
    toMarkdown: { ...base.toMarkdown, runner: (state, mark, node) => {
      const reference = mark.attrs.reference;
      if (reference && reference.href === mark.attrs.href && reference.title === mark.attrs.title) {
        state.withMark(mark, "linkReference", undefined, { identifier: reference.identifier, label: reference.label, referenceType: "full" });
      } else if (mark.attrs.bare && !mark.attrs.title) {
        state.withMark(mark, "deditor_bare_link", undefined, { title: null, url: mark.attrs.href });
      } else base.toMarkdown.runner(state, mark, node);
    } },
  };
});
