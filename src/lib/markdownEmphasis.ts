import type MarkdownIt from "markdown-it";
import type StateInline from "markdown-it/lib/rules_inline/state_inline.mjs";
import type Token from "markdown-it/lib/token.mjs";
import type { DelimiterType, InlineContext, MarkdownConfig } from "@lezer/markdown";

/**
 * Character classes for CommonMark + CJK-friendly delimiter flanking rules
 * (following markdown-cjk-friendly / CommonMark Issue #650).
 *
 * Shared across Visual Editor (micromark/remark), Source Syntax Index,
 * Preview/Export (markdown-it), CodeMirror Source Mode (@lezer/markdown),
 * and Markdown serialization so every view parses the same inline styles.
 */
export const DelimiterCharClass = {
  Other: 0,
  Whitespace: 1,
  NonCjkPunct: 2,
  Cjk: 3,
  CjkPunct: 4,
} as const;
export type DelimiterCharClass = (typeof DelimiterCharClass)[keyof typeof DelimiterCharClass];

const UNICODE_WHITESPACE_RE = /\s/;
const UNICODE_PUNCT_OR_SYMBOL_RE = /[\p{P}\p{S}]/u;

function isAsciiPunct(cp: number): boolean {
  return (
    (cp >= 0x21 && cp <= 0x2f) ||
    (cp >= 0x3a && cp <= 0x40) ||
    (cp >= 0x5b && cp <= 0x60) ||
    (cp >= 0x7b && cp <= 0x7e)
  );
}

/** CJK-specific and fullwidth punctuation/symbols (not treated as Western punct in flanking rule 2a). */
function isCjkPunctCodePoint(cp: number): boolean {
  return (
    // CJK Symbols and Punctuation (excluding U+3000 space, U+3005..U+3007, U+3031..U+3035, U+3038..U+303C)
    (cp >= 0x3001 && cp <= 0x3004) ||
    (cp >= 0x3008 && cp <= 0x3030) ||
    cp === 0x3036 ||
    cp === 0x3037 ||
    (cp >= 0x303d && cp <= 0x303f) ||
    // Katakana double hyphen & middle dot
    cp === 0x30a0 ||
    cp === 0x30fb ||
    // CJK Radicals / Strokes / Enclosed / Compatibility symbols
    (cp >= 0x2e80 && cp <= 0x2fdf) ||
    (cp >= 0x31c0 && cp <= 0x31ef) ||
    (cp >= 0x3200 && cp <= 0x33ff) ||
    // Vertical Forms, CJK Compatibility Forms, Small Form Variants
    (cp >= 0xfe10 && cp <= 0xfe19) ||
    (cp >= 0xfe30 && cp <= 0xfe4f) ||
    (cp >= 0xfe50 && cp <= 0xfe6b) ||
    // Halfwidth and Fullwidth punctuation & symbols
    (cp >= 0xff01 && cp <= 0xff0f) ||
    (cp >= 0xff1a && cp <= 0xff20) ||
    (cp >= 0xff3b && cp <= 0xff40) ||
    (cp >= 0xff5b && cp <= 0xff65) ||
    (cp >= 0xffe0 && cp <= 0xffe6)
  );
}

/** Non-punctuation CJK characters (Han, Kana, Hangul, Bopomofo, Yi, Fullwidth alnum, IVS). */
function isCjkLetterCodePoint(cp: number): boolean {
  return (
    // Hangul Jamo
    (cp >= 0x1100 && cp <= 0x11ff) ||
    // CJK iteration/closing/zero marks, vertical kana repeat marks, Hangzhou numerals
    (cp >= 0x3005 && cp <= 0x3007) ||
    (cp >= 0x3031 && cp <= 0x3035) ||
    (cp >= 0x3038 && cp <= 0x303c) ||
    // Hiragana & Katakana (excluding punctuation 0x30A0, 0x30FB handled above)
    (cp >= 0x3040 && cp <= 0x309f) ||
    (cp >= 0x30a1 && cp <= 0x30fa) ||
    (cp >= 0x30fc && cp <= 0x30ff) ||
    // Bopomofo, Hangul Compatibility Jamo, Kanbun, Bopomofo Ext, Katakana Phonetic Ext
    (cp >= 0x3100 && cp <= 0x31bf) ||
    (cp >= 0x31f0 && cp <= 0x31ff) ||
    // CJK Unified Ideographs Extension A & Main Block
    (cp >= 0x3400 && cp <= 0x4dbf) ||
    (cp >= 0x4e00 && cp <= 0x9fff) ||
    // Yi Syllables & Radicals
    (cp >= 0xa000 && cp <= 0xa4cf) ||
    // Hangul Jamo Extended-A, Hangul Syllables, Hangul Jamo Extended-B
    (cp >= 0xa960 && cp <= 0xa97f) ||
    (cp >= 0xac00 && cp <= 0xd7ff) ||
    // CJK Compatibility Ideographs
    (cp >= 0xf900 && cp <= 0xfaff) ||
    // Fullwidth digits/letters, Halfwidth Katakana & Hangul
    (cp >= 0xff10 && cp <= 0xff19) ||
    (cp >= 0xff21 && cp <= 0xff3a) ||
    (cp >= 0xff41 && cp <= 0xff5a) ||
    (cp >= 0xff66 && cp <= 0xffdc) ||
    // Kana Supplement / Extended / Small Kana
    (cp >= 0x1b000 && cp <= 0x1b16f) ||
    // CJK Unified Ideographs Extensions B-I & Supplement (Planes 2 & 3)
    (cp >= 0x20000 && cp <= 0x3ffff) ||
    // Ideographic Variation Selectors (IVS)
    (cp >= 0xe0100 && cp <= 0xe01ef)
  );
}

