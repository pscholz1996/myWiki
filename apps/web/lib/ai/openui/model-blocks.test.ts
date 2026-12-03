import { createParser } from "@openuidev/lang-core";
import { describe, expect, it } from "vitest";
import { createSourceRefExpander } from "../source-ref-expander";
import { protectSourceLinks } from "./links";
import { openUiPromptLibrary } from "./prompt";

/**
 * Blocks two models actually wrote for the prompt section, on 2026-12-03,
 * with made-up search hits. They are the evidence the experiment rests on
 * and guard the whole path a block takes: the server expands the short
 * source handles in small stream chunks, the client protects the links,
 * OpenUI parses the result.
 *
 * The two models write differently — gemma one statement per line with
 * references, as the prompt recommends; the small local model one nested
 * multi-line expression — and both must come through clean.
 */

const GEMMA_COMPARE = String.raw`root = Panel([cmp, s1, s2, s3, s4, next])
cmp = Compare(["Wasserfall", "V-Modell", "Scrum", "Kanban"], [r1, r2, r3])
r1 = CompareRow("Taktung", ["Sequenziell [Q2, S. 41]", "Phasenorientiert", "Sprints max. 1 Monat [Q9, S. 6]", "Kontinuierlich (keine Iterationen) [Q9, S. 12]"])
r2 = CompareRow("Änderungen", ["Nicht vorgesehen [Q2, S. 41]", "Strukturiert/Phasenhaft", "Iterativ/Flexibel", "Flussbasiert via WIP-Limits [Q9, S. 12]"])
r3 = CompareRow("Sicherheitskritisch", ["Bedingt", "Sehr geeignet (Testebenen) [Q2, S. 44]", "Bedingt", "Bedingt"])
s1 = SourceCard("[Q2, S. 41]", "Beschreibt die strikte Sequenzialität des Wasserfallmodells.")
s2 = SourceCard("[Q2, S. 44]", "Erklärt die Kopplung von Entwurf und Test im V-Modell.")
s3 = SourceCard("[Q9, S. 6]", "Definiert die Sprint-Dauer in Scrum.")
s4 = SourceCard("[Q9, S. 12]", "Erläutert WIP-Limits und den Verzicht auf Iterationen in Kanban.")
next = FollowUps(["Was genau sind WIP-Limits in Kanban?", "Wie funktioniert die Testebene im V-Modell im Detail?"])`;

// The quote itself contains escaped double quotes.
const GEMMA_ESCAPED_QUOTE = String.raw`root = Panel([cmp, s1, s2, next])
cmp = Compare(["Digital Twin", "Digital Shadow"], [r1])
r1 = CompareRow("Datenfluss", ["Synchronisiert (bidirektional/hochgradig) [Q7, S. 9]", "Nur physisch zu digital [Q8, S. 14]"])
s1 = SourceCard("[Q7, S. 9]", "Definiert den Digitalen Zwilling als synchronisierte virtuelle Repräsentation.", "\"The so-called \"digital twin\" is a virtual representation that is synchronized with its physical counterpart at a specified frequency and fidelity.\"")
s2 = SourceCard("[Q8, S. 14]", "Erklärt den Digital Shadow durch den einseitigen Datenfluss.")
next = FollowUps(["Welche Anwendungen gibt es für Digital Twins?", "Wie unterscheidet sich ein Digital Shadow von einem einfachen Modell?"])`;

const QWEN_NESTED = String.raw`root = Panel([
  SourceCard("[Q3, S. 5]", "MBSE is the formalized application of modeling to support system requirements, design, analysis, verification, and validation activities."),
  Compare(["FMEA", "Fehlerbaumanalyse (FTA)"], [
    CompareRow("Vorgehen", ["induktiv, ausgehend von Komponentenfehlern [Q1, S. 34]", "deduktiv, ausgehend von Top-Ereignissen [Q2, S. 8]"]),
    CompareRow("Quantitative Auswertung", ["nicht explizit erwähnt", "möglich über Ausfallwahrscheinlichkeiten [Q2, S. 11]"])
  ]),
  FollowUps(["Wie wird die Risikoprioritätszahl bei FMEA berechnet?"])
])`;

/** What the browser receives: handles expanded by the server, chunk by chunk. */
function throughServer(block: string): string {
  const expander = createSourceRefExpander(
    // A label with a double quote is the worst case for the string it sits in.
    (handle, page) =>
      `[The "${handle}" paper 2024, S. ${page}](/api/ai/sources/id-${handle}/file#page=${page})`,
  );
  let out = "";
  for (let index = 0; index < block.length; index += 7) {
    out += expander.push(block.slice(index, index + 7));
  }
  return out + expander.flush();
}

function render(block: string) {
  const { code, links } = protectSourceLinks(throughServer(block));
  const result = createParser(
    openUiPromptLibrary.toJSONSchema(),
    openUiPromptLibrary.root,
  ).parse(code);
  const children = (
    (result.root?.props as { children?: { typeName: string }[] } | undefined)
      ?.children ?? []
  ).map((child) => child.typeName);
  return { result, links, children };
}

describe("blocks written by real models", () => {
  it.each([
    ["gemma, four-way comparison", GEMMA_COMPARE, 10],
    ["gemma, escaped quote", GEMMA_ESCAPED_QUOTE, 4],
    ["local model, nested in one statement", QWEN_NESTED, 4],
  ])("%s: parses clean and every reference is a link", (_name, block, refs) => {
    const { result, links } = render(block);
    expect(result.meta.errors).toEqual([]);
    expect(result.meta.unresolved).toEqual([]);
    expect(result.meta.orphaned).toEqual([]);
    expect(links).toHaveLength(refs);
    expect(links[0].href).toMatch(/^\/api\/ai\/sources\/id-Q\d+\/file#page=/);
  });

  it("keeps the order and kinds of elements the model chose", () => {
    expect(render(GEMMA_COMPARE).children).toEqual([
      "Compare",
      "SourceCard",
      "SourceCard",
      "SourceCard",
      "SourceCard",
      "FollowUps",
    ]);
    expect(render(QWEN_NESTED).children).toEqual([
      "SourceCard",
      "Compare",
      "FollowUps",
    ]);
  });

  it("keeps escaped quotes inside a quote", () => {
    const { result } = render(GEMMA_ESCAPED_QUOTE);
    const card = (
      result.root?.props as {
        children: { typeName: string; props: { quote?: string } }[];
      }
    ).children.find((child) => child.typeName === "SourceCard");
    expect(card?.props.quote).toContain('The so-called "digital twin" is');
  });
});
