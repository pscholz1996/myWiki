# 0001 · OpenUI blocks in answers (experiment)

Date: 2026-12-03 · Status: experiment on branch `experiment/openui`, not merged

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
  the experiment.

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

Not done yet: a real chat turn in the app with either model, and any test with
Claude.

## How to look at it

`/experiments/openui` shows the answers the models wrote, rendered as in the
chat, without asking a model or touching a conversation.

## To decide

Merge, keep as a branch, or drop. To drop it: delete the branch; nothing
outside `apps/web` and this file changed except the fix in the expander, which
is worth keeping either way.
