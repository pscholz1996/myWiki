import { describe, expect, test } from "vitest";
import { findQuote, markRun } from "./quote-match";
import { parseSourceLink } from "./source-link";

/** The marked text, run by run, as the reader sees it. */
function marked(items: Array<string | null>, quote: string) {
  const match = findQuote(items, quote);
  if (!match) return null;
  return {
    exact: match.exact,
    text: match.ranges.map((range) =>
      (items[range.item] ?? "").slice(range.start, range.end),
    ),
  };
}

describe("findQuote", () => {
  test("finds a quote inside one line", () => {
    expect(
      marked(
        ["Introduction", "SysML is the most widely used language for MBSE."],
        "the most widely used language",
      ),
    ).toEqual({ exact: true, text: ["the most widely used language"] });
  });

  test("follows a quote across lines and a hyphenated word", () => {
    const items = [
      "Model-based systems engineering is the formalized appli-",
      "cation of modeling to support system requirements,",
      "design and analysis.",
    ];
    expect(
      marked(
        items,
        "the formalized application of modeling to support system requirements, design",
      ),
    ).toEqual({
      exact: true,
      text: [
        "the formalized appli",
        "cation of modeling to support system requirements",
        "design",
      ],
    });
  });

  test("ignores ligatures, typographic marks and case", () => {
    expect(
      marked(
        ["The so-called “digital twin” is deﬁned as a virtual"],
        'the so-called "Digital Twin" is defined as',
      ),
    ).toEqual({
      exact: true,
      text: ["The so-called “digital twin” is deﬁned as"],
    });
  });

  test("skips entries that are no text and keeps the indices", () => {
    const match = findQuote(
      [null, "A requirement states what the system shall do."],
      "what the system shall do",
    );
    expect(match?.ranges).toEqual([{ item: 1, start: 21, end: 45 }]);
  });

  test("accepts a quote with words left out, as an inexact match", () => {
    const items = [
      "Requirements describe what the system shall do, for whom,",
      "and under which conditions it has to work reliably.",
    ];
    expect(
      marked(
        items,
        "Requirements describe what the system shall do … under which conditions it has to work",
      ),
    ).toEqual({
      exact: false,
      text: [
        "Requirements describe what the system shall do",
        "under which conditions it has to work",
      ],
    });
  });

  test("rejects a paraphrase and a quote that is too short", () => {
    const items = ["Requirements describe what the system shall do."];
    expect(
      findQuote(items, "A requirement says which things a system must do"),
    ).toBeNull();
    expect(findQuote(items, "system")).toBeNull();
  });
});

describe("markRun", () => {
  test("wraps the stretch and escapes the rest", () => {
    expect(markRun("a < b & c", [{ start: 4, end: 5 }], "m")).toBe(
      'a &lt; <mark class="m">b</mark> &amp; c',
    );
  });

  test("returns the escaped run when nothing is marked", () => {
    expect(markRun("<b>", [], "m")).toBe("&lt;b&gt;");
  });
});

describe("parseSourceLink", () => {
  test("reads source, page and the file address", () => {
    expect(parseSourceLink("/api/ai/sources/abc-1/file#page=12")).toEqual({
      sourceId: "abc-1",
      page: 12,
      fileUrl: "/api/ai/sources/abc-1/file",
    });
    expect(
      parseSourceLink("/api/ai/sources/abc-1/file?project=ICED27#page=3"),
    ).toEqual({
      sourceId: "abc-1",
      page: 3,
      fileUrl: "/api/ai/sources/abc-1/file?project=ICED27",
    });
    expect(parseSourceLink("/api/ai/sources/abc-1/file")?.page).toBeNull();
  });

  test("leaves every other link alone", () => {
    expect(parseSourceLink("https://example.org/a.pdf#page=2")).toBeNull();
    expect(parseSourceLink("/api/ai/sources/abc-1")).toBeNull();
  });
});