/** Classify a Unicode code point (or null / negative micromark virtual code) for flanking rules. */
export function classifyDelimiterChar(cp: number | null | undefined): DelimiterCharClass {
  if (cp == null || cp < 0 || Number.isNaN(cp)) return DelimiterCharClass.Whitespace;
  if (cp < 0x80) {
    if (cp === 0x20 || (cp >= 0x09 && cp <= 0x0d)) return DelimiterCharClass.Whitespace;
    if (isAsciiPunct(cp)) return DelimiterCharClass.NonCjkPunct;
    return DelimiterCharClass.Other;
  }
  if (cp === 0x3000 || cp === 0x00a0) return DelimiterCharClass.Whitespace;
  if (isCjkPunctCodePoint(cp)) return DelimiterCharClass.CjkPunct;
  if (isCjkLetterCodePoint(cp)) return DelimiterCharClass.Cjk;
  const ch = String.fromCodePoint(cp);
  if (UNICODE_WHITESPACE_RE.test(ch)) return DelimiterCharClass.Whitespace;
  if (UNICODE_PUNCT_OR_SYMBOL_RE.test(ch)) return DelimiterCharClass.NonCjkPunct;
  return DelimiterCharClass.Other;
}

/** Read the full Unicode code point immediately preceding `index` in `src`. */
export function codePointBefore(src: string, index: number, min = 0): number | null {
  if (index <= min) return null;
  const low = src.charCodeAt(index - 1);
  if (low >= 0xdc00 && low <= 0xdfff && index - 2 >= min) {
    const high = src.charCodeAt(index - 2);
    if (high >= 0xd800 && high <= 0xdbff) {
      return ((high - 0xd800) << 10) + (low - 0xdc00) + 0x10000;
    }
  }
  return low;
}

/** Read the full Unicode code point starting at `index` in `src`. */
export function codePointAtPos(src: string, index: number, max = src.length): number | null {
  if (index >= max) return null;
  const high = src.charCodeAt(index);
  if (high >= 0xd800 && high <= 0xdbff && index + 1 < max) {
    const low = src.charCodeAt(index + 1);
    if (low >= 0xdc00 && low <= 0xdfff) {
      return ((high - 0xd800) << 10) + (low - 0xdc00) + 0x10000;
    }
  }
  return high;
}

/**
 * Compute CJK-friendly CommonMark delimiter flanking flags.
 *
 * - `restrictIntraword = false`: asterisks (`*`), strikethrough (`~~`), highlight (`==`)
 * - `restrictIntraword = true`: underscores (`_`), keeping `foo_bar` and `中文_测试` plain
 */
export function computeDelimiterFlanking(
  beforeCp: number | null | undefined,
  afterCp: number | null | undefined,
  restrictIntraword: boolean,
  beforeIsAttentionMarker = false,
  afterIsAttentionMarker = false,
): { canOpen: boolean; canClose: boolean } {
  const before = classifyDelimiterChar(beforeCp);
  const after = classifyDelimiterChar(afterCp);

  const isBeforeWS = before === DelimiterCharClass.Whitespace;
  const isAfterWS = after === DelimiterCharClass.Whitespace;
  const isBeforeNonCjkPunct = before === DelimiterCharClass.NonCjkPunct;
  const isAfterNonCjkPunct = after === DelimiterCharClass.NonCjkPunct;
  const isBeforeCjk = before === DelimiterCharClass.Cjk || before === DelimiterCharClass.CjkPunct;
  const isAfterCjk = after === DelimiterCharClass.Cjk || after === DelimiterCharClass.CjkPunct;
  const isBeforeAnyPunct = isBeforeNonCjkPunct || before === DelimiterCharClass.CjkPunct;
  const isAfterAnyPunct = isAfterNonCjkPunct || after === DelimiterCharClass.CjkPunct;

  const leftFlanking =
    (!isAfterWS && (!isAfterNonCjkPunct || isBeforeWS || isBeforeNonCjkPunct || isBeforeCjk)) ||
    afterIsAttentionMarker;
  const rightFlanking =
    (!isBeforeWS && (!isBeforeNonCjkPunct || isAfterWS || isAfterNonCjkPunct || isAfterCjk)) ||
    beforeIsAttentionMarker;

  if (!restrictIntraword) {
    return { canOpen: leftFlanking, canClose: rightFlanking };
  }
  return {
    canOpen: leftFlanking && (isBeforeWS || isBeforeAnyPunct || !rightFlanking),
    canClose: rightFlanking && (isAfterWS || isAfterAnyPunct || !leftFlanking),
  };
}

