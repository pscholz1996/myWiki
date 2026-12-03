# 0002 · Source viewer beside the chat

Date: 2026-12-03 · Status: built on branch `experiment/openui`, not merged

## Context

A source reference in an answer was a link to the file: a click opened the PDF
in a new browser tab and loaded it again each time. Philipp wants to check a
citation without leaving the chat: the source opens beside the answer, at the
cited page, and a quoted passage is marked.

## Decision

A click on a source reference opens the **source viewer**, a pane to the right
of the chat.

- **Only a click opens it.** Source chips in the text, the name and the quote
  on a source card, and the verified-quote chips under an answer. It closes
  with its own button. Nothing opens it by itself.
- **Ctrl-click and middle click keep opening a new tab**, and so does a source
  that is no PDF (markdown, note).
- **One load per source.** The pane keeps the document while references to the
  same file are clicked; only page and quote change.
- **Page:** the view goes to the cited page. Only pages near the view are
  rendered, so a 300-page document opens as fast as a short one.
- **Quote:** the passage is searched on the cited page and the two next to it
  (`lib/sources/quote-match.ts`), compared on letters and digits only, so line
  breaks, hyphenation and ligatures do not matter. It flashes once and stays
  as a light tint. A quote with words left out is marked in parts ("Found in
  part"); a paraphrase is not marked, and the pane says so ("Not found word for
  word"). That line is also a check on the model's quote.
- **Width:** a little under half, adjustable by dragging the left edge,
  remembered in the browser. On a narrow window the pane covers the chat.
- **react-pdf**, which was already a dependency. Its pdf.js (5.4) differs from
  the app's own (6.1, used on the server), so the worker and the font, cmap
  and decoder files are served by `app/api/pdfjs/[...path]` from react-pdf's
  copy. Nothing comes from a CDN. **Recheck the route after an upgrade of
  either package.**

Not chosen: the browser's built-in PDF view in an iframe. It jumps to a page
but cannot mark a passage.

## Where it is

- `stores/source-viewer-store.ts`: what is open, and `openSourceLink`, the
  click handler every reference uses
- `components/chat/source-viewer.tsx`: the pane; `source-viewer-pdf.tsx`: the
  document, loaded on first use
- `lib/sources/`: link parsing and quote search, with tests

## Checked

On `/experiments/openui`, with a published paper from the "ICED27 Literatur"
library, read through `?project=` without switching the library: jump to a
page, quote found on the neighbouring page and marked across three lines, a
sentence that is not in the paper reported as not found, second click without
a second download, close. The form on that page opens the viewer on any source
link; `?link=…&quote=…` in the address does the same.

![viewer with a marked quote](0002-source-viewer/viewer-quote-marked.png)

Not checked: the click in a real chat (the active library was a confidential
one, so no screenshots there) and dragging the divider by hand.
