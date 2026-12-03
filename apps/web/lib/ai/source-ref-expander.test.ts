import { describe, expect, test } from "vitest";
import {
  createSourceRefExpander,
  dropStaleHandles,
} from "./source-ref-expander";

const resolve = (
  handle: string,
  page: number | null,
  pages: string | undefined,
) =>
  handle === "Q1"
    ? `[Annex B${page ? `, S. ${pages ?? page}` : ""}](/api/ai/sources/id-1/file${page ? `#page=${page}` : ""})`
    : undefined;

function run(deltas: string[]): string {
  const expander = createSourceRefExpander(resolve);
  return (
    deltas.map((delta) => expander.push(delta)).join("") + expander.flush()
  );
}

describe("createSourceRefExpander", () => {
  test("finds a reference that follows an open list bracket", () => {
    // An ```openui block nests references in lists; the list's own "[" must
    // not swallow the reference behind it — in one delta or split up.
    const block = 'root = Panel([\n  SourceCard("[Q1, S. 30]", "Finding.")\n])';
    const expected =
      'root = Panel([\n  SourceCard("[Annex B, S. 30](/api/ai/sources/id-1/file#page=30)", "Finding.")\n])';
    expect(run([block])).toBe(expected);
    expect(run(block.match(/[\s\S]{1,5}/g) ?? [])).toBe(expected);
  });

  test("splits several sources bundled in one bracket", () => {
    const two = createSourceRefExpander((handle, page) =>
      handle === "Q1" || handle === "Q3"
        ? `[${handle}-Name, S. ${page}](/api/ai/sources/id-${handle}/file#page=${page})`
        : undefined,
    );
    expect(two.push("siehe [Q1, S. 4, Q3, S. 3].") + two.flush()).toBe(
      "siehe [Q1-Name, S. 4](/api/ai/sources/id-Q1/file#page=4) [Q3-Name, S. 3](/api/ai/sources/id-Q3/file#page=3).",
    );
    // An unknown source in the bundle: the bracket stays as written.
    expect(run(["[Q1, S. 4, Q9, S. 3]"])).toBe("[Q1, S. 4, Q9, S. 3]");
    // Several pages of one source are still one reference.
    expect(run(["[Q1, S. 13, 14]"])).toBe(
      "[Annex B, S. 13, 14](/api/ai/sources/id-1/file#page=13)",
    );
  });

  test("turns a short reference into the full link", () => {
    expect(run(["36 Monate [Q1, S. 30]."])).toBe(
      "36 Monate [Annex B, S. 30](/api/ai/sources/id-1/file#page=30).",
    );
  });

  test("accepts the spellings a model actually produces", () => {
    for (const ref of [
      "[Q1, S.30]",
      "[Q1 S. 30]",
      "[q1, p. 30]",
      "[Q1, Seite 30]",
    ]) {
      expect(run([ref])).toBe(
        "[Annex B, S. 30](/api/ai/sources/id-1/file#page=30)",
      );
    }
    expect(run(["[Q1]"])).toBe("[Annex B](/api/ai/sources/id-1/file)");
  });

  // Seen live: "[Q2, S. 13, 14]" was left as plain text.
  test("links several pages to the first and names them all", () => {
    expect(run(["[Q1, S. 13, 14]"])).toBe(
      "[Annex B, S. 13, 14](/api/ai/sources/id-1/file#page=13)",
    );
    expect(run(["[Q1, S. 30–31]"])).toBe(
      "[Annex B, S. 30–31](/api/ai/sources/id-1/file#page=30)",
    );
    expect(run(["[Q1, Seiten 3 und 7]"])).toBe(
      "[Annex B, S. 3 und 7](/api/ai/sources/id-1/file#page=3)",
    );
  });

  test("handles a reference split across deltas", () => {
    expect(run(["Laufzeit [", "Q1, S", ". 30", "] ok"])).toBe(
      "Laufzeit [Annex B, S. 30](/api/ai/sources/id-1/file#page=30) ok",
    );
  });

  test("leaves unknown handles, markdown links and other brackets alone", () => {
    expect(run(["[Q9, S. 1] und [Q1, S. 2](/x) und [Anmerkung]"])).toBe(
      "[Q9, S. 1] und [Q1, S. 2](/x) und [Anmerkung]",
    );
  });

  // The "(" that makes it a link may arrive in the next delta.
  test("waits for the next delta before deciding it isn't link text", () => {
    expect(run(["siehe [Q1, S. 2]", "(/x)"])).toBe("siehe [Q1, S. 2](/x)");
  });

  test("gives a link that carries the handle as its text the real label", () => {
    const written = "siehe [Q1, S. 30](/api/ai/sources/id-1/file#page=30).";
    const expected =
      "siehe [Annex B, S. 30](/api/ai/sources/id-1/file#page=30).";
    expect(run([written])).toBe(expected);
    expect(run(written.match(/[\s\S]{1,6}/g) ?? [])).toBe(expected);
    // A link to a different source is the model's business: left alone.
    const other = "siehe [Q1, S. 30](/api/ai/sources/id-2/file#page=30).";
    expect(run([other])).toBe(other);
    // Cut off before the target closes: nothing is lost.
    expect(run(["[Q1, S. 30](/api/ai/sources/id-1/fi"])).toBe(
      "[Q1, S. 30](/api/ai/sources/id-1/fi",
    );
  });

  // A markdown link's text can be long; it must flow on, not stall.
  test("lets long bracketed text through", () => {
    const text = `[${"lang ".repeat(12)}`;
    expect(run([text, " weiter"])).toBe(`${text} weiter`);
  });
});

describe("dropStaleHandles", () => {
  test("removes leftover handles, single and bundled", () => {
    expect(
      dropStaleHandles(
        "Erst die Analyse [Q1, S. 4], dann [Q1, S. 4, Q9, S. 3].",
      ),
    ).toBe("Erst die Analyse, dann.");
  });

  test("keeps links and ordinary brackets", () => {
    const text =
      "siehe [Annex B, S. 30](/api/ai/sources/id-1/file#page=30) und [Q1 2024](/x) sowie [1].";
    expect(dropStaleHandles(text)).toBe(text);
  });
});
