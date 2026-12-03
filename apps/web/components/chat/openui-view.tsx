"use client";

import {
  createContext,
  Fragment,
  type MouseEvent,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";
import {
  type ActionEvent,
  createLibrary,
  defineComponent,
  type OpenUIError,
  type ParseResult,
  Renderer,
  useTriggerAction,
} from "@openuidev/react-lang";
import { CornerDownRightIcon, FileTextIcon } from "lucide-react";
import {
  type OpenUiSourceLink,
  protectSourceLinks,
  splitRichText,
} from "@/lib/ai/openui/links";
import { OPENUI_COMPONENTS, OPENUI_ROOT } from "@/lib/ai/openui/spec";
import { useAiStore } from "@/stores/ai-store";
import { openSourceLink } from "@/stores/source-viewer-store";
import { OpenUiAskContext, OpenUiDebugContext } from "./openui-block";
import { SourceChip } from "./source-chip";

/**
 * Renders the ```openui block of an answer with OpenUI's renderer
 * (experiment, see docs/adr/0001-openui-experiment.md).
 *
 * This module is the only place that imports @openuidev/react-lang, and it
 * is loaded lazily by openui-block.tsx — which first switches off the
 * package's development widget. Do not import it directly.
 */

// Source links of the block being rendered; see lib/ai/openui/links.ts for
// why they travel beside the code instead of inside it.
const LinksContext = createContext<OpenUiSourceLink[]>([]);

function RichText({ text }: { text: unknown }) {
  const links = useContext(LinksContext);
  // While the block streams in, a prop can still be missing.
  if (typeof text !== "string") return null;
  return (
    <>
      {splitRichText(text, links).map((part, index) =>
        part.kind === "text" ? (
          <span key={index}>{part.text}</span>
        ) : (
          <SourceChip key={index} href={part.link.href}>
            {part.link.label}
          </SourceChip>
        ),
      )}
    </>
  );
}

function asList(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

interface CardNode {
  typeName?: string;
  props?: { source?: unknown; finding?: unknown; quote?: unknown };
}

function isSourceCard(node: unknown): boolean {
  return (node as CardNode | null)?.typeName === "SourceCard";
}

// Text of a card up to which it still reads well at half the width.
const SHORT_CARD_CHARS = 160;

function isShortCard(node: unknown): boolean {
  const props = (node as CardNode | null)?.props;
  const text = [props?.finding, props?.quote]
    .filter((part): part is string => typeof part === "string")
    .join(" ");
  return isSourceCard(node) && text.length <= SHORT_CARD_CHARS;
}

const Panel = defineComponent({
  name: "Panel",
  props: OPENUI_COMPONENTS.Panel.props,
  description: OPENUI_COMPONENTS.Panel.description,
  component: ({ props, renderNode }) => {
    // Source cards that follow each other form a group. Short cards — a
    // line of finding, a brief quote — stand side by side, two in a row;
    // a group with a longer card stays stacked, because half the width
    // would turn its text into a narrow column. A lone last card takes the
    // full row. The pane decides by its own width (container query), so
    // the cards stack again when the source viewer narrows the chat.
    const groups: unknown[][] = [];
    for (const child of asList(props.children)) {
      const last = groups.at(-1);
      if (last && isSourceCard(child) && isSourceCard(last[0])) {
        last.push(child);
      } else {
        groups.push([child]);
      }
    }
    return (
      <div className="@container flex flex-col gap-3">
        {groups.map((group, index) =>
          group.length > 1 && group.every(isShortCard) ? (
            <div
              key={index}
              data-openui-card-row=""
              className="grid @lg:grid-cols-2 grid-cols-1 gap-3 @lg:[&>*:last-child:nth-child(odd)]:col-span-2"
            >
              {renderNode(group)}
            </div>
          ) : (
            <Fragment key={index}>{renderNode(group)}</Fragment>
          ),
        )}
      </div>
    );
  },
});

const SourceCard = defineComponent({
  name: "SourceCard",
  props: OPENUI_COMPONENTS.SourceCard.props,
  description: OPENUI_COMPONENTS.SourceCard.description,
  component: function SourceCardView({ props }) {
    const links = useContext(LinksContext);
    const reference = typeof props.source === "string" ? props.source : "";
    const link = splitRichText(reference, links).find(
      (part) => part.kind === "link",
    )?.link;
    // A card is only worth showing when it leads into a real source. A
    // reference the server could not resolve — the small local model copied
    // "[Q1, S. 12]" from the prompt's example into a small-talk answer —
    // stays plain text, and the card is dropped. The same check hides a
    // card while its reference is still streaming in.
    if (!link) return null;
    const quote = typeof props.quote === "string" ? props.quote : undefined;
    // Name and quote both open the source viewer at the cited page, and
    // the viewer marks the quote there.
    const open = (event: MouseEvent<HTMLElement>) =>
      openSourceLink(event, { href: link.href, label: link.label, quote });
    return (
      <div className="rounded-lg border bg-card px-3 py-2.5 text-sm leading-6">
        <a
          href={link.href}
          target="_blank"
          rel="noreferrer"
          onClick={open}
          className="source-chip flex w-fit items-center gap-1.5 font-medium text-xs hover:underline"
          title="Show the source at this page"
        >
          <FileTextIcon className="size-3.5 shrink-0 text-muted-foreground" />
          {link.label}
        </a>
        <p className="mt-1">
          <RichText text={props.finding} />
        </p>
        {quote ? (
          <a
            href={link.href}
            target="_blank"
            rel="noreferrer"
            onClick={open}
            title="Show this passage in the source"
            className="source-chip mt-1.5 block rounded-r-sm border-current/20 border-l-2 pl-3 text-muted-foreground text-xs leading-5 transition-colors hover:border-current/50 hover:bg-muted/60 hover:text-foreground"
          >
            „{quote}“
          </a>
        ) : null}
      </div>
    );
  },
});

const CompareRow = defineComponent({
  name: "CompareRow",
  props: OPENUI_COMPONENTS.CompareRow.props,
  description: OPENUI_COMPONENTS.CompareRow.description,
  // Rows are laid out by Compare, which needs every row in one <table>.
  component: () => null,
});

const Compare = defineComponent({
  name: "Compare",
  props: OPENUI_COMPONENTS.Compare.props,
  description: OPENUI_COMPONENTS.Compare.description,
  component: ({ props }) => {
    const columns = asList(props.columns);
    // A row is the parsed CompareRow element; its values sit in `props`.
    const rows = asList(props.rows).map(
      (row) =>
        ((row as { props?: unknown } | null)?.props ?? {}) as {
          label?: unknown;
          cells?: unknown;
        },
    );
    return (
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full border-collapse text-xs leading-5">
          <thead>
            <tr className="bg-muted/60">
              <th className="w-[22%] px-3 py-2 text-left font-medium" />
              {columns.map((column, index) => (
                <th key={index} className="px-3 py-2 text-left font-semibold">
                  <RichText text={column} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIndex) => {
              const cells = asList(row.cells);
              return (
                <tr key={rowIndex} className="border-t align-top">
                  <th className="px-3 py-2 text-left font-medium text-muted-foreground">
                    <RichText text={row.label} />
                  </th>
                  {columns.map((_column, index) => (
                    <td key={index} className="px-3 py-2">
                      <RichText text={cells[index]} />
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  },
});

const FollowUps = defineComponent({
  name: "FollowUps",
  props: OPENUI_COMPONENTS.FollowUps.props,
  description: OPENUI_COMPONENTS.FollowUps.description,
  component: function FollowUpsView({ props }) {
    const triggerAction = useTriggerAction();
    const busy = useAiStore((state) => state.chatLoading);
    const questions = asList(props.questions).filter(
      (question): question is string =>
        typeof question === "string" && question.trim() !== "",
    );
    if (questions.length === 0) return null;
    return (
      <div className="flex flex-col items-start gap-1.5">
        {questions.map((question) => (
          <button
            key={question}
            type="button"
            disabled={busy}
            onClick={() => void triggerAction(question)}
            className="flex items-start gap-1.5 rounded-lg border px-2.5 py-1.5 text-left text-muted-foreground text-xs leading-5 transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
          >
            <CornerDownRightIcon className="mt-0.5 size-3.5 shrink-0" />
            {question}
          </button>
        ))}
      </div>
    );
  },
});

// Module scope: OpenUI memoises its parser by library identity.
const library = createLibrary({
  root: OPENUI_ROOT,
  components: [Panel, SourceCard, Compare, CompareRow, FollowUps],
});

/**
 * The line under a block that says how the model did. It exists for the
 * experiment: whether the institute model writes valid openui-lang is the
 * open question, and this makes the answer visible per block. Shown on the
 * preview page only (OpenUiDebugContext), not in the chat.
 */
function StatusLine({
  streaming,
  result,
  errors,
  hiddenCards,
  code,
}: {
  streaming: boolean;
  result: ParseResult | null;
  errors: OpenUIError[];
  hiddenCards: number;
  code: string;
}) {
  const problems = [
    ...errors.map(
      (error) =>
        `${error.statementId ? `${error.statementId}: ` : ""}${error.message}`,
    ),
    ...(streaming
      ? []
      : [
          ...(result?.meta.unresolved ?? []).map(
            (name) => `${name}: used but never defined`,
          ),
          ...(result?.meta.orphaned ?? []).map(
            (name) => `${name}: defined but not reachable from root`,
          ),
        ]),
  ];
  const state = streaming
    ? "streaming"
    : problems.length === 0
      ? "valid"
      : `${problems.length} ${problems.length === 1 ? "problem" : "problems"}`;
  return (
    <details className="mt-1.5 text-[11px] text-muted-foreground/70">
      <summary className="w-fit cursor-pointer select-none">
        OpenUI · {result?.meta.statementCount ?? 0} statements · {state}
        {hiddenCards > 0
          ? ` · ${hiddenCards} source ${hiddenCards === 1 ? "card" : "cards"} without a source hidden`
          : ""}
      </summary>
      {problems.length > 0 ? (
        <ul className="mt-1 list-disc pl-4 text-destructive">
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      ) : null}
      <pre className="mt-1 overflow-x-auto rounded-md bg-black/5 p-2 text-[11px] leading-4 dark:bg-white/10">
        {code}
      </pre>
    </details>
  );
}

export default function OpenUiView({ code }: { code: string }): ReactNode {
  const streaming = useAiStore((state) => state.chatLoading);
  const sendMessage = useAiStore((state) => state.sendMessage);
  const [result, setResult] = useState<ParseResult | null>(null);
  const [errors, setErrors] = useState<OpenUIError[]>([]);

  const { code: safeCode, links } = useMemo(
    () => protectSourceLinks(code),
    [code],
  );

  const askOverride = useContext(OpenUiAskContext);
  const debug = useContext(OpenUiDebugContext);
  const handleAction = useCallback(
    (event: ActionEvent) => {
      // A follow-up button: its text goes into the chat as the next question.
      if (event.type !== "continue_conversation") return;
      const question = event.humanFriendlyMessage.trim();
      if (!question) return;
      if (askOverride) askOverride(question);
      else void sendMessage(question).catch(() => {});
    },
    [askOverride, sendMessage],
  );

  // Cards without a resolvable source are not shown (see SourceCard); the
  // status line says how many, so a dropped card is not a silent one.
  const hiddenCards = useMemo(() => {
    if (streaming) return 0;
    const children = (result?.root?.props as { children?: unknown } | undefined)
      ?.children;
    return asList(children).filter((child) => {
      const element = child as {
        typeName?: string;
        props?: { source?: unknown };
      } | null;
      return (
        element?.typeName === "SourceCard" &&
        !/%%SRC\d+%%/.test(String(element.props?.source ?? ""))
      );
    }).length;
  }, [result, streaming]);

  return (
    <div className="my-3" data-openui-block="">
      <LinksContext.Provider value={links}>
        <Renderer
          response={safeCode}
          library={library}
          isStreaming={streaming}
          onAction={handleAction}
          onParseResult={setResult}
          onError={setErrors}
        />
      </LinksContext.Provider>
      {debug ? (
        <StatusLine
          streaming={streaming}
          result={result}
          errors={errors}
          hiddenCards={hiddenCards}
          code={code}
        />
      ) : null}
    </div>
  );
}
