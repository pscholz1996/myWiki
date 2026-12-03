/**
 * Finds a quoted passage in the text of a PDF page, so the source viewer
 * can mark it (see docs/adr/0002-source-viewer.md).
 *
 * A PDF page is a list of text runs, usually one per line. A quote the
 * model wrote down rarely matches them character by character: lines
 * break, words are hyphenated at the line end, ligatures and typographic
 * quotation marks differ. So both sides are compared on letters and digits
 * only, and every kept character remembers where it came from.
 *
 * Pure functions, no pdf.js types: the viewer passes the runs as strings.
 */

/** A stretch of one text run: characters [start, end) of items[item]. */
export interface QuoteRange {
  item: number;
  start: number;
  end: number;
}

export interface QuoteMatch {
  ranges: QuoteRange[];
  /** false: only parts of the quote were found, in the same wording. */
  exact: boolean;
}

// Shorter than this, a "quote" matches by accident (a year, a name).
const MIN_QUOTE = 12;
// A partial match counts when a run of the quote is at least this long …
const MIN_RUN_WORDS = 4;
const MIN_RUN_CHARS = 20;
// … and the runs together cover this share of the quote.
const MIN_COVERAGE = 0.6;

function compactText(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
}

interface CompactPage {
  text: string;
  /** Per character of `text`: the run it came from and its span there. */
  item: number[];
  start: number[];
  end: number[];
}

function compactPage(items: ReadonlyArray<string | null>): CompactPage {
  const page: CompactPage = { text: "", item: [], start: [], end: [] };
  items.forEach((run, item) => {
    if (!run) return;
    let offset = 0;
    for (const char of run) {
      // One character can become several ("ﬁ" → "fi") or none (a hyphen).
      for (const kept of compactText(char)) {
        page.text += kept;
        page.item.push(item);
        page.start.push(offset);
        page.end.push(offset + char.length);
      }
      offset += char.length;
    }
  });
  return page;
}

function toRanges(page: CompactPage, spans: Array<[number, number]>) {
  const ranges: QuoteRange[] = [];
  for (const [from, to] of [...spans].sort((a, b) => a[0] - b[0])) {
    for (let index = from; index < to; index += 1) {
      const last = ranges.at(-1);
      // Extend the range while the match stays in the same run; anything
      // skipped in between (spaces, a hyphen) is marked along with it.
      if (
        last &&
        last.item === page.item[index] &&
        page.start[index] >= last.start
      ) {
        last.end = Math.max(last.end, page.end[index]);
      } else {
        ranges.push({
          item: page.item[index],
          start: page.start[index],
          end: page.end[index],
        });
      }
    }
  }
  return ranges;
}

/**
 * Where `quote` stands in the text runs of a page, or null.
 *
 * `items` are the runs in reading order; an entry that is no text (pdf.js
 * also lists marked-content markers) is passed as null so indices line up.
 */
export function findQuote(
  items: ReadonlyArray<string | null>,
  quote: string,
): QuoteMatch | null {
  const words = quote.split(/\s+/).map(compactText).filter(Boolean);
  const whole = words.join("");
  if (whole.length < MIN_QUOTE) return null;
  const page = compactPage(items);

  const at = page.text.indexOf(whole);
  if (at >= 0) {
    return { ranges: toRanges(page, [[at, at + whole.length]]), exact: true };
  }

  // Not found as a whole: the model left words out ("…"), or the quote runs
  // on to the next page. Take the longest runs of consecutive words that do
  // occur, and accept them when they make up most of the quote.
  const spans: Array<[number, number]> = [];
  let covered = 0;
  let first = 0;
  while (first < words.length) {
    let run = "";
    let count = 0;
    let best: [number, number] | null = null;
    while (first + count < words.length) {
      run += words[first + count];
      const position = page.text.indexOf(run);
      if (position < 0) break;
      count += 1;
      best = [position, position + run.length];
    }
    if (
      best &&
      (count >= MIN_RUN_WORDS || best[1] - best[0] >= MIN_RUN_CHARS)
    ) {
      spans.push(best);
      covered += best[1] - best[0];
      first += count;
    } else {
      first += 1;
    }
  }
  if (covered / whole.length < MIN_COVERAGE) return null;
  return { ranges: toRanges(page, spans), exact: false };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * One text run as HTML with the given stretches wrapped in <mark>. The
 * viewer's text layer takes HTML, so the rest is escaped here as well.
 */
export function markRun(
  run: string,
  ranges: ReadonlyArray<{ start: number; end: number }>,
  className: string,
): string {
  let html = "";
  let position = 0;
  for (const range of [...ranges].sort((a, b) => a.start - b.start)) {
    const start = Math.max(range.start, position);
    if (range.end <= start) continue;
    html += escapeHtml(run.slice(position, start));
    html += `<mark class="${className}">${escapeHtml(run.slice(start, range.end))}</mark>`;
    position = range.end;
  }
  return html + escapeHtml(run.slice(position));
}