/**
 * CJK-aware equivalent of mdast-util-to-markdown's `encodeInfo(outside, inside, marker)`.
 * Avoids emitting HTML character references (e.g. `&#x6570;`) when CJK-friendly
 * flanking already allows the delimiter to open/close cleanly.
 */
export function encodeAttentionSide(
  outsideCp: number | null | undefined,
  insideCp: number | null | undefined,
  marker: string,
): { inside: boolean; outside: boolean } {
  const restrictIntraword = marker === "_";
  if (computeDelimiterFlanking(outsideCp, insideCp, restrictIntraword).canOpen) {
    return { inside: false, outside: false };
  }
  const insideClass = classifyDelimiterChar(insideCp);
  const outsideClass = classifyDelimiterChar(outsideCp);
  if (insideClass === DelimiterCharClass.Whitespace) {
    // Encoding whitespace inside produces `&...;` (NonCjkPunct).
    const outsideOk = computeDelimiterFlanking(outsideCp, 0x26, restrictIntraword).canOpen;
    return { inside: true, outside: !outsideOk };
  }
  if (restrictIntraword) {
    const insideIsPunct =
      insideClass === DelimiterCharClass.NonCjkPunct || insideClass === DelimiterCharClass.CjkPunct;
    // Never encode punctuation; encode outer letter (and inner letter to match upstream).
    if (outsideClass === DelimiterCharClass.Other || outsideClass === DelimiterCharClass.Cjk) {
      return { inside: !insideIsPunct, outside: true };
    }
  }
  // Punctuation inside + non-CJK letter outside: encode outer letter, never punctuation.
  return { inside: false, outside: true };
}

/**
 * markdown-it plugin applying CJK-friendly delimiter flanking to emphasis (`*`, `_`),
 * strikethrough (`~~`), and highlight (`==`) without mutating the global StateInline prototype.
 */
export function markdownCjkEmphasis(md: MarkdownIt): void {
  const BaseState = md.inline.State;
  function CjkStateInline(
    this: StateInline,
    src: string,
    mdInstance: MarkdownIt,
    env: unknown,
    outTokens: Token[],
  ) {
    BaseState.call(this, src, mdInstance, env, outTokens);
  }
  CjkStateInline.prototype = Object.create(BaseState.prototype);
  CjkStateInline.prototype.constructor = CjkStateInline;
  CjkStateInline.prototype.scanDelims = function (
    this: StateInline,
    start: number,
    canSplitWord: boolean,
  ) {
    const max = this.posMax;
    const marker = this.src.charCodeAt(start);
    let pos = start;
    while (pos < max && this.src.charCodeAt(pos) === marker) pos++;
    const count = pos - start;
    const beforeCp = codePointBefore(this.src, start);
    const afterCp = codePointAtPos(this.src, pos, max);
    const { canOpen, canClose } = computeDelimiterFlanking(beforeCp, afterCp, !canSplitWord);
    return { can_open: canOpen, can_close: canClose, length: count };
  };
  md.inline.State = CjkStateInline as unknown as typeof md.inline.State;
}

interface CjkLezerDelim extends DelimiterType {
  cjkMarker?: number;
}

const lezerStarDelim: CjkLezerDelim = { cjkMarker: 42 };
const lezerUnderDelim: CjkLezerDelim = { cjkMarker: 95 };
const lezerStrikeDelim: DelimiterType = { resolve: "Strikethrough", mark: "StrikethroughMark" };

function lezerCodePointBefore(cx: InlineContext, pos: number): number | null {
  return codePointBefore(cx.text, pos - cx.offset);
}

function lezerCodePointAt(cx: InlineContext, pos: number): number | null {
  return codePointAtPos(cx.text, pos - cx.offset, cx.text.length);
}

function hasUnmatchedOpenBracket(text: string): boolean {
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code === 92) {
      i++;
      continue;
    }
    if (code === 91) depth++;
    else if (code === 93 && depth > 0) depth--;
  }
  return depth > 0;
}

/**
 * `@lezer/markdown` extension applying the same CJK-friendly flanking rules
 * to CodeMirror Source Mode highlighting (`*`, `**`, `***`, `_`, `__`, `~~`).
 */
