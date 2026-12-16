import { $markSchema } from "@milkdown/kit/utils";
import { remarkStringifyOptionsCtx } from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";
import { decodeHTMLStrict } from "entities";
import { codePointAtPos, codePointBefore, encodeAttentionSide } from "../markdownEmphasis";
import { emojiValue } from "../markdownShorthand";
import type { SourceNode } from "./document";
import { parseSourceSyntax } from "./sourceSyntax";
const tags: Record<string, string> = { deditor_underline: "u", deditor_sup: "sup", deditor_sub: "sub" };
const kinds = ["deditor_color", "deditor_background", ...Object.keys(tags)];
const safeInlineTags = new Set(["span", "mark", "kbd", "b", "strong", "i", "em", "s", "del", "small", "abbr", "cite", "q", "time", "ins", "u", "sup", "sub"]);
const legacyFontColor = /^<font\s+color\s*=\s*(?:"[^"]+"|'[^']+'|[^\s<>"'=]+)\s*>$/i;
const bareLinkDisallowed = new Set(["autolink", "link", "image", "label", "reference", "destinationLiteral", "destinationRaw"]);
const ignoredCssColors = new Set(["transparent", "inherit", "initial", "unset", "revert", "revert-layer", "currentcolor", "windowtext", "canvas", "canvastext"]);

/** Convert valid CSS rgb/rgba/hex colors to `#rrggbb`; return null for transparent/inherited keywords. */
export function normalizeInlineColor(raw: string): string | null {
  const value = raw.trim();
  if (!value || ignoredCssColors.has(value.toLowerCase())) return null;
  const hex3 = value.match(/^#([\da-f])([\da-f])([\da-f])$/i);
  if (hex3) return `#${hex3[1]}${hex3[1]}${hex3[2]}${hex3[2]}${hex3[3]}${hex3[3]}`.toLowerCase();
  const hex6 = value.match(/^#([\da-f]{6})(?:([\da-f]{2}))?$/i);
  if (hex6) return hex6[2] && parseInt(hex6[2], 16) <= 12 ? null : `#${hex6[1]}`.toLowerCase();
  const rgb = value.match(/^rgba?\(\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})(?:\s*[,/]\s*([\d.]+)(%?))?\s*\)$/i);
  if (rgb) {
    if (rgb[4] !== undefined) {
      const alpha = Number(rgb[4]) / (rgb[5] ? 100 : 1);
      if (!Number.isFinite(alpha) || alpha <= 0.05) return null;
    }
    const hex = [rgb[1], rgb[2], rgb[3]].map(part => Math.max(0, Math.min(255, Number(part))).toString(16).padStart(2, "0")).join("");
    return `#${hex}`;
  }
  return value;
}

