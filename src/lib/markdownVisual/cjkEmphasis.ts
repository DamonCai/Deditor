import type { Code, Construct, Effects, State, Token, TokenizeContext } from "micromark-util-types";
import type { Processor } from "unified";
import { computeDelimiterFlanking } from "../markdownEmphasis";

/** Read the full Unicode code point immediately before a delimiter token in micromark. */
function previousCodePoint(context: TokenizeContext, previous: Code): number | null {
  if (previous === null || previous < 0xdc00 || previous > 0xdfff) return previous;
  for (let i = context.events.length - 1; i >= 0; i--) {
    const [kind, token] = context.events[i];
    if (kind !== "exit" || token.end.offset <= token.start.offset) continue;
    const raw = context.sliceSerialize(token);
    if (raw.length >= 2) {
      const high = raw.charCodeAt(raw.length - 2);
      const low = raw.charCodeAt(raw.length - 1);
      if (high >= 0xd800 && high <= 0xdbff && low === previous) {
        return ((high - 0xd800) << 10) + (low - 0xdc00) + 0x10000;
      }
    }
    break;
  }
  return previous;
}

/**
 * Resolve the full Unicode code point starting at `code`.
 * For BMP characters (the common case), invokes `done` synchronously without extra states.
 * For UTF-16 high surrogates, speculatively peeks the next unit via `effects.check`.
 */
function resolveAfterCodePoint(
  effects: Effects,
  code: Code,
  done: (afterCp: number | null) => State | undefined,
): State | undefined {
  if (code === null || code < 0xd800 || code > 0xdbff) {
    return done(code);
  }
  let low: Code = null;
  const peekLow: Construct = {
    tokenize(checkEffects, checkOk, checkNok) {
      return (high) => {
        checkEffects.enter("data");
        checkEffects.consume(high);
        checkEffects.exit("data");
        return (next) => {
          low = next;
          return next !== null && next >= 0xdc00 && next <= 0xdfff
            ? checkOk(next)
            : checkNok(next);
        };
      };
    },
  };
  const finish: State = () => {
    const cp =
      low !== null && low >= 0xdc00 && low <= 0xdfff
        ? ((code - 0xd800) << 10) + (low - 0xdc00) + 0x10000
        : code;
    return done(cp);
  };
  return effects.check(peekLow, finish, finish)(code);
}

const cjkAttention: Construct = {
  name: "cjkAttention",
  // Keep GFM emailAutolink ahead of underscore attention on `_` (code 95).
  add: "after",
  resolveAll(events, context) {
    const base = context.parser.constructs.insideSpan.null?.find(
      (construct) => (construct as Construct).name === "attention",
    );
    return base?.resolveAll ? base.resolveAll(events, context) : events;
  },
  tokenize(effects, ok) {
    const attentionMarkers = this.parser.constructs.attentionMarkers.null ?? [];
    const previous = this.previous;
    const beforeCp = previousCodePoint(this, previous);
    let marker: number;

    const start: State = (code) => {
      marker = code!;
      effects.enter("attentionSequence");
      return inside(code);
    };

    const inside: State = (code) => {
      if (code === marker) {
        effects.consume(code);
        return inside;
      }
      const token = effects.exit("attentionSequence");
      return resolveAfterCodePoint(effects, code, (afterCp) => {
        const { canOpen, canClose } = computeDelimiterFlanking(
          beforeCp,
          afterCp,
          marker === 95,
          attentionMarkers.includes(previous),
          attentionMarkers.includes(code),
        );
        token._open = canOpen;
        token._close = canClose;
        return ok(code);
      });
    };

    return start;
  },
};

function wrapDelimiterConstruct(construct: Construct, tokenType: string): Construct {
  return {
    ...construct,
    tokenize(effects, ok, nok) {
      const beforeCp = previousCodePoint(this, this.previous);
      let token: Token | undefined;
      return construct.tokenize.call(
        this,
        {
          ...effects,
          exit(type) {
            const exited = effects.exit(type);
            if (type === tokenType) token = exited;
            return exited;
          },
        },
        (code) => {
          if (!token) return ok(code);
          return resolveAfterCodePoint(effects, code, (afterCp) => {
            const { canOpen, canClose } = computeDelimiterFlanking(beforeCp, afterCp, false);
            token!._open = canOpen;
            token!._close = canClose;
            return ok(code);
          });
        },
        nok,
      );
    },
  };
}

function wrapTextConstruct(
  entry: Construct | Construct[] | null | undefined,
  name: string,
  tokenType: string,
): { entry: Construct | Construct[]; changed: true } | { entry: undefined; changed: false } {
  if (!entry) return { entry: undefined, changed: false };
  if (Array.isArray(entry)) {
    let changed = false;
    const mapped = entry.map((construct) => {
      if (construct.name !== name) return construct;
      changed = true;
      return wrapDelimiterConstruct(construct, tokenType);
    });
    return changed ? { entry: mapped, changed: true } : { entry: undefined, changed: false };
  }
  if (entry.name !== name) return { entry: undefined, changed: false };
  return { entry: wrapDelimiterConstruct(entry, tokenType), changed: true };
}

/**
 * Keep Crepe and the source syntax index on the same CJK-friendly delimiter
 * grammar for `*` / `_` emphasis, GFM `~~` strikethrough, and `==` highlight.
 * Register after remark-gfm and remark-mark-highlight.
 */
export function remarkCjkEmphasis(this: Processor) {
  const data = this.data();
  const extensions = (data.micromarkExtensions ??= []);

  for (let i = 0; i < extensions.length; i++) {
    const extension = extensions[i];
    if (!extension.text) continue;
    let nextText = extension.text;
    let changed = false;

    const strike = wrapTextConstruct(nextText[126], "strikethrough", "strikethroughSequenceTemporary");
    if (strike.changed) {
      nextText = { ...nextText, 126: strike.entry };
      changed = true;
    }

    const mark = wrapTextConstruct(nextText[61], "highlight", "highlightSequenceTemporary");
    if (mark.changed) {
      nextText = { ...nextText, 61: mark.entry };
      changed = true;
    }

    if (changed) {
      extensions[i] = { ...extension, text: nextText };
    }
  }

  extensions.push({
    disable: { null: ["attention"] },
    text: { 42: cjkAttention, 95: cjkAttention },
  });
}
