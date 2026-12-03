import { z } from "zod";

/**
 * The components the model may use inside an ```openui block — one place
 * for names, props and descriptions, shared by the server (which turns them
 * into the prompt) and the client (which binds a React renderer to each).
 *
 * Positional arguments in OpenUI Lang follow the key order of each schema,
 * so the order of the fields below is part of the contract with the model.
 */

export const OPENUI_FENCE = "openui";
export const OPENUI_ROOT = "Panel";

export const sourceCardProps = z.object({
  source: z
    .string()
    .describe(
      'The source reference exactly as you would write it in the text, e.g. "[Q1, S. 12]"',
    ),
  finding: z
    .string()
    .describe("What this source contributes to the answer, one sentence"),
  quote: z
    .string()
    .optional()
    .describe(
      "Words copied verbatim from that page; leave it out when you have none",
    ),
});

export const compareRowProps = z.object({
  label: z.string().describe("The criterion this row compares"),
  cells: z
    .array(z.string())
    .describe(
      "One cell per column, in column order; may end with a source reference",
    ),
});

export const compareProps = z.object({
  columns: z
    .array(z.string())
    .describe("The things being compared, e.g. methods, standards or papers"),
  rows: z.array(compareRowProps).describe("One CompareRow per criterion"),
});

export const followUpsProps = z.object({
  questions: z
    .array(z.string())
    .describe(
      "Two or three follow-up questions the user is likely to ask next, each a full question",
    ),
});

export const panelProps = z.object({
  children: z
    .array(z.union([compareProps, sourceCardProps, followUpsProps]))
    .describe("The elements of the block, in display order"),
});

export const OPENUI_COMPONENTS = {
  Panel: {
    props: panelProps,
    description: "Root container of the block; stacks its children vertically",
  },
  SourceCard: {
    props: sourceCardProps,
    description:
      "A card for one source the answer rests on, linking to the cited page. quote is only for words copied verbatim from that page; leave it out otherwise",
  },
  Compare: {
    props: compareProps,
    description:
      "A comparison table: columns are the things compared, rows the criteria",
  },
  CompareRow: {
    props: compareRowProps,
    description: "One row of a Compare table",
  },
  FollowUps: {
    props: followUpsProps,
    description: "Buttons that ask a follow-up question when clicked",
  },
} as const;

/**
 * How a model writes a source reference: the institute model uses a short
 * handle the server expands ("[Q1, S. 12]"), Claude writes the link itself.
 * The example in the prompt has to show the form that model actually uses.
 */
export type SourceRefStyle = "handle" | "link";

export function openUiExample(style: SourceRefStyle): string {
  const first =
    style === "handle"
      ? "[Q1, S. 12]"
      : "[Haberfellner 2019, S. 12](/api/ai/sources/SOURCE_ID/file#page=12)";
  const second =
    style === "handle"
      ? "[Q2, S. 4]"
      : "[Schwaber 2020, S. 4](/api/ai/sources/SOURCE_ID/file#page=4)";
  return [
    "root = Panel([cmp, s1, s2, next])",
    'cmp = Compare(["V-Modell", "Scrum"], [r1, r2])',
    `r1 = CompareRow("Vorgehen", ["sequenziell mit Verifikation je Ebene ${first}", "iterativ in Sprints ${second}"])`,
    'r2 = CompareRow("Anforderungen", ["früh festgelegt", "laufend priorisiert"])',
    `s1 = SourceCard("${first}", "Beschreibt die Ebenen des V-Modells und ihre Prüfschritte.", "Jede Entwurfsebene hat eine zugehörige Testebene.")`,
    `s2 = SourceCard("${second}", "Erklärt den Sprint als festen Arbeitstakt.")`,
    'next = FollowUps(["Wie lassen sich beide Vorgehen kombinieren?", "Welche Rollen kennt Scrum?"])',
  ].join("\n");
}