function opening(kind: string, color: string) {
  return tags[kind] ? `<${tags[kind]}>` : `<span style="${kind === "deditor_color" ? "color" : "background"}:${color}">`;
}
function isSafeBareAutolink(value: string, url: string, before: string, after: string, stack: readonly string[]): boolean {
  if (!value || stack.some(name => bareLinkDisallowed.has(name))) return false;
  if (/[\s<>[\]|`\\]/.test(value)) return false;
  if (before) {
    if (/[\\<]$/.test(before)) return false;
    if (/^https?:\/\//i.test(value) && /[A-Za-z]$/.test(before)) return false;
    if (/^www\./i.test(value) && !/[\s(*_[\]~]$/.test(before)) return false;
    if (url.startsWith("mailto:") && /[\/+\-._A-Za-z0-9]$/.test(before)) return false;
  }
  if (after && !/^[ \t\r\n|]/.test(after) && !(after === ")" && !value.includes("("))) return false;
  const parsed = parseSourceSyntax(value);
  const paragraph = parsed.children?.length === 1 && parsed.children[0].type === "paragraph" ? parsed.children[0] : null;
  const link = paragraph?.children?.length === 1 && paragraph.children[0].type === "link" ? paragraph.children[0] as SourceNode & { url?: string } : null;
  return !!link && link.url === url && link.children?.length === 1 && link.children[0].type === "text" && link.children[0].value === value;
}
export function inlineHtmlMarks(tree: SourceNode) {
  if (!tree.children) return;
  tree.children.forEach(inlineHtmlMarks);
  const result: SourceNode[] = [];
  for (let i = 0; i < tree.children.length; i++) {
    const node = tree.children[i];
    if (node.type !== "html") { result.push(node); continue; }
    if (/^<br\s*\/?>$/i.test(node.value ?? "")) { result.push({ type: "break", position: node.position }); continue; }
    const color = node.value?.match(/^<span\s+style=["'](color|background(?:-color)?):\s*(#[\da-f]{6});?["']\s*>$/i);
    const tag = node.value?.match(/^<(u|sup|sub)>$/i)?.[1]?.toLowerCase();
    const genericTag = node.value?.match(/^<([a-z]+)(?:\s[^<>]*)?>$/i)?.[1]?.toLowerCase();
    if (!color && !tag && (!genericTag || !safeInlineTags.has(genericTag) && !legacyFontColor.test(node.value ?? ""))) { result.push(node); continue; }
    const tagName = tag ?? genericTag ?? "span", close = `</${tagName}>`;
    let end = i + 1, depth = 1;
    for (; end < tree.children.length; end++) {
      const other = tree.children[end];
      if (other.type !== "html") continue;
      if (other.value?.toLowerCase() === close && --depth === 0) break;
      if (new RegExp(`^<${tagName}(?:\\s[^<>]*)?>$`, "i").test(other.value ?? "")) depth++;
    }
    if (end === tree.children.length || end === i + 1) { result.push(node); continue; }
    const type = tag ? Object.keys(tags).find(key => tags[key] === tag)! : color ? color[1].toLowerCase() === "color" ? "deditor_color" : "deditor_background" : "deditor_html";
    const mark: SourceNode = { type, value: type === "deditor_html" ? node.value : color?.[2], children: tree.children.slice(i + 1, end), position: node.position && tree.children[end].position ? { start: node.position.start, end: tree.children[end].position!.end } : undefined };
    inlineHtmlMarks(mark); result.push(mark); i = end;
  }
  tree.children = result;
}
export const inlineSchemas = kinds.map(kind => $markSchema(kind, () => {
  const markerAttr = kind === "deditor_color" ? "data-deditor-color" : "data-deditor-background";
  return {
    attrs: { color: { default: "#000000" } },
    parseDOM: tags[kind]
      ? [{ tag: tags[kind], getAttrs: (dom: HTMLElement) => dom.hasAttribute("data-deditor-html") || dom.hasAttribute("data-md-shorthand") ? false : null }]
      : [{ tag: "span[style]", getAttrs: (dom: HTMLElement) => {
      if (dom.hasAttribute("data-md-inline-source") || dom.hasAttribute("data-deditor-html")) return false;
      // During live DOM mutations inside the editor, WebKit/Chromium can
      // synthesize <span style="color:...; background-color:..."> from
      // computed styles when merging/deleting elements. Only authored marks
      // rendered by toDOM carry the marker attribute; pasted HTML is detached.
      if (dom.isConnected && dom.closest(".ProseMirror") && !dom.hasAttribute(markerAttr)) return false;
      const color = normalizeInlineColor(kind === "deditor_color" ? dom.style.color : dom.style.backgroundColor);
      return color ? { color } : false;
    } }],
    toDOM: mark => tags[kind] ? [tags[kind], 0] : ["span", { [markerAttr]: "true", style: `${kind === "deditor_color" ? "color" : "background"}:${mark.attrs.color}` }, 0],
    parseMarkdown: { match: n => n.type === kind, runner: (state, node, type) => { state.openMark(type, { color: node.value ?? "#000000" }); state.next(node.children); state.closeMark(type); } },
    toMarkdown: { match: mark => mark.type.name === kind, runner: (state, mark) => { state.withMark(mark, kind, undefined, { color: mark.attrs.color }); } },
  };
}));
export const faithfulInlineHtml = $markSchema("deditor_html", () => ({
  attrs: { opening: { default: "<span>" } },
  excludes: "",
  parseDOM: [
    { tag: "[data-deditor-html]", priority: 70, getAttrs: (dom: HTMLElement) => {
      const opening = dom.getAttribute("data-deditor-html");
      return opening ? { opening } : false;
    } },
    { tag: "font[color]", priority: 60, getAttrs: (dom: HTMLElement) => {
      const color = dom.getAttribute("color")?.trim();
      if (!color || /[<>"']/.test(color)) return false;
      return { opening: `<font color="${color}">` };
    } },
  ],
  // Only inline presentation reaches the live DOM. Source attributes, including
  // scripts and positioning styles, remain inert in the Markdown document.
  toDOM: mark => {
    const element = document.createElement("template");
    element.innerHTML = mark.attrs.opening;
    const original = element.content.firstElementChild as HTMLElement | null;
    const tag = original?.tagName.toLowerCase() ?? "span";
    if (tag === "font" && legacyFontColor.test(mark.attrs.opening)) return ["font", { color: original!.getAttribute("color"), "data-deditor-html": mark.attrs.opening }, 0];
    const style = ["color", "background-color", "font-weight", "font-style", "text-decoration"].map(property => {
      const value = original?.style?.getPropertyValue(property);
      return value ? `${property}:${value}` : "";
    }).filter(Boolean).join(";");
    return [safeInlineTags.has(tag) ? tag : "span", { ...(style ? { style } : {}), "data-deditor-html": mark.attrs.opening }, 0];
  },
  parseMarkdown: { match: node => node.type === "deditor_html", runner: (state, node, type) => {
    state.openMark(type, { opening: node.value }); state.next(node.children); state.closeMark(type);
  } },
  toMarkdown: { match: mark => mark.type.name === "deditor_html", runner: (state, mark) => { state.withMark(mark, "deditor_html", undefined, { opening: mark.attrs.opening }); } },
}));
// Keep text serialization readable when a block changes shape. Intraword
// underscores cannot form emphasis; ampersands need escaping only for entities;
// lone `=` cannot form `==highlight==` or a setext underline; lone `~` inside a
// whitespace-bounded token cannot form `~~strike~~` or `~sub~`; non-URL `.`,
// `:` and `@` cannot trigger GFM autolinks; single or all-currency `$` cannot
// form inline math under remarkCurrencyMath / markdown-it-katex.
function blockAllowsPlainDollars(parent: unknown): boolean {
  const block = parent as { type?: string; children?: SourceNode[] } | undefined;
  if (!block || !["paragraph", "heading", "tableCell"].includes(block.type ?? "")) return false;
  let total = 0, allCurrency = true, hasMathOrOtherDollar = false;
  const walk = (node: SourceNode & { url?: string; title?: string; opening?: string }) => {
    if (hasMathOrOtherDollar) return;
    if (node.type === "inlineMath" || node.type === "math") { hasMathOrOtherDollar = true; return; }
    if (node.type === "inlineCode" || node.type === "code" || node.type === "html") {
      if (node.value?.includes("$")) hasMathOrOtherDollar = true;
      return;
    }
    if (node.url?.includes("$") || node.title?.includes("$") || node.opening?.includes("$")) {
      hasMathOrOtherDollar = true;
      return;
    }
    if (node.type === "text" && node.value) {
      const value = node.value;
      for (let i = 0; i < value.length; i++) {
        if (value[i] !== "$") continue;
        total++;
        const prev = i > 0 ? value[i - 1] : "";
        const next = i + 1 < value.length ? value[i + 1] : "";
        if (prev === "$" || next === "$" || !/[0-9]/.test(next)) allCurrency = false;
      }
    }
    node.children?.forEach(walk);
  };
  block.children?.forEach(walk);
  return !hasMathOrOtherDollar && total > 0 && (total === 1 || allCurrency);
}
export function plainUnneededTextEscapes(value: string, before = "", after = "", plainDollars = false) {
  let plain = value.replace(/(?<=[\p{L}\p{N}])\\_(?=[\p{L}\p{N}])/gu, "_");
  plain = plain.replace(/(?<!\\)\\&/g, (escape, offset: number) => {
    const tail = plain.slice(offset + 1);
    const entity = tail.match(/^&(?:#[xX][\da-fA-F]+|#\d+|[A-Za-z][A-Za-z\d]*);/)?.[0];
    if (entity && decodeHTMLStrict(entity) !== entity) return escape;
    if (offset + 2 === plain.length && /[#A-Za-z]/.test(after)) return escape;
    return "&";
  });
  plain = plain.replace(/(?<!\\)\\=/g, (escape, offset: number) => {
    const left = plain.slice(0, offset);
    const atLineStart = offset === 0
      ? before === "" || /[\r\n]/.test(before)
      : /[\r\n][ \t]*$/.test(left) || (before === "" || /[\r\n]/.test(before)) && /^[ \t]*$/.test(left);
    if (atLineStart || (offset === 0 ? before === "=" : left.endsWith("="))) return escape;
    const right = plain.slice(offset + 2);
    if (right ? right.startsWith("=") || right.startsWith("\\=") : after === "=") return escape;
    return "=";
  });
  plain = plain.replace(/(?<!\\)\\~/g, (escape, offset: number) => {
    const left = plain.slice(0, offset);
    const atLineStart = offset === 0
      ? before === "" || /[\r\n]/.test(before)
      : /[\r\n][ \t]*$/.test(left) || (before === "" || /[\r\n]/.test(before)) && /^[ \t]*$/.test(left);
    if (atLineStart || (offset === 0 ? before === "~" : left.endsWith("~"))) return escape;
    const right = plain.slice(offset + 2);
    if (right ? right.startsWith("~") || right.startsWith("\\~") : after === "~") return escape;
    let start = offset;
    while (start > 0 && !/\s/.test(plain[start - 1])) {
      if (plain[start - 1] === "~") return escape;
      start--;
    }
    if (start === 0 && before && !/\s/.test(before)) return escape;
    let end = offset + 2;
    while (end < plain.length && !/\s/.test(plain[end])) {
      if (plain[end] === "~") return escape;
      end++;
    }
    if (end === plain.length && after && !/\s/.test(after)) return escape;
    return "~";
  });
  if (plainDollars) {
    plain = plain.replace(/(?<!\\)\\\$/g, (escape, offset: number) => {
      const left = plain.slice(0, offset);
      const right = plain.slice(offset + 2);
      if ((offset === 0 ? before === "$" : left.endsWith("$")) || (right ? right.startsWith("$") || right.startsWith("\\$") : after === "$")) return escape;
      return "$";
    });
  }
  plain = plain.replace(/(?<!\\)\\\./g, (escape, offset: number) => {
    if (offset === 0 || !/[Ww]/.test(plain[offset - 1])) return escape;
    const prefix = before + plain.slice(0, offset);
    if (/(?:^|[^A-Za-z\d])www$/i.test(prefix) || offset < 3 && /(?:^|[^A-Za-z\d])w{1,3}$/i.test(prefix)) return escape;
    return ".";
  });
  plain = plain.replace(/(?<!\\)\\\^/g, (escape, offset: number) => {
    const left = plain.slice(0, offset);
    const right = plain.slice(offset + 2);
    if ((offset === 0 ? before === "^" : left.endsWith("^")) || (right ? right.startsWith("^") || right.startsWith("\\^") : after === "^")) return escape;
    let start = offset;
    while (start > 0 && !/\s/.test(plain[start - 1])) {
      if (plain[start - 1] === "^") return escape;
      start--;
    }
    if (start === 0 && before && !/\s/.test(before)) return escape;
    let end = offset + 2;
    while (end < plain.length && !/\s/.test(plain[end])) {
      if (plain[end] === "^") return escape;
      end++;
    }
    if (end === plain.length && after && !/\s/.test(after)) return escape;
    return "^";
  });
  plain = plain.replace(/(?<!\\)\\:/g, (escape, offset: number) => {
    const right = plain.slice(offset + 2);
    const emojiMatch = (right + after).match(/^([\w+-]+)\\?:/);
    if (emojiMatch && emojiValue(emojiMatch[1])) return escape;
    if (right ? !right.startsWith("//") && !(right === "/" && after === "/") : after !== "/") return ":";
    const prefix = before + plain.slice(0, offset);
    if (/(?:^|[^A-Za-z])https?$/i.test(prefix) || offset < 5 && /^(?:h|ht|htt|http|https|t|tt|ttp|ttps|tp|tps|p|ps|s)$/i.test(plain.slice(0, offset)) && /[A-Za-z]/.test(before)) return escape;
    return ":";
  });
  plain = plain.replace(/(?<!\\)\\@/g, (escape, offset: number) => {
    const right = plain.slice(offset + 2);
    if (/^[-\w]+(?:\.[-\w]+)+/.test(right + after)) return escape;
    if (!right || /^[-\w]+$/.test(right) && /[-.\w]/.test(after)) return escape;
    return "@";
  });
  return plain;
}
type BareLinkNode = { type: string; url: string; title?: string | null; children?: { type: string; value?: string }[] };
type StringifyState = {
  stack: string[];
  safe: (value: string, info: { before?: string; after?: string }) => string;
  containerPhrasing: (node: unknown, info: unknown) => string;
  handle: (node: unknown, parent: unknown, state: StringifyState, info: unknown) => string;
};
const bareLinkHandler = Object.assign(
  (node: BareLinkNode, parent: unknown, state: StringifyState, info: { before?: string; after?: string }) => {
    const value = node.children?.length === 1 && node.children[0].type === "text" ? node.children[0].value ?? "" : "";
    if (!node.title && isSafeBareAutolink(value, node.url, info.before ?? "", info.after ?? "", state.stack)) return value;
    return state.handle({ ...node, type: "link" }, parent, state, info);
  },
  {
    peek(node: BareLinkNode) {
      const value = node.children?.length === 1 && node.children[0].type === "text" ? node.children[0].value ?? "" : "";
      if (!node.title && value && !/[\s<>[\]|`\\]/.test(value) && (node.url === value || node.url === `http://${value}` || node.url === `mailto:${value}`)) {
        return value.charAt(0);
      }
      return "<";
    },
  },
);
type AttentionNode = { type: "strong" | "emphasis"; marker?: string; children?: SourceNode[] };
type AttentionInfo = { before?: string; after?: string; lineShift?: number; now?: { line: number; column: number } };
type AttentionState = StringifyState & {
  options: { strong?: string; emphasis?: string };
  enter: (constructName: string) => () => void;
  createTracker: (info: AttentionInfo) => { move: (value: string) => string; current: () => AttentionInfo };
  attentionEncodeSurroundingInfo?: { before: boolean; after: boolean };
};
function encodeCharRef(cp: number): string {
  return `&#x${cp.toString(16).toUpperCase()};`;
}
function createAttentionHandler(kind: "strong" | "emphasis") {
  const handler = Object.assign(
    (node: AttentionNode, _parent: unknown, state: AttentionState, info: AttentionInfo) => {
      const marker = node.marker || state.options[kind] || "*";
      const delimiter = kind === "strong" ? marker + marker : marker;
      const exit = state.enter(kind);
      const tracker = state.createTracker(info);
      const before = tracker.move(delimiter);
      let between = tracker.move(
        state.containerPhrasing(node, { ...tracker.current(), before, after: marker }),
      );
      let open = { inside: false, outside: false };
      let close = { inside: false, outside: false };
      if (between.length > 0) {
        const beforeOuter = codePointBefore(info.before ?? "", (info.before ?? "").length);
        const betweenHead = codePointAtPos(between, 0);
        const beforeLoneSurrogate = beforeOuter !== null && beforeOuter >= 0xd800 && beforeOuter <= 0xdfff;
        open = beforeLoneSurrogate ? { inside: false, outside: false } : encodeAttentionSide(beforeOuter, betweenHead, marker);
        if (open.inside && betweenHead !== null) {
          between = encodeCharRef(betweenHead) + between.slice(betweenHead > 0xffff ? 2 : 1);
        }
        const afterOuter = codePointAtPos(info.after ?? "", 0);
        const betweenTail = codePointBefore(between, between.length);
        const afterLoneSurrogate = afterOuter !== null && afterOuter >= 0xd800 && afterOuter <= 0xdfff;
        close = afterLoneSurrogate ? { inside: false, outside: false } : encodeAttentionSide(afterOuter, betweenTail, marker);
        if (close.inside && betweenTail !== null) {
          between = between.slice(0, -(betweenTail > 0xffff ? 2 : 1)) + encodeCharRef(betweenTail);
        }
      }
      const after = tracker.move(delimiter);
      exit();
      state.attentionEncodeSurroundingInfo = { before: open.outside, after: close.outside };
      return before + between + after;
    },
    {
      peek: (_node: AttentionNode, _parent: unknown, state: AttentionState) => state.options[kind] || "*",
    },
  );
  return handler;
}
const cjkStrongHandler = createAttentionHandler("strong");
const cjkEmphasisHandler = createAttentionHandler("emphasis");
export function configureInlineSerialization(ctx: Ctx) {
  ctx.update(remarkStringifyOptionsCtx, prev => ({ ...prev, handlers: { ...prev.handlers,
    text: (node, parent, state, info) => plainUnneededTextEscapes(
      prev.handlers?.text?.(node, parent, state, info) ?? state.safe(node.value, info),
      info?.before ?? "",
      info?.after ?? "",
      blockAllowsPlainDollars(parent),
    ),
    deditor_bare_link: bareLinkHandler,
    deditor_html: (node: { opening: string }, _parent: unknown, state: { containerPhrasing: (node: unknown, info: unknown) => string }, info: unknown) => node.opening + state.containerPhrasing(node, info) + `</${node.opening.match(/^<([a-z]+)/i)?.[1] ?? "span"}>`,
    ...Object.fromEntries([
      ["strong", cjkStrongHandler],
      ["emphasis", cjkEmphasisHandler],
      ...kinds.map(kind => [kind, (node: { color: string }, _parent: unknown, state: { containerPhrasing: (node: unknown, info: unknown) => string }, info: unknown) => opening(kind, node.color) + state.containerPhrasing(node, info) + `</${tags[kind] ?? "span"}>`]),
    ]),
  } }));
}
