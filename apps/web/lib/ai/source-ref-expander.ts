/**
 * Turns short source references like "[Q1, S. 12]" in a text stream into
 * the full clickable links the UI renders as source chips.
 *
 * The institute model is given a short handle per source ("Q1") instead of
 * a ready-made link, because it did not copy the long links reliably: after
 * reading a few pages it abbreviated them to "[Annex 1, S. 12]" — plain,
 * unclickable, and ambiguous between two annexes. A three-character handle
 * survives; the link is rebuilt here, deterministically.
 *
 * Streaming-safe like placeholder-expander.ts: a reference split across
 * deltas is held back until its closing "]" arrives or it clearly isn't one.
 */

// "[Q1, S. 12]", "[Q1, S.12]", "[Q1 S. 12]", "[Q1, p. 12]", "[Q1, Seite 12]",
// several pages ("[Q1, S. 13, 14]", "[Q1, S. 13–15]", "[Q1, S. 3 und 7]" —
// seen live), and "[Q1]" for the source as a whole.
export const SOURCE_REF =
  /\[\s*(Q\d+)\s*(?:,?\s*(?:S\.|p\.|pp\.|Seiten?|pages?)\s*(\d+(?:\s*(?:,|–|-|und|and|&)\s*\d+)*))?\s*\]/i;
const REF = new RegExp(`^${SOURCE_REF.source}$`, "i");

/** "13, 14" → first page 13 (the link target) plus the text for the label. */
export function parsePages(spec: string | undefined): {
  page: number | null;
  pages: string | undefined;
} {
  if (!spec) return { page: null, pages: undefined };
  return {
    page: Number(spec.match(/\d+/)?.[0]),
    pages: spec.replace(/\s+/g, " ").trim(),
  };
}

// "[Q12, Seiten 123, 125 und 130]" is about 30 characters, three bundled
// sources "[Q4, S. 33, Q5, S. 202, Q11, S. 7]" about 35. Anything far
// longer that starts with "[" is ordinary text (a markdown link, a remark).
const MAX_PENDING = 60;
// A link target "(/api/ai/sources/<uuid>/file#page=123)" is about 70.
const MAX_TARGET = 200;

export function createSourceRefExpander(
  resolve: (
    handle: string,
    page: number | null,
    pages: string | undefined,
  ) => string | undefined,
) {
  let pending = "";

  const expandOne = (token: string): string | undefined => {
    const match = token.match(REF);
    if (!match) return undefined;
    const { page, pages } = parsePages(match[2]);
    return resolve(match[1].toUpperCase(), page, pages);
  };

  // One bracket, one or several sources. The model also bundles them —
  // "[Q1, S. 4, Q3, S. 3]", seen live — and each becomes its own link. A
  // part that is no reference, or names an unknown source, keeps the whole
  // token as written: half-expanded brackets would read as broken.
  const expand = (token: string): string => {
    const single = expandOne(token);
    if (single) return single;
    const parts = token
      .slice(1, -1)
      .split(/\s*[,;]\s*(?=Q\d+)|\s+(?:und|and|&)\s+(?=Q\d+)/i);
    if (parts.length < 2) return token;
    const links = parts.map((part) => expandOne(`[${part.trim()}]`));
    return links.every((link) => link !== undefined) ? links.join(" ") : token;
  };

  const drain = (final: boolean): string => {
    let out = "";
    for (;;) {
      const open = pending.indexOf("[");
      if (open < 0) {
        out += pending;
        pending = "";
        return out;
      }
      out += pending.slice(0, open);
      pending = pending.slice(open);
      const close = pending.indexOf("]");
      // "]" as the very last character: the "(" that would make this link
      // text may be in the next delta. Decide once it's there.
      if (close === pending.length - 1 && !final) return out;
      if (close >= 0) {
        // A reference contains no "[" of its own. If another one opens
        // before the "]", the first bracket belongs to something else — a
        // list in an ```openui block: Panel([SourceCard("[Q1, S. 12]") — and
        // the candidate starts at the inner one.
        const inner = pending.lastIndexOf("[", close);
        if (inner > 0) {
          out += pending.slice(0, inner);
          pending = pending.slice(inner);
          continue;
        }
        const token = pending.slice(0, close + 1);
        // A markdown link "[text](url)" is not a reference, even if its
        // text happened to look like one.
        const isLinkText = pending[close + 1] === "(";
        if (!isLinkText) {
          out += expand(token);
          pending = pending.slice(close + 1);
          continue;
        }
        // One exception, seen live after a few turns: the model imitates
        // the links in its earlier answers and writes the handle as the
        // text of a link to that very source —
        // "[Q1, S. 38](/api/ai/sources/<id>/file#page=38)". The link works
        // but reads "Q1, S. 38". When handle and target name the same
        // source, the proper link replaces the model's.
        const own = expandOne(token);
        if (own) {
          const end = pending.indexOf(")", close);
          if (end < 0 && !final && pending.length - close < MAX_TARGET) {
            return out; // the target is still streaming in
          }
          const target = end < 0 ? "" : pending.slice(close + 2, end);
          const ownTarget = own.slice(own.lastIndexOf("](") + 2, -1);
          if (target.split("#")[0] === ownTarget.split("#")[0]) {
            out += own;
            pending = pending.slice(end + 1);
            continue;
          }
        }
        out += token;
        pending = pending.slice(close + 1);
        continue;
      }
      if (final || pending.length > MAX_PENDING) {
        out += pending.slice(0, 1);
        pending = pending.slice(1);
        continue;
      }
      return out;
    }
  };

  return {
    push(text: string): string {
      pending += text;
      return drain(false);
    },
    flush(): string {
      return drain(true);
    },
  };
}

/**
 * Removes short handles a stored answer still carries, before that answer
 * is replayed to the model as history.
 *
 * Handles are per turn: "Q1" names whichever source came up first in that
 * turn. A handle the expander could not resolve stays in the answer as
 * plain text, and a later turn copies it from the history — seen live: six
 * unlinked "[Q1, S. 4]" in a follow-up answer. Worse, once the new turn has
 * a "Q1" of its own, the copied handle links to a different source. A
 * bracket that is the text of a markdown link is left alone.
 */
export function dropStaleHandles(text: string): string {
  return text.replace(/[ \t]*\[\s*Q\d+\b[^[\]\n]*\](?!\()/gi, "");
}
