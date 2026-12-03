import { createParser } from "@openuidev/lang-core";
import { describe, expect, it } from "vitest";
import { protectSourceLinks, splitRichText } from "./links";
import {
  openUiLanguageReference,
  openUiPromptLibrary,
  openUiPromptSection,
} from "./prompt";
import { OPENUI_COMPONENTS, openUiExample } from "./spec";

const parse = (code: string) =>
  createParser(
    openUiPromptLibrary.toJSONSchema(),
    openUiPromptLibrary.root,
  ).parse(code);

describe("openui prompt", () => {
  it("takes the language description from OpenUI's generated prompt", () => {
    const reference = openUiLanguageReference("handle");
    expect(reference.startsWith("### Syntax Rules")).toBe(true);
    // The preamble that claims the whole response is openui-lang is cut.
    expect(reference).not.toContain("ENTIRE response");
    for (const name of Object.keys(OPENUI_COMPONENTS)) {
      expect(reference).toContain(`${name}(`);
    }
  });

  it("names the allowed children of the root instead of any[]", () => {
    expect(openUiLanguageReference("handle")).toMatch(
      /Panel\(children: \(Compare \| SourceCard \| FollowUps\)\[\]\)/,
    );
  });

  it("shows each model the reference form it actually writes", () => {
    expect(openUiPromptSection("handle").join("\n")).toContain("[Q1, S. 12]");
    expect(openUiPromptSection("link").join("\n")).toContain(
      "(/api/ai/sources/SOURCE_ID/file#page=12)",
    );
  });

  it.each([
    "handle",
    "link",
  ] as const)("ships an example that parses without errors (%s)", (style) => {
    const result = parse(protectSourceLinks(openUiExample(style)).code);
    expect(result.meta.errors).toEqual([]);
    expect(result.meta.unresolved).toEqual([]);
    expect(result.meta.orphaned).toEqual([]);
    expect(result.root?.typeName).toBe("Panel");
  });
});

describe("source links in a block", () => {
  it("keeps a label with a double quote from ending the string", () => {
    const code =
      'root = Panel([s])\ns = SourceCard("[The "V" model, S. 3](/api/ai/sources/abc/file#page=3)", "Finding.")';
    // Unprotected, the quote inside the label cuts the string short.
    expect(parse(code).meta.errors.length).toBeGreaterThan(0);

    const { code: safe, links } = protectSourceLinks(code);
    expect(links).toEqual([
      { label: 'The "V" model, S. 3', href: "/api/ai/sources/abc/file#page=3" },
    ]);
    const result = parse(safe);
    expect(result.meta.errors).toEqual([]);
  });

  it("leaves other links and brackets alone", () => {
    const code =
      'root = Panel([a, b])\na = FollowUps(["See [1](https://x.y)?"])';
    expect(protectSourceLinks(code)).toEqual({ code, links: [] });
  });

  it("splits text into plain parts and links", () => {
    const { code, links } = protectSourceLinks(
      "iterativ [Q, S. 4](/api/ai/sources/b/file#page=4) in Sprints",
    );
    expect(splitRichText(code, links)).toEqual([
      { kind: "text", text: "iterativ " },
      { kind: "link", link: links[0] },
      { kind: "text", text: " in Sprints" },
    ]);
  });
});