export const cjkMarkdownExtension: MarkdownConfig = {
  remove: ["Emphasis", "Strikethrough"],
  parseInline: [
    {
      name: "CjkEmphasis",
      parse(cx, next, start) {
        if (next !== 42 && next !== 95) return -1;
        let pos = start + 1;
        while (pos < cx.end && cx.char(pos) === next) pos++;
        const beforeCp = lezerCodePointBefore(cx, start);
        const afterCp = lezerCodePointAt(cx, pos);
        const { canOpen, canClose } = computeDelimiterFlanking(beforeCp, afterCp, next === 95);
        const delim = next === 42 ? lezerStarDelim : lezerUnderDelim;

        let closeStart = start;
        const origCloseLen = pos - start;
        if (canClose) {
          const parts = (cx as unknown as { parts?: unknown[] }).parts;
          while (closeStart < pos) {
            let openIndex: number | null = null;
            let open: ReturnType<InlineContext["getDelimiterAt"]> = null;
            let openCanClose = false;
            if (Array.isArray(parts)) {
              for (let idx = parts.length - 1; idx >= 0; idx--) {
                const candidate = cx.getDelimiterAt(idx) as ({ from: number; to: number; type: DelimiterType; side?: number } | null);
                if (!candidate || candidate.type !== delim || !((candidate.side ?? 0) & 1)) continue;
                let runStart = candidate.from;
                while (runStart > cx.offset && cx.char(runStart - 1) === next) runStart--;
                let runEnd = candidate.to;
                while (runEnd < cx.end && cx.char(runEnd) === next) runEnd++;
                const origOpenLen = runEnd - runStart;
                const candCanClose = computeDelimiterFlanking(
                  lezerCodePointBefore(cx, runStart),
                  lezerCodePointAt(cx, runEnd),
                  next === 95,
                ).canClose;
                if (
                  (canOpen || candCanClose) &&
                  (origOpenLen + origCloseLen) % 3 === 0 &&
                  (origOpenLen % 3 !== 0 || origCloseLen % 3 !== 0)
                ) {
                  continue;
                }
                openIndex = idx;
                open = candidate;
                openCanClose = candCanClose;
                break;
              }
            } else {
              openIndex = cx.findOpeningDelimiter(delim);
              open = openIndex !== null ? cx.getDelimiterAt(openIndex) : null;
              if (open) {
                let runStart = open.from;
                while (runStart > cx.offset && cx.char(runStart - 1) === next) runStart--;
                let runEnd = open.to;
                while (runEnd < cx.end && cx.char(runEnd) === next) runEnd++;
                const origOpenLen = runEnd - runStart;
                openCanClose = computeDelimiterFlanking(
                  lezerCodePointBefore(cx, runStart),
                  lezerCodePointAt(cx, runEnd),
                  next === 95,
                ).canClose;
                if (
                  (canOpen || openCanClose) &&
                  (origOpenLen + origCloseLen) % 3 === 0 &&
                  (origOpenLen % 3 !== 0 || origCloseLen % 3 !== 0)
                ) {
                  openIndex = null;
                }
              }
            }
            if (openIndex === null || !open) break;
            const openLen = open.to - open.from;
            const closeLen = pos - closeStart;
            // Do not close across an unclosed `[` so link syntax retains precedence.
            if (cx.hasOpenLink && hasUnmatchedOpenBracket(cx.slice(open.to, closeStart))) {
              break;
            }
            const size = Math.min(2, openLen, closeLen);
            const openFrom = open.to - size;
            const closeTo = closeStart + size;
            const content = cx.takeContent(openIndex);
            if (open.from < openFrom) {
              cx.addDelimiter(delim, open.from, openFrom, true, openCanClose);
            }
            const type = size === 1 ? "Emphasis" : "StrongEmphasis";
            cx.addElement(
              cx.elt(type, openFrom, closeTo, [
                cx.elt("EmphasisMark", openFrom, open.to),
                ...content,
                cx.elt("EmphasisMark", closeStart, closeTo),
              ]),
            );
            closeStart = closeTo;
          }
        }
        if (closeStart < pos) {
          return cx.addDelimiter(delim, closeStart, pos, canOpen, canClose);
        }
        return pos;
      },
    },
    {
      name: "CjkStrikethrough",
      parse(cx, next, pos) {
        if (next !== 126 || cx.char(pos + 1) !== 126 || cx.char(pos + 2) === 126) return -1;
        const beforeCp = lezerCodePointBefore(cx, pos);
        const afterCp = lezerCodePointAt(cx, pos + 2);
        const { canOpen, canClose } = computeDelimiterFlanking(beforeCp, afterCp, false);
        return cx.addDelimiter(lezerStrikeDelim, pos, pos + 2, canOpen, canClose);
      },
      after: "CjkEmphasis",
    },
  ],
};
