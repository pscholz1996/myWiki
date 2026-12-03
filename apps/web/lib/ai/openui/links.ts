/**
 * Source links inside an ```openui block.
 *
 * A source reference in the block is a markdown link by the time it reaches
 * the browser — "[Poulsen 2025, S. 5](/api/ai/sources/<id>/file#page=5)" —
 * either expanded by the server from the institute model's short handle or
 * written by Claude directly. Its label is a source name and may contain a
 * double quote, which would end the openui-lang string it sits in and break
 * the whole block.
 *
 * So before parsing, every source link is swapped for a plain token; the
 * components turn tokens back into clickable chips. The parser never sees
 * the label.
 */

export interface OpenUiSourceLink {
  label: string;
  href: string;
}

// The label excludes "[" as well as "]": openui-lang arrays open with "[",
// and a lazier pattern would start the link at the array's bracket.
const SOURCE_LINK = /\[([^[\]\n]*)\]\((\/api\/ai\/sources\/[^)\s]+)\)/g;
const TOKEN = /%%SRC(\d+)%%/g;

export function protectSourceLinks(code: string): {
  code: string;
  links: OpenUiSourceLink[];
} {
  const links: OpenUiSourceLink[] = [];
  const protectedCode = code.replace(
    SOURCE_LINK,
    (_whole, label: string, href: string) => {
      links.push({ label: label.trim(), href });
      return `%%SRC${links.length - 1}%%`;
    },
  );
  return { code: protectedCode, links };
}

export type RichPart =
  | { kind: "text"; text: string }
  | { kind: "link"; link: OpenUiSourceLink };

/** Splits a string from the block into plain text and source links. */
export function splitRichText(
  text: string,
  links: OpenUiSourceLink[],
): RichPart[] {
  const parts: RichPart[] = [];
  let last = 0;
  for (const match of text.matchAll(TOKEN)) {
    const link = links[Number(match[1])];
    if (!link) continue;
    if (match.index > last) {
      parts.push({ kind: "text", text: text.slice(last, match.index) });
    }
    parts.push({ kind: "link", link });
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push({ kind: "text", text: text.slice(last) });
  return parts;
}
