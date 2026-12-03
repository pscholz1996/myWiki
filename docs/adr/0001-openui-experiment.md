# 0001 · OpenUI blocks in answers (experiment)

Date: 2026-12-03 · Status: accepted, merged to `main` on 2026-12-03

## Context

Answers are markdown. [OpenUI](https://github.com/thesysdev/openui) (MIT) lets a
model write interface elements in a compact language, openui-lang, limited to
components the app defines. Philipp wanted to try it in myWiki. The open
question was whether the institute model (gemma-4-31B-it) writes valid
openui-lang without OpenUI's hosted correction service, which is not an option
for confidential libraries.

## Decision

An answer stays markdown and may end with one fenced `openui` block, rendered
below the text. The fence is handled like `mermaid` in
`components/chat/markdown.tsx`.

- **Own components, not OpenUI's ready-made set.** `Panel`, `SourceCard`,
  `Compare` with `CompareRow`, `FollowUps`, defined once in
  `lib/ai/openui/spec.ts` and styled with the app's own classes. The ready-made
  `@openuidev/react-ui` is 17 MB unpacked and asks for zustand 4; myWiki has 5.
- **OpenUI writes the language description.** `lib/ai/openui/prompt.ts` takes
  syntax rules, signatures and the example from the prompt OpenUI generates and
  adds only the framing. Both model paths get the section.
- **Source links travel beside the code.** A reference in a block is a markdown
  link when it reaches the browser, and its label may contain a double quote.
  `lib/ai/openui/links.ts` swaps links for tokens before parsing.
- **A card without a resolvable source is not shown**, and the status line under
  the block says so. The status line also reports parse problems; it exists for
  the experiment and shows on the preview page only, not in the chat (changed
  on 3 December 2026: it tells a reader of an answer nothing).
- **Short source cards stand side by side**, two in a row; a group with a
  longer card stays stacked (added on 3 December 2026). The rule is in the
  `Panel` component, not in the prompt, so it does not depend on the model.
- **Name and quote on a card open the source viewer**, see
  `0002-source-viewer.md`.

## What was checked in the packages (react-lang and lang-core 1.2.0)

- `lang-core` sends installation telemetry from a `postinstall` script. pnpm
  does not run it here (`onlyBuiltDependencies`); the install also ran with
  `OPENUI_TELEMETRY_DISABLED=1`. Runtime telemetry is opt-in and stays off.
- In `next dev`, importing `react-lang` mounts an inspect widget that loads its
  code from cdn.jsdelivr.net. `components/chat/openui-block.tsx` sets the flag
  the package checks before it imports the renderer. Verified in the browser:
  no widget, no request to jsdelivr. **Recheck on every upgrade.**
- Nothing else in the two packages opens a network connection. The hosted
  gateway and cloud observability are separate packages and not installed.

## Result so far

Seven questions with made-up search hits, sent straight to the models:

- gemma-4-31B-it wrote a block for the five answers with sources and none for
  small talk and for a question without hits. All five blocks are valid in the
  renderer. For English questions it wrote German strings inside the block; the
  prompt was tightened afterwards and not retested.
- The small local fallback model (Qwen3-4B) also wrote valid blocks, but added
  one with an invented source to a small-talk answer. That is what the dropped
  card is for.
- The server's source-reference expander missed a reference right behind an
  open list bracket; fixed in `lib/ai/source-ref-expander.ts`.

Four real chat turns with gemma in the app, in the "ICED27 Literatur" library
(published papers), one chat:

- Every turn ended with a valid block. Cards linked to the cited page, the
  follow-up buttons sent their question, and an answer from general knowledge
  got follow-ups only and no card.
- The first answer showed the comparison twice, as a markdown table in the text
  and as `Compare` in the block. The prompt now says a comparison appears once.
  Since then gemma kept the markdown table and wrote no `Compare`. `Compare`
  adds little over a markdown table; cards and follow-ups are the gain.
- Three weaknesses of the short source handles showed up. They are not caused
  by the block but were only visible in a longer chat, and all three are fixed
  in `lib/ai/source-ref-expander.ts`: several sources bundled in one bracket
  stayed plain text; such leftovers were copied from the history into the next
  answer; and gemma wrote links with the handle as their text. The last fix is
  covered by tests only, no later turn produced the case again.

Not done yet: any test with Claude.

## How to look at it

`/experiments/openui` shows the answers the models wrote, rendered as in the
chat, without asking a model or touching a conversation.

Pictures of that page, taken on 3 December 2026, are in `0001-openui/`:

- [cards and follow-ups](0001-openui/1-cards-and-follow-ups.png), the usual
  case in the real chat
- [comparison, cards with quotes](0001-openui/2-comparison-cards-quotes.png)
- [comparison of four](0001-openui/3-comparison-of-four.png), where the source
  chips wrap in narrow columns
- [dropped card and broken block](0001-openui/4-dropped-card-and-broken-block.png)

## Decided

Philipp took it over: merged to `main` on 3 December 2026, together with the
source viewer (`0002-source-viewer.md`). Still open: a test with Claude, and
the source chips that wrap in narrow table columns (ISSUES #5).

To take it out again: remove the section from the two prompts
(`openUiPromptSection` in `lib/ai/institute-agent.ts` and `lib/ai/agent.ts`).
Answers then carry no block; blocks in old answers still render.
