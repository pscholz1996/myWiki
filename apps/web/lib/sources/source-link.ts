/**
 * Reads a source link as the assistant writes it —
 * "/api/ai/sources/<id>/file#page=12" — into its parts, for the source
 * viewer. Any other link gives null and keeps its normal behaviour.
 */

export interface SourceLinkTarget {
  sourceId: string;
  /** The cited page, or null when the link names the source as a whole. */
  page: number | null;
  /** Address of the file itself, without the page. */
  fileUrl: string;
}

// Only used to parse relative links; never requested.
const BASE = "http://mywiki.invalid";
const FILE_PATH = /^\/api\/ai\/sources\/([^/]+)\/file$/;

export function parseSourceLink(href: string): SourceLinkTarget | null {
  let url: URL;
  try {
    url = new URL(href, BASE);
  } catch {
    return null;
  }
  if (url.origin !== BASE) return null;
  const match = url.pathname.match(FILE_PATH);
  if (!match) return null;
  const page = Number(url.hash.match(/(?:^#|&)page=(\d+)/)?.[1]);
  return {
    sourceId: decodeURIComponent(match[1]),
    page: Number.isInteger(page) && page > 0 ? page : null,
    fileUrl: url.pathname + url.search,
  };
}
