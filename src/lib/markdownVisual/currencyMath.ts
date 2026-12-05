import type { Construct } from "micromark-util-types";
import type { Processor } from "unified";

function guardCurrency(construct: Construct): Construct {
  return {
    ...construct,
    tokenize(effects, ok, nok) {
      let consumed = 0;
      let startsWithAmount = false;
      return construct.tokenize.call(this, {
        ...effects,
        consume(code) {
          // The first consumed character is the opening dollar. A second
          // dollar belongs to a multi-dollar delimiter, never to a price.
          if (++consumed === 2) startsWithAmount = code !== null && code >= 48 && code <= 57;
          effects.consume(code);
        },
      }, code => {
        // A dollar before a word character can open another expression or
        // amount. Preview uses the same restriction for a closing dollar.
        const followedByWord = code !== null && /[\w]/.test(String.fromCharCode(code));
        return startsWithAmount && followedByWord ? nok(code) : ok(code);
      }, nok);
    },
  };
}

/** Keep Crepe and the source index on the same grammar after remark-math. */
export function remarkCurrencyMath(this: Processor) {
  const extensions = this.data().micromarkExtensions;
  const index = extensions?.findIndex(extension => {
    const math = extension.text?.[36];
    return math && !Array.isArray(math) && math.name === "mathText";
  }) ?? -1;
  if (!extensions || index < 0) return;
  const extension = extensions[index];
  const math = extension.text![36] as Construct;
  extensions[index] = { ...extension, text: { ...extension.text, 36: guardCurrency(math) } };
}
